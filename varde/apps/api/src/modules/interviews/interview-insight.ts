// «Innsikt» on the client page (2.23, Kundeinnsikt): what the client's conversations give the tab and its
// highlights — the latest finished conversation with its counts and its rated questions, and one rated
// question by reference. Data class `samtale` stays admin-only and inside this module: the insight module
// gets the guide's question text, the rating and the day, never the answer, the notes, the names or the
// action text (of «Konklusjon og tiltak» just a fingerprint, to see that it was changed). Only roles of who took part leave, as the client page already shows them to admins.
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Rating } from './interview-input.js';
import {
  countRatings,
  guideQuestions,
  guideTitle,
  ownShort,
  type Counts,
} from './interview-view.js';

/** Ratings that say something about the client; «Ikkje aktuelt» is no fact to mark. */
export type RatedLevel = Exclude<Rating, 'ikkje_aktuelt'>;
const RATED: readonly string[] = ['manglar', 'forbetring', 'ivaretatt'];

export interface InsightQuestion {
  id: string;
  text: string;
  /** The guide's short name of the question: the heading of its item in the report. */
  short: string | null;
  rating: RatedLevel;
}
export interface InsightInterview {
  id: string;
  held_on: string | null;
  round: string;
  guide: string;
  question_count: number;
  roles: string[];
  counts: Counts;
  /** Rated questions in the order of the guide. */
  questions: InsightQuestion[];
}
export type QuestionResult =
  | { status: 'missing' | 'not_done' | 'unrated' }
  | {
      status: 'ok';
      question: InsightQuestion;
      /** The guide's short name of the question, when it has one: a heading in the client's report. */
      short: string | null;
      held_on: string | null;
      /** A fingerprint of «Konklusjon og tiltak» and the chosen actions, which a comment may build on. */
      written: string;
    };

const day = (d: Date | null) => (d === null ? null : d.toISOString().slice(0, 10));

function roles(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((p) => {
    const role = (p as { role?: unknown } | null)?.role;
    return typeof role === 'string' && role.trim() ? [role.trim()] : [];
  });
}

const include = {
  round: {
    select: {
      name: true,
      template_version: { select: { content: true, template: { select: { name: true } } } },
    },
  },
  answers: { select: { question_id: true, rating: true } },
} satisfies Prisma.InterviewInclude;

@Injectable()
export class InterviewInsight {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin inbox only. Never select answers, scores, participant names or notes. */
  async waiting() {
    const rows = await this.prisma.interview.findMany({
      where: {
        client: { kind: 'client', archived_at: null },
        OR: [{ status: 'in_progress' }, { status: 'done', referat_sent_at: null }],
      },
      select: {
        id: true,
        status: true,
        client: { select: { id: true, name: true } },
        round: { select: { name: true } },
      },
      orderBy: { updated_at: 'desc' },
    });
    return rows.map((i) => ({
      kind: i.status === 'done' ? 'referat' : 'talk',
      id: i.id,
      client: i.client.name,
      client_id: i.client.id,
      round: i.round.name,
    }));
  }

  /** The client's latest finished conversation (by the day it was held, then by when it was
   * finished), and the newest one going on or planned after it, by its round's name only. */
  async latest(client: string) {
    const done = await this.prisma.interview.findFirst({
      where: { client_id: client, status: 'done' },
      orderBy: [{ held_on: { sort: 'desc', nulls: 'last' } }, { done_at: 'desc' }],
      include,
    });
    const open = await this.prisma.interview.findFirst({
      where: {
        client_id: client,
        status: 'in_progress',
        ...(done?.done_at ? { started_at: { gt: done.done_at } } : {}),
      },
      orderBy: { started_at: 'desc' },
      select: { round: { select: { name: true } } },
    });
    let interview: InsightInterview | null = null;
    if (done) {
      const content = done.round.template_version.content;
      const questions = guideQuestions(content);
      const rating = new Map(done.answers.map((a) => [a.question_id, a.rating]));
      interview = {
        id: done.id,
        held_on: day(done.held_on),
        round: done.round.name,
        guide: guideTitle(content, done.round.template_version.template.name),
        question_count: questions.length,
        roles: roles(done.interviewees),
        counts: countRatings(questions, done.answers),
        questions: questions.flatMap((q) => {
          const r = rating.get(q.id);
          return r && RATED.includes(r)
            ? [{ id: q.id, text: q.text, short: ownShort(q), rating: r as RatedLevel }]
            : [];
        }),
      };
    }
    return { interview, pending: open ? { name: open.round.name } : null };
  }

  /** The guide of each of the client's conversations: a question is the same question in the same guide. */
  async guidesOf(client: string, interviews: readonly string[]): Promise<Map<string, string>> {
    if (!interviews.length) return new Map();
    const rows = await this.prisma.interview.findMany({
      where: { id: { in: [...interviews] }, client_id: client },
      select: {
        id: true,
        round: { select: { template_version: { select: { template_id: true } } } },
      },
    });
    return new Map(rows.map((r) => [r.id, r.round.template_version.template_id]));
  }

  /** The latest finished conversation of the client on the same guide, held after this one; null when there is none,
   * or when this one is not finished (any more) or has no day. */
  private async laterOnGuide(client: string, interview: string) {
    const own = await this.prisma.interview.findFirst({
      where: { id: interview, client_id: client, status: 'done' },
      select: {
        held_on: true,
        round: { select: { template_version: { select: { template_id: true } } } },
      },
    });
    if (!own?.held_on) return null;
    const { template_id } = own.round.template_version;
    return this.prisma.interview.findFirst({
      where: {
        client_id: client,
        status: 'done',
        held_on: { gt: own.held_on },
        round: { template_version: { template_id } },
      },
      orderBy: [{ held_on: 'desc' }, { done_at: 'desc' }],
      select: { id: true },
    });
  }

  /** A question of a conversation and the same question in the latest later one on the guide (2.41): both ratings,
   * and the day of the later. Null when either has none: then nothing is known of what became of it. */
  async askedAgain(client: string, interview: string, question: string) {
    const later = await this.laterOnGuide(client, interview);
    if (!later) return null;
    const [before, now] = [
      await this.question(client, interview, question),
      await this.question(client, later.id, question),
    ];
    if (before.status !== 'ok' || now.status !== 'ok') return null;
    return { before: before.question.rating, now: now.question.rating, held_on: now.held_on };
  }

  /** Of these conversations, those with a later finished one on the same guide. */
  async outdated(client: string, interviews: readonly string[]): Promise<Set<string>> {
    const out = new Set<string>();
    for (const id of new Set(interviews)) if (await this.laterOnGuide(client, id)) out.add(id);
    return out;
  }

  /** One rated question of a finished conversation of the client: a highlight's source. */
  async question(client: string, interview: string, question: string): Promise<QuestionResult> {
    // Only the columns named here are read: who took part, the summary and the notes stay in the table.
    const i = await this.prisma.interview.findUnique({
      where: { id: interview },
      select: {
        client_id: true,
        status: true,
        held_on: true,
        round: { select: { template_version: { select: { content: true } } } },
        answers: {
          where: { question_id: question },
          select: { rating: true, action: true, actions: { select: { action_id: true } } },
        },
      },
    });
    if (!i || i.client_id !== client) return { status: 'missing' };
    const q = guideQuestions(i.round.template_version.content).find((x) => x.id === question);
    if (!q) return { status: 'missing' };
    if (i.status !== 'done') return { status: 'not_done' };
    const answer = i.answers[0];
    const rating = answer?.rating;
    if (!rating || !RATED.includes(rating)) return { status: 'unrated' };
    const written = [answer.action.trim(), ...answer.actions.map((a) => a.action_id).sort()];
    return {
      status: 'ok',
      question: { id: q.id, text: q.text, short: ownShort(q), rating: rating as RatedLevel },
      short: ownShort(q),
      held_on: day(i.held_on),
      written: createHash('sha256').update(JSON.stringify(written)).digest('hex'),
    };
  }
}
