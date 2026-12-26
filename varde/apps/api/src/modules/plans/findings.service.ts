// «Funn» on the client page (2.34, the portal concept of 23.12): one list of what was found at a client,
// whatever found it, each with its measure when it has one. Taking a finding on is measures.service.ts.
// Read here and nowhere copied: round numbers through «Innsikt» (released cells of the client's own channel),
// conversations through what the report may read of them, reviews and measures from this module's tables.
import { Injectable } from '@nestjs/common';
import { subjectOf } from '../findings/own-rules.js';
import { assessment } from '../reports/round-insight.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type Level, PRIORITY_LEVEL } from '../insight/insight-input.js';
import { InsightService } from '../insight/insight.service.js';
import type { TalkView } from '../insight/insight-view.js';
import { listText, saidOf, sentence } from '../insight/report-draft.js';
import type { Resolved } from '../insight/report-sources.js';
import { type Client, type Reader, ReportStore } from '../insight/report-store.js';
import { type Found, findingRows, type Marked } from './finding-rows.js';
import { DUE_OF, dueDay } from './plan-input.js';
import { foundOn, knownMeasures } from './plan-known.js';
import { findingKey } from './plan-match.js';
import { dayOf, type Priority, today } from './tech-input.js';

export const PRIORITY: Record<Level, Priority> = { kritisk: 'hog', bor: 'middels', ok: 'lag' };
type Known = Awaited<ReturnType<typeof knownMeasures>>;
type Insight = Awaited<ReturnType<InsightService['view']>>;
type Highlight = Insight['highlights'][number];
/** A finding of a review on the list: what it is about (`same`) and its own priority. */
interface Tech {
  found: Found;
  priority: Priority;
  same: string;
}
type Scored = Awaited<ReturnType<InsightService['surveys']>>[number];
/** Clients read at the same time for the list of all. */
const AT_ONCE = 4;
const EXCERPT = 240;
const clip = (t: string) => {
  const line = t.trim().replace(/\s+/g, ' ');
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT).trimEnd()} …` : line;
};
const keyOf = (h: { kind: string; source: string }) => `${h.kind}:${h.source}`;

@Injectable()
export class FindingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly insight: InsightService,
    private readonly reports: ReportStore,
  ) {}

  /** How every active client stands (2.35, «Kundar»): the latest assessment, and how many serious findings
   * have no measure. The same reading as the client's own page, so the two never say different things. */
  async standing() {
    const clients = await this.prisma.client.findMany({
      where: { kind: 'client', archived_at: null },
      select: { id: true },
      orderBy: { name: 'asc' },
    });
    const out: { id: string; zone: Scored['zone'] | null; urgent: number }[] = [];
    // A few at a time: each is a handful of queries, and the list is read while others work.
    for (let i = 0; i < clients.length; i += AT_ONCE)
      out.push(
        ...(await Promise.all(
          clients.slice(i, i + AT_ONCE).map(async ({ id }) => {
            const { rounds, rows, assessed } = await this.view(id);
            return {
              id,
              // A survey without a score says nothing of how the client stands.
              zone: rounds.find((r) => r.id === assessed)?.zone ?? null,
              urgent: rows.filter((r) => r.kind !== 'theme' && r.level === 'kritisk' && !r.plan)
                .length,
            };
          }),
        )),
      );
    return out;
  }

  async view(id: string, round?: string) {
    const client = await this.reports.client(id);
    const [seen, surveys, items, known] = await Promise.all([
      this.insight.view(client.id),
      this.insight.surveys(client.id, round),
      this.prisma.clientReportItem.findMany({
        where: { report: { client_id: client.id } },
        select: {
          highlight_id: true,
          included: true,
          title: true,
          action: true,
          comment: true,
          closed_in: true,
        },
      }),
      knownMeasures(this.prisma, this.reports.sources, client.id),
    ]);
    const tech = await this.tech(client, known);
    const talk = seen.interview;
    const own = new Map(seen.highlights.map((h) => [keyOf(h), h.id]));
    const found = [
      ...this.surveyed(surveys, own, known),
      ...tech.map((x) => x.found),
      ...(talk ? await this.talked(client, talk, own, known) : []),
    ];
    const urgency = new Map(tech.map((x) => [x.found.key, x.priority]));
    const listed = new Set(found.map((f) => f.key));
    const itemOf = new Map(items.map((i) => [i.highlight_id, i]));
    const ended = (h: Highlight) => (itemOf.get(h.id)?.closed_in ?? null) !== null;
    // What an ended report (2.41) was about and a later round or conversation has measured since stands in that
    // report; the list says how it is now. The words of a document are measured by nobody, so they stay.
    const away = seen.highlights.filter((h) => !listed.has(keyOf(h)));
    const talks = await this.reports.sources.outdated(
      client.id,
      away.flatMap((h) =>
        h.kind === 'interview' ? [(h.ref as { interview: string }).interview] : [],
      ),
    );
    // A round that is not on the list has a later one of its survey there.
    const older = (h: Highlight) =>
      !listed.has(keyOf(h)) &&
      (h.kind === 'finding' ||
        h.kind === 'theme' ||
        (h.kind === 'interview' && talks.has((h.ref as { interview: string }).interview)));
    const marks = seen.highlights.filter((h) => !ended(h) || !older(h));
    const rest = await this.elsewhere(
      client,
      marks.filter((h) => !listed.has(keyOf(h))),
      { tech, own, known },
    );
    const rows = findingRows(
      found,
      marks.map((h) => {
        const from = rest.get(h.id);
        return {
          id: h.id,
          kind: h.kind,
          // The same finding of an older review: its highlight is the highlight of the newest.
          source: from?.instead ?? h.source,
          level: h.level,
          title: from?.title ?? null,
          ref: h.ref as Marked['ref'],
          item: itemOf.get(h.id) ?? null,
          ended: ended(h),
          older: older(h),
          saved: h.edits && { version: h.edits.version, fields: h.edits.fields },
        };
      }),
      (m) => rest.get(m.id)!,
    );
    for (const h of rest.values()) if (h.priority) urgency.set(h.key, h.priority);
    const now = today();
    return {
      client: seen.client,
      k: seen.k,
      round_pending: seen.round_pending,
      interview: talk && {
        id: talk.id,
        held_on: talk.held_on,
        round: talk.round,
        counts: talk.counts,
      },
      interview_pending: seen.interview_pending,
      documents: seen.documents,
      report: await this.report(client.id),
      /** The rounds the findings are of, one per survey, newest first. */
      rounds: surveys.map((r) => ({
        id: r.id,
        name: r.name,
        closed: r.closed,
        respondents: r.respondents,
        zone: r.zone,
        change: r.change,
        hidden_themes: r.themes.filter((t) => t.hidden).length,
        hidden_groups: r.hidden_groups,
      })),
      /** The one of them that says how the client stands as a whole (2.44). */
      assessed: assessment(surveys)?.id ?? null,
      rows: rows.map((row) => ({
        ...row,
        /** The day a measure made now is due. */
        due_on: dueDay(DUE_OF[urgency.get(row.key) ?? PRIORITY[row.level]], now),
      })),
    };
  }

  /** The client report in short (2.41): which it is, how many findings are in it, whether any was ever saved, and
   * whether it stands as it was saved — then what is chosen now may belong in the next one. */
  private async report(client: string) {
    const r = await this.prisma.clientReport.findUnique({
      where: { client_id: client },
      include: {
        _count: {
          select: { exports: true, items: { where: { closed_in: null, included: true } } },
        },
      },
    });
    const settled = !!r?.exported_mark && r.read_mark === r.exported_mark;
    return {
      number: r?.number ?? 1,
      included: r?._count.items ?? 0,
      versions: r?._count.exports ?? 0,
      settled: settled ? { at: r.sent_at ?? r.exported_at, sent: r.sent_at !== null } : null,
    };
  }

  /** What the latest round of each survey says: its findings, and its themes that are not hidden. */
  private surveyed(
    surveys: Awaited<ReturnType<InsightService['surveys']>>,
    own: ReadonlyMap<string, string>,
    known: Known,
  ): Found[] {
    return surveys.flatMap((survey) => {
      const source = { id: survey.id, name: survey.name, day: survey.closed };
      const findings = survey.findings.map((f): Found => {
        const key = `finding:${f.source}`;
        const title = `${f.tal} ${f.text}`;
        return {
          key,
          kind: 'finding',
          ref: { finding: f.id },
          rule: f.key,
          level: f.level,
          opportunity: f.severity === 'opportunity',
          title,
          advice: sentence(f.client.action),
          why: f.client.why,
          note: sentence(f.action),
          place: '',
          detail: '',
          source,
          plan: known.of({
            highlight: own.get(key) ?? null,
            subject: `finding:${subjectOf(f.key)}`,
            title,
            day: survey.closed,
          }),
        };
      });
      const themes = survey.themes.flatMap((t): Found[] => {
        if (t.hidden) return [];
        const key = `theme:${t.source}`;
        return [
          {
            key,
            kind: 'theme',
            ref: { round: survey.id, theme: t.id },
            level: t.level,
            opportunity: false,
            title: t.label,
            advice: '',
            why: '',
            note: '',
            place: '',
            detail: '',
            source,
            plan: known.of({
              highlight: own.get(key) ?? null,
              subject: null,
              title: '',
              day: null,
            }),
            score: { zone: t.zone, mean: t.mean, critical: t.critical },
          },
        ];
      });
      return [...findings, ...themes];
    });
  }

  /** The rated questions of the latest finished conversation. */
  private async talked(
    client: Client,
    talk: TalkView,
    own: ReadonlyMap<string, string>,
    known: Known,
  ): Promise<Found[]> {
    const source = { id: talk.id, name: talk.round, day: talk.held_on };
    const subjects = await this.reports.sources.subjects(
      client.id,
      talk.questions.map((q) => ({
        id: q.id,
        kind: 'interview',
        ref: { interview: talk.id, question: q.id },
      })),
    );
    return Promise.all(
      talk.questions.map(async (q): Promise<Found> => {
        const key = `interview:${q.source}`;
        const title = q.short ?? q.text;
        return {
          key,
          kind: 'interview',
          ref: { interview: talk.id, question: q.id },
          level: q.level,
          opportunity: false,
          title,
          advice: q.level === 'ok' ? '' : await this.concluded(client, talk.id, q.id),
          why: '',
          note: '',
          place: '',
          detail: q.short ? q.text : '',
          source,
          plan: known.of({
            highlight: own.get(key) ?? null,
            subject: subjects.get(q.id) ?? null,
            title,
            day: talk.held_on,
          }),
        };
      }),
    );
  }

  /** What Vardahei concluded about a question, or the actions chosen for it: read by an admin before the
   * client sees a word of it. */
  private async concluded(client: Client, talk: string, question: string) {
    const m = await this.reports.sources.interviewMaterial(client.id, talk, question);
    if (m.status !== 'ok') return '';
    return m.source.conclusion.trim() || sentence(listText(m.source.actions.map((a) => a.name)));
  }

  /** The findings of done reviews, newest review first, each said once. What was put right after a review found
   * it is no finding any more, unless it is the newest review: there it shows as done. The steps a review
   * advises are no findings: the plan offers them. */
  private async tech(client: Client, known: Known): Promise<Tech[]> {
    const findings = await this.prisma.techFinding.findMany({
      where: { kind: 'funn', review: { client_id: client.id, status: 'done' } },
      include: { review: { select: { id: true, name: true, held_on: true } } },
      orderBy: [
        { review: { held_on: 'desc' } },
        { review: { created_at: 'desc' } },
        { position: 'asc' },
      ],
    });
    const newest = findings[0]?.review.id;
    const said = new Set<string>();
    const out: Tech[] = [];
    for (const f of findings) {
      const same = findingKey(f);
      if (said.has(same)) continue;
      said.add(same);
      const plan = known.tech(f, f.review.held_on);
      if (plan?.status === 'done' && f.review.id !== newest) continue;
      out.push({
        same,
        priority: f.priority as Priority,
        found: {
          key: `tech:${f.id}`,
          kind: 'tech',
          ref: { tech: f.id },
          level: PRIORITY_LEVEL[f.priority] ?? 'bor',
          opportunity: false,
          title: f.title,
          advice: f.advice.trim(),
          ...saidOf({ kind: 'tech', finding: f }),
          place: f.place,
          detail: f.detail,
          source: { id: f.review.id, name: f.review.name, day: dayOf(f.review.held_on) },
          plan,
        },
      });
    }
    return out;
  }

  /** What is known of a highlight that is not among what was found last: an older round or conversation, an
   * older review, or a document. `title` is what the report calls it, so a measure is read under that name. */
  private async elsewhere(
    client: Client,
    marks: readonly Highlight[],
    at: { tech: readonly Tech[]; own: ReadonlyMap<string, string>; known: Known },
  ) {
    const reader = this.reports.sources.reader(client);
    const subjects = await this.reports.sources.subjects(client.id, marks);
    type Rest = Pick<Found, 'source' | 'plan' | 'advice' | 'why' | 'note' | 'place' | 'detail'> & {
      key: string;
      title: string | null;
      priority?: Priority;
      instead?: string;
    };
    const out = new Map<string, Rest>();
    const free = new Map(
      at.tech.filter((x) => !at.own.has(x.found.key)).map((x) => [x.same, x.found]),
    );
    for (const m of marks) {
      const s = await reader.resolve(m);
      const base = {
        key: keyOf(m),
        title: s.title,
        advice: '',
        ...saidOf(s),
        place: '',
        detail: '',
      };
      if (s.kind === 'tech' && s.finding) {
        const f = s.finding;
        // Found again, and as serious as the report says: one row, with what the report has. Otherwise both
        // stand, so a finding that has become urgent never hides behind an older, milder one.
        const again = free.get(findingKey(f));
        const same = again?.level === m.level ? again : undefined;
        if (same) free.delete(findingKey(f));
        out.set(m.id, {
          ...base,
          ...(same ? { instead: same.key.slice('tech:'.length) } : {}),
          advice: f.advice.trim(),
          place: f.place,
          detail: f.detail,
          priority: f.priority as Priority,
          source: { id: f.review.id, name: f.review.name, day: dayOf(f.review.held_on) },
          plan: at.known.tech(f, f.review.held_on),
        });
        continue;
      }
      const source = await this.origin(client, reader, m, s);
      out.set(m.id, {
        ...base,
        detail: s.kind === 'document' ? clip(s.excerpt) : '',
        source,
        plan: at.known.of({
          highlight: m.id,
          subject: subjects.get(m.id) ?? null,
          title: s.title ?? '',
          day: await foundOn(reader, s),
        }),
      });
    }
    return out;
  }

  private async origin(
    client: Client,
    reader: Reader,
    m: { ref: unknown },
    s: Resolved,
  ): Promise<Found['source']> {
    if (s.kind === 'document') {
      const id = (m.ref as { document: string }).document;
      const doc = await this.prisma.clientDocument.findFirst({
        where: { id, client_id: client.id },
        select: { name: true },
      });
      return { id, name: doc?.name ?? 'Dokument', day: null };
    }
    if ((s.kind === 'theme' || s.kind === 'finding') && s.round) {
      const block = await reader.block(s.round);
      return { id: s.round, name: block?.name ?? 'Tidlegare runde', day: block?.closed ?? null };
    }
    if (s.kind === 'manual') return { id: null, name: 'Skrive i rapporten', day: null };
    if (s.kind === 'interview')
      return { id: s.talk.id, name: 'Tidlegare samtale', day: s.talk.held_on };
    return { id: null, name: 'Tidlegare kjelde', day: null };
  }
}
