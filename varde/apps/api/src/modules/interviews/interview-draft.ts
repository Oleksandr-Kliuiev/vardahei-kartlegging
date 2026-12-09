// «Skriv forslag» of the report (2.24, Kundeinnsikt; decision of 08.12): what a draft of one marked
// question may be built from. The boundary «samtale → client report» runs here: for a rated question of a
// finished conversation of the client this returns the guide's question text, the rating, the guide's own
// criterion for that rating (3.1; guide text, the same for every client), the text under «Konklusjon og
// tiltak» (written by Vardahei) and the catalogue actions chosen for it — never the
// verbatim answer, the own note, the interviewees' names or roles, nor the conversation's summary, agreed
// steps or note. The conclusion is free text and may name a person: the insight module only ever shows it
// to an admin as a draft, and nothing reaches the client before a human has approved it.
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { RatedLevel } from './interview-insight.js';
import { guideQuestions } from './interview-view.js';

const RATED: readonly string[] = ['manglar', 'forbetring', 'ivaretatt'];

export interface DraftAction {
  name: string;
  description: string;
  seminar_topic: string;
}
export interface DraftSource {
  text: string;
  rating: RatedLevel;
  /** When the guide rates a question so («Manglar når …»); null where the guide says nothing. */
  criterion: string | null;
  conclusion: string;
  /** In the order of the catalogue's names. */
  actions: DraftAction[];
}
export type DraftResult =
  { status: 'missing' | 'not_done' | 'unrated' } | { status: 'ok'; source: DraftSource };

@Injectable()
export class InterviewDraft {
  constructor(private readonly prisma: PrismaService) {}

  /** One rated question of a finished conversation of the client, as a draft may use it. */
  async source(client: string, interview: string, question: string): Promise<DraftResult> {
    // Only the columns named here are read: the answer, the notes and the people stay in the table.
    const i = await this.prisma.interview.findUnique({
      where: { id: interview },
      select: {
        client_id: true,
        status: true,
        round: { select: { template_version: { select: { content: true } } } },
        answers: {
          where: { question_id: question },
          select: {
            rating: true,
            action: true,
            actions: {
              select: {
                action: { select: { name: true, description: true, seminar_topic: true } },
              },
            },
          },
        },
      },
    });
    if (!i || i.client_id !== client) return { status: 'missing' };
    const q = guideQuestions(i.round.template_version.content).find((x) => x.id === question);
    if (!q) return { status: 'missing' };
    if (i.status !== 'done') return { status: 'not_done' };
    const a = i.answers[0];
    if (!a?.rating || !RATED.includes(a.rating)) return { status: 'unrated' };
    return {
      status: 'ok',
      source: {
        text: q.text,
        rating: a.rating as RatedLevel,
        criterion: q.criteria?.[a.rating as RatedLevel] ?? null,
        conclusion: a.action.trim(),
        actions: a.actions.map((x) => x.action).sort((x, y) => x.name.localeCompare(y.name, 'nn')),
      },
    };
  }
}
