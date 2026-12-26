// What became of the points of the report before (2.41), read from what the portal already knows: the latest
// released round of the same survey, the latest conversation on the same guide, the action plan and the reviews.
// Nothing is stored; report-since.ts puts it in words.
import { Injectable } from '@nestjs/common';
import type { ClientReport, ClientReportExport } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { composeChanges } from '../plans/plan-change.js';
import { foundOn, type Measured, knownMeasures } from '../plans/plan-known.js';
import { findingKey } from '../plans/plan-match.js';
import { type PlanStatus, PENDING } from '../plans/plan-input.js';
import { change, lastSeen, type Point, readPoints, turned } from '../plans/tech-checks.js';
import { osloDay } from '../reports/report-parts.js';
import { type RoundBlock, RoundInsight } from '../reports/round-insight.js';
import { type Level, LEVELS, RATING_LEVEL, ZONE_LEVEL } from './insight-input.js';
import { roundView } from './insight-view.js';
import { ReportSources } from './report-sources.js';
import { composeSince, longDay, type Since, type SinceView } from './report-since.js';
import type { Client, Reader, Row } from './report-store.js';
import { type Kept, keptOf, notedOf } from './report-versions.js';
import { subjectOf } from '../findings/own-rules.js';
import { type DocSprak, levelWord, zoneWord } from './sprak-ord.js';

/** A point of the report before: its title as the client read it, and its item while that is there. */
interface Before {
  title: string;
  row: Row | null;
}
interface Previous {
  version: ClientReportExport;
  kept: Kept | null;
}
type Later = (round: string) => Promise<RoundBlock | undefined>;
type Said = Omit<Since, 'title'>;
/** A finding measured again, by the rule it was found with. */
interface Again {
  block: RoundBlock;
  now: 'below' | 'few' | 'medium' | 'high';
}
const SHARE = { below: 0, few: 1, medium: 1, high: 2 } as const;
const UNKNOWN: Said = { became: 'ukjent', now: '' };

/** The same thing measured twice on one scale, lower is better. `ok`: it is in order now. Unchanged and in order both
 * times, it was in the report for another reason than its number, and the number says nothing of that. */
function moved(before: number, after: number, ok: boolean, now: string): Said {
  if (after < before) return ok ? { became: 'betre', now } : { became: 'att', now, turn: 'betre' };
  if (after > before) return { became: 'att', now, turn: 'svakare' };
  return { became: ok ? 'uvisst' : 'att', now };
}
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

@Injectable()
export class ReportSince {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: ReportSources,
    private readonly rounds: RoundInsight,
  ) {}

  /** The report the client got before this one: of the latest one that was saved, the last version that was sent,
   * else the last. */
  async previous(report: Pick<ClientReport, 'id' | 'number'>): Promise<Previous | null> {
    const versions = await this.prisma.clientReportExport.findMany({
      where: { report_id: report.id, number: { lt: report.number } },
      orderBy: [{ number: 'desc' }, { version: 'desc' }],
    });
    const of = versions.filter((v) => v.number === versions[0]?.number);
    const version = of.find((v) => v.sent_at) ?? of[0];
    return version ? { version, kept: keptOf(version.sheet) } : null;
  }

  /** What to compare a later report with, kept beside the sheet: the rounds and the reviews known by then. */
  async known(client: Client): Promise<Pick<Kept, 'rounds' | 'reviews'>> {
    const [rounds, reviews] = await Promise.all([
      this.rounds.latestOfEach(client),
      this.reviews(client.id),
    ]);
    return { rounds: rounds.map((r) => r.id), reviews: reviews.map((r) => r.id) };
  }

  private reviews(client: string) {
    return this.prisma.techReview.findMany({
      where: { client_id: client, status: 'done' },
      select: { id: true, held_on: true, points: true },
      orderBy: [{ held_on: 'asc' }, { created_at: 'asc' }],
    });
  }

  /** The points to follow up in the report before, as the client read them. A version from before 24.12 has no
   * sheet: then what was written down when it was ended (report-period.service.ts). */
  private async points({ kept, version }: Previous): Promise<Before[]> {
    const said = kept
      ? (kept.sheet.funn ?? []).flatMap((g) => g.blocks)
      : (notedOf(version.sheet)?.points ?? []);
    const rows = await this.prisma.clientReportItem.findMany({
      where: { report_id: version.report_id, id: { in: said.map((p) => p.item) } },
      include: { highlight: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return said.map((p) => ({ title: p.title, row: byId.get(p.item) ?? null }));
  }

  async view(
    client: Client,
    report: ClientReport,
    /** The items on the sheet that are to be followed up. */
    rows: readonly Row[],
    reader: Reader,
  ): Promise<SinceView | null> {
    const previous = await this.previous(report);
    if (!previous) return null;
    const sprak = await reader.sprak();
    const before = await this.points(previous);
    const [blocks, reviews, known] = await Promise.all([
      this.rounds.latestOfEach(client),
      this.reviews(client.id),
      knownMeasures(this.prisma, this.sources, client.id),
    ]);
    const marks = [
      ...before.flatMap((b) => (b.row ? [b.row.highlight] : [])),
      ...rows.map((r) => r.highlight),
    ];
    const subjects = await this.sources.subjects(client.id, marks);
    const surveys = new Map<string, Promise<string | null>>();
    const surveyOf = (round: string) => {
      const read = surveys.get(round) ?? this.rounds.surveyOf(round);
      surveys.set(round, read);
      return read;
    };
    for (const m of marks) {
      const ref = m.ref as Record<string, string>;
      if (m.kind === 'theme')
        subjects.set(m.id, `theme:${await surveyOf(ref.round!)}:${ref.theme}`);
      if (m.kind !== 'tech') continue;
      const f = await this.sources.techFinding(client.id, ref.tech!);
      if (f) subjects.set(m.id, `tech:${findingKey(f)}`);
    }
    // What a point is about; one about nothing that has a name is about itself.
    const about = (highlight: string) => subjects.get(highlight) ?? highlight;
    const here = new Set(rows.map((r) => about(r.highlight_id)));
    // The latest round of the same survey, when it is a later one than the round a point is of. Of a round that
    // cannot be read any more nothing is known.
    const laterThan = async (round: string) => {
      const [survey, own] = [await surveyOf(round), await reader.block(round)];
      if (!own?.closed) return undefined;
      const { closed } = own;
      return blocks.find(
        (b) => b.template === survey && b.id !== round && (b.closed ?? '') >= closed,
      );
    };
    const again = await this.askedAgain(client, before, laterThan);
    const points: Since[] = [];
    for (const b of before) {
      const s = await this.became(client, b, {
        known,
        sprak,
        again,
        reader,
        laterThan,
      });
      // A point that stands in this report too is not put right, whatever else is known.
      const still = !!b.row && here.has(about(b.row.highlight_id)) && s.became !== 'att';
      points.push({ title: b.title, ...(still ? { became: 'att' as const, now: '' } : s) });
    }
    const was = new Set(before.flatMap((b) => (b.row ? [about(b.row.highlight_id)] : [])));
    const fresh = rows.filter((r) => !was.has(about(r.highlight_id))).length;
    const saved = osloDay(previous.version.exported_at);
    return composeSince({
      saved,
      points,
      fresh,
      changes: this.changes(previous, saved, blocks, reviews, sprak),
    });
  }

  /** The surveys and the control points that were measured after the report before. */
  private changes(
    { kept }: Previous,
    saved: string,
    blocks: readonly RoundBlock[],
    reviews: readonly { id: string; held_on: Date | null; points: unknown }[],
    sprak: DocSprak,
  ) {
    const then = (r: { id: string; held_on: Date | null }) =>
      kept ? kept.reviews.includes(r.id) : (day(r.held_on) ?? '') <= saved;
    const points = (list: typeof reviews): Point[] =>
      lastSeen(list.map((r) => readPoints(r.points)));
    const old = reviews.filter(then);
    // One from before that was entered later is no news of how it is now.
    const last = day(old.at(-1)?.held_on ?? null);
    const since = reviews.filter((r) => !then(r) && last !== null && (day(r.held_on) ?? '') > last);
    const pair = old.length && since.length ? [points(old), points(since)] : null;
    return composeChanges({
      surveys: blocks
        .filter((b) => (kept ? !kept.rounds.includes(b.id) : (b.closed ?? '') > saved))
        .map(roundView),
      sprak,
      checks: pair && change(pair),
      turned: pair ? turned(pair) : { fixed: [], lost: [] },
      first: 'Førre rapport',
    });
  }

  /** The survey findings of the report before that a later round of the same survey asked about again. */
  private async askedAgain(client: Client, before: readonly Before[], laterThan: Later) {
    const byRound = new Map<string, { block: RoundBlock; findings: string[] }>();
    for (const { row } of before) {
      if (row?.highlight.kind !== 'finding') continue;
      const finding = (row.highlight.ref as { finding: string }).finding;
      const round = await this.rounds.roundOfFinding(client.id, finding);
      const later = round ? await laterThan(round) : undefined;
      if (!later) continue;
      const at = byRound.get(later.id) ?? { block: later, findings: [] };
      at.findings.push(finding);
      byRound.set(later.id, at);
    }
    const out = new Map<string, Again>();
    for (const { block, findings } of byRound.values())
      for (const [f, now] of await this.rounds.askedAgain(block.id, client, findings))
        out.set(f, { block, now });
    return out;
  }

  private async became(
    client: Client,
    { row }: Before,
    at: {
      known: Awaited<ReturnType<typeof knownMeasures>>;
      sprak: DocSprak;
      again: ReadonlyMap<string, Again>;
      reader: Reader;
      laterThan: Later;
    },
  ): Promise<Said> {
    if (!row) return UNKNOWN;
    const { highlight: h } = row;
    const ref = h.ref as Record<string, string>;
    const said =
      h.kind === 'finding'
        ? await this.finding(client, ref.finding!, at)
        : h.kind === 'theme'
          ? await this.theme(ref.round!, ref.theme!, at)
          : h.kind === 'interview'
            ? await this.question(client, ref.interview!, ref.question!, at.sprak)
            : null;
    return said ?? this.planned(client, row, at);
  }

  private async finding(
    client: Client,
    id: string,
    at: { again: ReadonlyMap<string, Again>; reader: Reader; laterThan: Later },
  ): Promise<Said | null> {
    const own = await this.rounds.roundOfFinding(client.id, id);
    const later = own ? await at.laterThan(own) : undefined;
    if (!own || !later) return null;
    const before = (await at.reader.block(own))?.findings.find((f) => f.id === id);
    const asked = at.again.get(id);
    const rule = (await this.rounds.rulesOf(client.id, [id])).get(id);
    const found = rule && later.findings.find((f) => subjectOf(f.key) === subjectOf(rule));
    if (found) {
      // Less serious, or more, by one and the same rule: an edited rule is no change at the client.
      const step =
        asked && asked.now !== 'few' && before
          ? SHARE[asked.now] - (before.level === 'high' ? 2 : 1)
          : 0;
      return {
        became: 'att',
        now: found.tal,
        where: later.name,
        ...(step ? { turn: step < 0 ? ('betre' as const) : ('svakare' as const) } : {}),
      };
    }
    if (!asked) return null;
    if (asked.now === 'below') return { became: 'betre', now: '', where: later.name };
    if (asked.now === 'few')
      return { became: 'uvisst', now: 'For få svar til å seie det sikkert', where: later.name };
    // The rule asks for more now than it did: by the measure the client was given, it stands.
    return { became: 'att', now: 'Målt på nytt', where: later.name };
  }

  private async theme(
    round: string,
    id: string,
    at: { sprak: DocSprak; reader: Reader; laterThan: Later },
  ): Promise<Said | null> {
    const later = await at.laterThan(round);
    const after = later?.themes.find((t) => t.id === id)?.zone ?? null;
    const before = (await at.reader.block(round))?.themes.find((t) => t.id === id)?.zone ?? null;
    if (!later || after === null || before === null) return null;
    if (!(await this.rounds.sameTheme(round, later.id, id))) return null;
    const now = zoneWord(after, at.sprak.ordsett);
    return { ...moved(before, after, ZONE_LEVEL[after] === 'ok', now), where: later.name };
  }

  private async question(
    client: Client,
    interview: string,
    id: string,
    sprak: DocSprak,
  ): Promise<Said | null> {
    const q = await this.sources.askedAgain(client.id, interview, id);
    if (!q) return null;
    const [before, after] = [RATING_LEVEL[q.before], RATING_LEVEL[q.now]];
    const rank = (l: Level) => LEVELS.length - LEVELS.indexOf(l);
    const held = q.held_on ? ` ${longDay(q.held_on)}` : '';
    const now = `«${levelWord(after, sprak.ordsett)}» i samtalen${held}`;
    return moved(rank(before), rank(after), after === 'ok', now);
  }

  /** Not measured again: what the action plan says of it. */
  private async planned(
    client: Client,
    { highlight: h }: Row,
    { known, reader }: { known: Awaited<ReturnType<typeof knownMeasures>>; reader: Reader },
  ): Promise<Said> {
    let has: Measured | null = null;
    if (h.kind === 'tech') {
      const f = await this.sources.techFinding(client.id, (h.ref as { tech: string }).tech);
      if (!f) return UNKNOWN;
      has = known.tech(f, f.review.held_on);
      // Found once more in a later review: it has come back, or was never put right.
      const later = f.review.held_on
        ? await this.prisma.techFinding.findMany({
            where: {
              kind: 'funn',
              review: { client_id: client.id, status: 'done', held_on: { gt: f.review.held_on } },
            },
            include: { review: { select: { name: true, held_on: true } } },
            orderBy: { review: { held_on: 'desc' } },
          })
        : [];
      const found = later.find((x) => findingKey(x) === findingKey(f));
      if (found && known.tech(found, found.review.held_on)?.status !== 'done')
        return { became: 'att', now: 'Funne att', where: found.review.name };
    } else {
      const source = await reader.resolve(h);
      const subject = (await this.sources.subjects(client.id, [h])).get(h.id) ?? null;
      // A measure that was done before this was found is about the time before.
      const found = await foundOn(reader, source);
      has = known.of({ highlight: h.id, subject, title: source.title ?? '', day: found });
    }
    if (!has) return UNKNOWN;
    const action = await this.prisma.planAction.findUnique({
      where: { id: has.id },
      select: { status: true, done_on: true, due_on: true },
    });
    const status = action?.status as PlanStatus | undefined;
    if (status === 'done')
      return {
        became: 'retta',
        now: action!.done_on ? longDay(day(action!.done_on)!) : '',
      };
    if (status === 'accepted') return { became: 'att', now: 'De har valt å leve med risikoen' };
    if (status && PENDING.includes(status))
      return {
        became: 'att',
        now: status === 'doing' ? 'Arbeidet er i gang' : 'Står i tiltaksplanen',
      };
    return UNKNOWN;
  }
}
