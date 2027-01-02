// What the report reads of a highlight's source (2.24), once per request: the default title, whether the
// source still gives it, the round or conversation it is of, and the material of a draft. Round numbers
// only through the reports module (released cells through privacy, as «Innsikt»); conversations only
// through what the interviews module exports — the question (its short name in the guide when it has
// one), its rating, its day, and for a draft the guide's criterion for the rating and the text under
// «Konklusjon og tiltak» with the chosen catalogue actions (interview-draft.ts). The portal's words and what
// the client gets (Eitt språk, 2.29) are read once per request too, so one sheet speaks one language.
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type DraftResult, InterviewDraft } from '../interviews/interview-draft.js';
import { InterviewInsight } from '../interviews/interview-insight.js';
import { questionOf, subjectOf } from '../findings/own-rules.js';
import { clientTexts } from '../findings/client-text.js';
import { areaOf } from '../plans/tech-import.js';
import {
  assessment,
  type InsightFinding,
  type InsightTheme,
  type RoundBlock,
  RoundInsight,
} from '../reports/round-insight.js';
import { SprakService } from '../surveys/sprak.service.js';
import type { CatalogueAction } from './report-draft.js';
import { type DocSprak, themeTitle } from './sprak-ord.js';

type Client = { id: string; slug: string; name: string };
export interface Highlighted {
  kind: string;
  ref: unknown;
}

/** What a highlight's source says now. `available` false: hidden, gone, or not released any more.
 * `mark` is a fingerprint of what it says (title, zone and score, sentence, rating): an approval holds
 * for the source as it was read then, so a rating changed in a reopened conversation or a round
 * released again makes the comment a draft to be approved again. Null when unavailable. `former`: what an
 * approval from before 14.12 was marked with, when the fingerprint did not yet cover «Konklusjon og
 * tiltak»; such an approval holds until it is given again. */
export type Resolved = (
  | {
      kind: 'theme';
      available: boolean;
      title: string | null;
      round: string;
      theme: InsightTheme | null;
    }
  | {
      kind: 'finding';
      available: boolean;
      title: string | null;
      round: string | null;
      finding: InsightFinding | null;
    }
  | {
      kind: 'interview';
      available: boolean;
      title: string | null;
      talk: { id: string; held_on: string | null };
      question: string;
    }
  | { kind: 'document'; available: true; title: string; excerpt: string }
  | { kind: 'tech'; available: boolean; title: string | null; finding: TechSource | null }
  /** A point somebody has written (2.43): there is nothing behind it that can change. */
  | { kind: 'manual'; available: true; title: string }
  | { kind: 'other'; available: false; title: null }
) & { mark: string | null; former?: string | null };

/** A finding of a done technical review (2.30) with the review it is of. */
export type TechSource = Prisma.TechFindingGetPayload<{
  include: {
    review: {
      select: {
        id: true;
        name: true;
        held_on: true;
        points: true;
        in_order: true;
        unchecked: true;
      };
    };
  };
}>;

const markOf = (...said: (string | number | null)[]) =>
  createHash('sha256').update(JSON.stringify(said)).digest('hex').slice(0, 32);

@Injectable()
export class ReportSources {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rounds: RoundInsight,
    private readonly interviews: InterviewInsight,
    private readonly drafts: InterviewDraft,
    private readonly settings: SprakService,
  ) {}

  /** A reader for one request: rounds are composed once however many items point at them. */
  reader(client: Client) {
    const blocks = new Map<string, Promise<RoundBlock | null>>();
    // Several marks often point to the same long report. Reuse the last
    // read in this client only, without keeping the entire report bank in memory.
    const loadDocument = (id: string) =>
      this.prisma.clientDocument.findFirst({
        where: { id, client_id: client.id },
        select: { text: true, digest: true },
      });
    let recent: { id: string; read: ReturnType<typeof loadDocument> } | undefined;
    let setting: Promise<DocSprak> | null = null;
    const sprak = () =>
      (setting ??= this.settings.sprak().then(({ ordsett, kunde }) => ({ ordsett, kunde })));
    let stands: Promise<RoundBlock | null> | null = null;
    const block = (round: string) => {
      let b = blocks.get(round);
      if (!b) {
        b = this.rounds.block(round, client).then((r) => (r.status === 'ok' ? r.block : null));
        blocks.set(round, b);
      }
      return b;
    };
    const resolve = async (h: Highlighted): Promise<Resolved> => {
      const ref = (h.ref ?? {}) as Record<string, string>;
      if (h.kind === 'theme' && ref.round && ref.theme) {
        const theme = (await block(ref.round))?.themes.find((t) => t.id === ref.theme) ?? null;
        const shown = !!theme && theme.zone !== null && theme.mean !== null;
        return {
          kind: 'theme',
          available: shown,
          title: shown ? themeTitle(theme.label, theme.zone!, (await sprak()).ordsett) : null,
          round: ref.round,
          theme: shown ? theme : null,
          mark: shown ? markOf('theme', theme.label, theme.zone, theme.mean) : null,
        };
      }
      if (h.kind === 'finding' && ref.finding) {
        const round = await this.rounds.roundOfFinding(client.id, ref.finding);
        const finding = round
          ? ((await block(round))?.findings.find((f) => f.id === ref.finding) ?? null)
          : null;
        return {
          kind: 'finding',
          available: !!finding,
          title: finding ? `${finding.tal} ${finding.text}` : null,
          round,
          finding,
          mark: finding ? markOf('finding', finding.tal, finding.text, finding.action) : null,
        };
      }
      if (h.kind === 'interview' && ref.interview && ref.question) {
        const q = await this.interviews.question(client.id, ref.interview, ref.question);
        // The guide's short name of the question («Ansvar for IT») reads as a heading; a guide
        // without short names gives the question itself.
        const title = q.status === 'ok' ? (q.short ?? q.question.text) : null;
        return {
          kind: 'interview',
          available: q.status === 'ok',
          title,
          talk: { id: ref.interview, held_on: q.status === 'ok' ? q.held_on : null },
          question: ref.question,
          mark: q.status === 'ok' ? markOf('interview', title, q.question.rating, q.written) : null,
          former: q.status === 'ok' ? markOf('interview', title, q.question.rating) : null,
        };
      }
      if (h.kind === 'document' && ref.document) {
        if (recent?.id !== ref.document)
          recent = { id: ref.document, read: loadDocument(ref.document) };
        const doc = await recent.read;
        const from = Number(ref.start),
          to = Number(ref.end);
        if (doc && from >= 0 && to > from && to <= doc.text.length && to - from <= 2500)
          return {
            kind: 'document',
            available: true,
            title: 'Teknisk vurdering',
            excerpt: doc.text.slice(from, to),
            mark: markOf('document', doc.digest, from, to),
          };
      }
      if (h.kind === 'tech' && ref.tech) {
        const f = await this.techFinding(client.id, ref.tech);
        return {
          kind: 'tech',
          available: !!f,
          title: f?.title ?? null,
          finding: f,
          mark: f ? markOf('tech', f.title, f.priority, f.place, f.detail, f.advice) : null,
        };
      }
      if (h.kind === 'manual')
        return { kind: 'manual', available: true, title: 'Eige punkt', mark: 'manual' };
      return { kind: 'other', available: false, title: null, mark: null };
    };
    // How the client stands as a whole; without any score, the latest round still says who answered.
    const assessed = () =>
      (stands ??= this.rounds
        .latestOfEach(client)
        .then((all) => assessment(all) ?? all[0] ?? null));
    const trend = async () => {
      const now = await assessed();
      return now ? this.rounds.trend(now.id, client) : [];
    };
    return { block, resolve, assessed, sprak, trend };
  }

  /** A finding the client may be told about: of this client, in a review that is done (2.30). A review that
   * is opened again takes its findings out of the report until it is done once more. */
  techFinding(client: string, id: string): Promise<TechSource | null> {
    return this.prisma.techFinding.findFirst({
      where: { id, kind: 'funn', review: { client_id: client, status: 'done' } },
      include: {
        review: {
          select: {
            id: true,
            name: true,
            held_on: true,
            points: true,
            in_order: true,
            unchecked: true,
          },
        },
      },
    });
  }

  /** What highlights are about, whatever round or conversation it was found in: the rule of a survey finding, the
   * question of a guide. By the id given with each; the words of a document are about nothing else. */
  async subjects(
    client: string,
    marks: readonly (Highlighted & { id: string })[],
  ): Promise<Map<string, string>> {
    const ref = (m: Highlighted) => (m.ref ?? {}) as Record<string, string>;
    const of = (kind: string, field: string) =>
      marks.flatMap((m) => (m.kind === kind && ref(m)[field] ? [ref(m)[field]!] : []));
    const [rules, guides] = await Promise.all([
      this.rounds.rulesOf(client, of('finding', 'finding')),
      this.interviews.guidesOf(client, of('interview', 'interview')),
    ]);
    const out = new Map<string, string>();
    for (const m of marks) {
      const rule = m.kind === 'finding' && rules.get(ref(m).finding!);
      // A survey's own finding is the same one in its next version (2.44).
      const guide = m.kind === 'interview' && guides.get(ref(m).interview!);
      if (rule) out.set(m.id, `finding:${subjectOf(rule)}`);
      if (guide) out.set(m.id, `interview:${guide}:${ref(m).question}`);
    }
    return out;
  }

  /** The question of the survey a finding or a theme is about, as the key of its rule: a theme and a finding with the
   * same one say the same thing twice (2.43). */
  private async about(
    rules: ReadonlyMap<string, string>,
    marks: readonly (Highlighted & { id: string })[],
  ): Promise<Map<string, string>> {
    const surveys = new Map<string, string | null>();
    const about = new Map<string, string>();
    for (const m of marks) {
      const r = (m.ref ?? {}) as Record<string, string>;
      if (m.kind === 'finding' && rules.has(r.finding!))
        about.set(m.id, questionOf(rules.get(r.finding!)!));
      if (m.kind !== 'theme' || !r.round || !r.theme) continue;
      if (!surveys.has(r.round)) surveys.set(r.round, await this.rounds.surveyOf(r.round));
      const survey = surveys.get(r.round);
      if (survey) about.set(m.id, `${survey}.${r.theme.toLowerCase()}`);
    }
    return about;
  }
  async twins(client: string, marks: readonly (Highlighted & { id: string })[]) {
    const found = marks.flatMap((m) =>
      m.kind === 'finding' ? [(m.ref as { finding: string }).finding] : [],
    );
    return this.about(await this.rounds.rulesOf(client, found), marks);
  }

  /** Where a new item belongs in the report (2.41), by the id given with each: what the words for the client say of
   * the rule, for a theme of the rule about the same question; for a question of a conversation a guess from its
   * own words. The admin moves it when it is wrong; what is not known is «Anna». */
  async areas(
    client: Client,
    marks: readonly (Highlighted & { id: string })[],
  ): Promise<Map<string, string>> {
    const ref = (m: Highlighted) => (m.ref ?? {}) as Record<string, string>;
    const rules = await this.rounds.rulesOf(
      client.id,
      marks.flatMap((m) => (m.kind === 'finding' && ref(m).finding ? [ref(m).finding!] : [])),
    );
    const about = await this.about(rules, marks);
    const words = await clientTexts(this.prisma, [
      ...new Set([...about.values(), ...rules.values()]),
    ]);
    const out = new Map<string, string>();
    const reader = this.reader(client);
    for (const m of marks) {
      const rule = m.kind === 'finding' ? rules.get(ref(m).finding!) : undefined;
      const area = words.get(rule ?? about.get(m.id) ?? '')?.area;
      if (area) out.set(m.id, area);
      else if (m.kind === 'interview' || m.kind === 'finding' || m.kind === 'theme') {
        out.set(m.id, areaOf((await reader.resolve(m)).title ?? '', ''));
      }
    }
    return out;
  }

  /** The catalogue action linked to a finding rule (FindingRuleAction, 3.1), if any. */
  async linkedAction(ruleKey: string): Promise<CatalogueAction | null> {
    const link = await this.prisma.findingRuleAction.findUnique({
      where: { rule_key: ruleKey },
      select: { action: { select: { name: true, description: true, seminar_topic: true } } },
    });
    return link?.action ?? null;
  }

  /** The rating of a question then, and in the latest later conversation on the guide (2.41). */
  askedAgain(client: string, interview: string, question: string) {
    return this.interviews.askedAgain(client, interview, question);
  }

  /** Of these conversations, those with a later finished one on the same guide. */
  outdated(client: string, interviews: readonly string[]): Promise<Set<string>> {
    return this.interviews.outdated(client, interviews);
  }

  /** The draft material of a marked question (the boundary «samtale → client report»). */
  interviewMaterial(client: string, talk: string, question: string): Promise<DraftResult> {
    return this.drafts.source(client, talk, question);
  }
}
