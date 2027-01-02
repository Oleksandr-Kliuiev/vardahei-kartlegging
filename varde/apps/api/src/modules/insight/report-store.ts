// The working report of a client (2.24) as the report's services share it: the client, its report with an
// item for every highlight that is not of an earlier report (2.41: ended with it, `closed_in`) (made the first time the report is read, or found when the highlight is newer),
// each item's source read now, the sheet composed from them, and the row locks.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ClientHighlight, ClientReport, ClientReportItem, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import type { Level } from './insight-input.js';
import { type Actor } from './insight.service.js';
import { type Due, SECTIONS, type Section, type Status } from './report-input.js';
import { activeItems, composeSheet, type SheetItem, type SheetRound } from './report-sheet.js';
import { type Resolved, ReportSources, type TechSource } from './report-sources.js';
import type { SinceView } from './report-since.js';
import { ReportSince } from './report-since.service.js';
import { readPoints } from '../plans/tech-checks.js';
import { osloDay } from '../reports/report-parts.js';
import type { Grafar } from '@varde/schema/report-graf';
import { composeCharts } from './report-charts.js';

export type Tx = Prisma.TransactionClient;
export type Client = { id: string; slug: string; name: string };
export type Row = ClientReportItem & { highlight: ClientHighlight };
export type Reader = ReturnType<ReportSources['reader']>;

export const NOT_READ = 'Hak av at du har lese gjennom, så kan du lagre.';
export const EMPTY = 'Rapporten er tom. Vel funn, eller skriv noko sjølv.';
export const GONE = 'Kjelda er ikkje tilgjengeleg lenger, så punktet kan ikkje takast med.';
export const STALE = 'Rapporten er endra. Last sida på nytt.';
/** A field written for a report that somebody has ended meanwhile (2.41): it is saved nowhere, and says so. */
export const ended = () =>
  new ConflictException({
    message: 'Rapporten er avslutta på ein annan skjerm. Teksten er ikkje lagra.',
    ended: true,
    statusCode: 409,
  });
export const STALE_READ = 'Rapporten er endra sidan du las han. Les gjennom på nytt og hak av.';

/** The 409 of a field another screen changed, as conversations answer it. */
export function changed(current: unknown, by: string | null, at: Date) {
  return new ConflictException({
    statusCode: 409,
    message: by
      ? `${by} har endra dette feltet sidan du opna det.`
      : 'Feltet er endra på ein annan skjerm sidan du opna det.',
    current,
    updated_by: by,
    updated_at: at,
  });
}

/** The default due of a new item: by its level (the concept: urgent now, the rest within three months). */
const DEFAULT_DUE: Record<string, Due | null> = { kritisk: 'no', bor: 'tre', ok: null };
export const ORIGIN = {
  theme: 'runde',
  finding: 'runde',
  interview: 'samtale',
  manual: 'eige',
} as const;
/** And of a finding of a technical review by its own priority (2.30). */
const TECH_DUE: Record<string, Due> = { hog: 'no', middels: 'tre', lag: 'seks' };
export const sectionsOf = (r: ClientReport) =>
  Object.fromEntries(SECTIONS.map((s) => [s, r[s]])) as Record<Section, boolean>;

/** The report with every part in it, whatever is ticked: what a chart and a template are made from. */
export const ALL_ON = Object.fromEntries(SECTIONS.map((s) => [s, true])) as Record<Section, true>;

const reviewOf = ({ review: r }: TechSource) => ({
  id: r.id,
  held_on: r.held_on?.toISOString().slice(0, 10) ?? null,
  points: readPoints(r.points),
  in_order: r.in_order,
  unchecked: r.unchecked,
});
/** An item of an earlier report that is taken into this one: with the words it had, to be read once more. */
export const again = (r: Pick<ClientReportItem, 'comment_status'>) => ({
  closed_in: null,
  position: null,
  included: true,
  ...(r.comment_status === 'godkjend'
    ? { comment_status: 'utkast', approved_by: null, approved_at: null, approved_mark: null }
    : {}),
});

/** A row and the one it points to are read one after the other: a finding deleted in between is an item without its
 * highlight, which Prisma refuses to give. Read again, the item is gone too. */
export async function whole<T>(read: () => Promise<T>, times = 3): Promise<T> {
  try {
    return await read();
  } catch (e) {
    const torn = e instanceof Error && e.message.includes('Inconsistent query result');
    if (!torn || times <= 1) throw e;
    return whole(read, times - 1);
  }
}

@Injectable()
export class ReportStore {
  constructor(
    private readonly prisma: PrismaService,
    readonly sources: ReportSources,
    private readonly privacy: PrivacyService,
    readonly past: ReportSince,
  ) {}

  async client(id: string): Promise<Client> {
    const c = await this.prisma.client.findFirst({
      where: { id, kind: 'client' },
      select: { id: true, slug: true, name: true },
    });
    if (!c) throw new NotFoundException('Kunden finst ikkje.');
    return c;
  }

  /** The report of the client with an item for every highlight (made here when missing). */
  async load(client: Client, db: Tx = this.prisma) {
    const key = { client_id: client.id };
    // Two screens may be the first to read it: the unique key keeps one row, and both get it.
    if (!(await db.clientReport.count({ where: key })))
      await db.clientReport.createMany({ data: [key], skipDuplicates: true });
    const report = await db.clientReport.findUniqueOrThrow({ where: key });
    const missing = await db.clientHighlight.findMany({
      where: { client_id: client.id, item: null },
      select: { id: true, level: true, kind: true, ref: true },
    });
    if (missing.length) {
      const areas = await this.sources.areas(client, missing);
      const tech = new Map<string, { area: string; due: Due | null }>();
      for (const h of missing.filter((m) => m.kind === 'tech')) {
        const f = await this.sources.techFinding(client.id, (h.ref as { tech: string }).tech);
        if (f) tech.set(h.id, { area: f.area, due: TECH_DUE[f.priority] ?? null });
      }
      await db.clientReportItem.createMany({
        data: missing.map((h) => ({
          report_id: report.id,
          highlight_id: h.id,
          area:
            h.kind === 'document' ? (h.ref as { area: string }).area : (areas.get(h.id) ?? 'anna'),
          due: DEFAULT_DUE[h.level] ?? null,
          ...tech.get(h.id),
        })),
        skipDuplicates: true,
      });
    }
    return { report, rows: await this.rows(db, report.id) };
  }

  /** The items of the report being worked on, in their one order (as somebody put them, else as they were chosen):
   * the sheet lists items of one level in this order, so every reader of the rows must use it. */
  rows(db: Pick<Tx, 'clientReportItem'>, report: string): Promise<Row[]> {
    const read = () =>
      db.clientReportItem.findMany({
        where: { report_id: report, closed_in: null },
        include: { highlight: true },
        orderBy: [
          { position: { sort: 'asc', nulls: 'last' } },
          { highlight: { created_at: 'asc' } },
          { id: 'asc' },
        ],
      });
    return whole(read);
  }

  async resolveAll(reader: Reader, rows: readonly Row[]) {
    const out = new Map<string, Resolved>();
    for (const r of rows) out.set(r.id, await reader.resolve(r.highlight));
    return out;
  }

  /** The state of a comment now: an approval holds for the source as it said then. A source that says
   * something else since (another rating, another zone or score) makes it a draft to approve again. */
  statusOf(r: Row, s: Resolved): Status {
    const status = r.comment_status as Status;
    const holds = r.approved_mark === s.mark || (!!s.former && r.approved_mark === s.former);
    return status === 'godkjend' && s.available && !holds ? 'utkast' : status;
  }

  sheetItem(r: Row, s: Resolved): SheetItem {
    return {
      id: r.id,
      origin: ORIGIN[r.highlight.kind as keyof typeof ORIGIN] ?? 'dok',
      level: r.highlight.level as Level,
      area: r.area,
      due: r.due as Due | null,
      title: (r.title ?? s.title ?? '').trim(),
      action: r.action,
      comment: r.comment,
      status: this.statusOf(r, s),
      active: r.included && s.available,
      round: s.kind === 'theme' || s.kind === 'finding' ? s.round : null,
      talk: s.kind === 'interview' ? s.talk : null,
      document: s.kind === 'document' ? r.highlight.document_id : null,
      ...(s.kind === 'tech' && s.finding ? { review: reviewOf(s.finding) } : {}),
    };
  }

  /** What the server says of the report: the texts of every part, from the findings and the numbers of today. `at`:
   * the day it is made, for the month on it. */
  async sheet(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
    at: Date,
    /** As it was composed before the report was a document (2.43). */
    legacy = false,
  ) {
    const items = rows.map((r) => this.sheetItem(r, resolved.get(r.id)!));
    const round = (b: {
      id: string;
      name: string;
      closed: string | null;
      respondents: number | null;
      zone: { zone: number | null; mean: number | null; critical: number | null };
    }): SheetRound => ({
      id: b.id,
      name: b.name,
      closed: b.closed,
      respondents: b.respondents,
      zone: b.zone.zone,
      mean: b.zone.mean,
      critical: b.zone.critical,
    });
    const rounds = new Map<string, SheetRound>();
    for (const id of new Set(items.flatMap((i) => (i.round ? [i.round] : [])))) {
      const b = await reader.block(id);
      if (b) rounds.set(id, round(b));
    }
    const latest = await reader.assessed();
    const since = await this.since(client, report, rows, resolved, reader, legacy);
    return composeSheet({
      client: client.name,
      now: at,
      sections: sectionsOf(report),
      items,
      latest: latest ? round(latest) : null,
      rounds,
      k: this.privacy.minimumGroupSize,
      legacy,
      sprak: await reader.sprak(),
      since,
      next: await this.next(client.id),
    });
  }

  private readonly drawn = new WeakMap<object, Promise<Grafar>>();
  /** What the charts of the portal show of this client now (2.45), from the sheet with every part on. Read once per
   * request and set of rows, and only when somebody has such a chart or asks for one. */
  charts(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
  ): Promise<Grafar> {
    const known = this.drawn.get(rows);
    if (known) return known;
    const read = (async () => {
      const [sheet, now, trend, plan] = await Promise.all([
        this.sheet(client, reader, { ...report, ...ALL_ON }, rows, resolved, new Date()),
        reader.assessed(),
        reader.trend(),
        this.prisma.planAction.groupBy({
          by: ['status'],
          where: { client_id: client.id },
          _count: { _all: true },
        }),
      ]);
      return composeCharts({
        sheet,
        themes: now?.themes ?? [],
        trend,
        plan: Object.fromEntries(plan.map((p) => [p.status, p._count._all])),
      });
    })();
    this.drawn.set(rows, read);
    return read;
  }

  /** What comes after the report (2.42): whether the measures are followed up in a plan, and the next meeting. No
   * count of the plan: it changes from day to day, and the report does not. */
  private async next(client: string) {
    const [plan, measures] = await Promise.all([
      this.prisma.clientPlan.findUnique({
        where: { client_id: client },
        select: { next_review_on: true },
      }),
      this.prisma.planAction.count({ where: { client_id: client, status: { not: 'dropped' } } }),
    ]);
    const day = plan?.next_review_on?.toISOString().slice(0, 10) ?? null;
    return { planned: measures > 0, meeting: day && day >= osloDay(new Date()) ? day : null };
  }

  /** One reading per request and set of rows: a request composes the sheet more than once. */
  private readonly read = new WeakMap<object, Promise<SinceView | null>>();
  private since(
    client: Client,
    report: ClientReport,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
    reader: Reader,
    legacy: boolean,
  ) {
    const known = this.read.get(rows);
    if (known) return known;
    const items = rows.map((r) => this.sheetItem(r, resolved.get(r.id)!));
    const on = new Set(
      activeItems({ items, sections: sectionsOf(report), legacy }).flatMap((h) =>
        h.level === 'ok' ? [] : [h.id],
      ),
    );
    const view = this.past.view(
      client,
      report,
      rows.filter((r) => on.has(r.id)),
      reader,
    );
    this.read.set(rows, view);
    return view;
  }

  /** Locks the report row (and the item's), so two saves of one report are one after the other. */
  async lock(tx: Tx, report: string, item?: string) {
    await tx.$queryRaw`SELECT id FROM client_report WHERE id = ${report}::uuid FOR UPDATE`;
    if (item)
      await tx.$queryRaw`SELECT id FROM client_report_item WHERE id = ${item}::uuid FOR UPDATE`;
  }

  /** Something the sheet shows changed: the read-through mark goes and the revision counts on. */
  touch(tx: Tx, report: string, actor: Actor, unread: boolean) {
    return tx.clientReport.update({
      where: { id: report },
      data: {
        rev: { increment: 1 },
        updated_by: actor.name,
        updated_at: new Date(),
        ...(unread ? { read_by: null, read_at: null, read_mark: null } : {}),
      },
    });
  }

  /** One item of the client's report with its source read now. */
  async item(client: Client, itemId: string) {
    const { report, rows } = await this.load(client);
    const row = rows.find((r) => r.id === itemId);
    if (!row) {
      const former = { id: itemId, report_id: report.id, closed_in: { not: null } };
      if (await this.prisma.clientReportItem.count({ where: former })) throw ended();
      throw new NotFoundException('Punktet finst ikkje i rapporten.');
    }
    const reader = this.sources.reader(client);
    return { report, row, reader, source: await reader.resolve(row.highlight) };
  }
}
