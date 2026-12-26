// The working report of a client (2.24) as the report's services share it: the client, its report with an
// item for every highlight that is not of an earlier report (2.41: ended with it, `closed_in`) (made the first time the report is read, or found when the highlight is newer),
// each item's source read now, the sheet composed from them, the row locks, and the gate of the export.
import { createHash } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ClientHighlight, ClientReport, ClientReportItem, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import type { Level } from './insight-input.js';
import { type Actor } from './insight.service.js';
import { type Due, SECTIONS, type Section, type Status } from './report-input.js';
import {
  activeItems,
  composeSheet,
  type Sheet,
  type SheetItem,
  type SheetRound,
} from './report-sheet.js';
import { type Resolved, ReportSources, type TechSource } from './report-sources.js';
import type { SinceView } from './report-since.js';
import { ReportSince } from './report-since.service.js';
import { keptOf, stands } from './report-versions.js';
import { readPoints } from '../plans/tech-checks.js';
import { osloDay } from '../reports/report-parts.js';

export type Tx = Prisma.TransactionClient;
export type Client = { id: string; slug: string; name: string };
export type Row = ClientReportItem & { highlight: ClientHighlight };
export type Reader = ReturnType<ReportSources['reader']>;

export const NOT_READY = 'PDF-en kan lagrast når alle kommentarane er skrivne og godkjende.';
export const NOT_READ = 'Hak av at du har lese gjennom, så kan du lagre.';
export const EMPTY = 'Ingen funn er med i rapporten enno.';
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
export const ORIGIN = { theme: 'runde', finding: 'runde', interview: 'samtale' } as const;
/** And of a finding of a technical review by its own priority (2.30). */
const TECH_DUE: Record<string, Due> = { hog: 'no', middels: 'tre', lag: 'seks' };
export const sectionsOf = (r: ClientReport) =>
  Object.fromEntries(SECTIONS.map((s) => [s, r[s]])) as Record<Section, boolean>;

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
    return db.clientReportItem.findMany({
      where: { report_id: report, closed_in: null },
      include: { highlight: true },
      orderBy: [
        { position: { sort: 'asc', nulls: 'last' } },
        { highlight: { created_at: 'asc' } },
        { id: 'asc' },
      ],
    });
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

  /** The sheet as the screen shows it (`print` false) or as it is printed (approved items only). `at`: the
   * day whose month it carries. */
  async sheet(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
    print: boolean,
    at = new Date(),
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
    const latest = (await reader.latest()).block;
    const since = await this.since(client, report, rows, resolved, reader);
    return composeSheet({
      client: client.name,
      now: at,
      sections: sectionsOf(report),
      items,
      latest: latest ? round(latest) : null,
      rounds,
      k: this.privacy.minimumGroupSize,
      print,
      sprak: await reader.sprak(),
      intro: report.intro,
      since,
      next: await this.next(client.id),
    });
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
  ) {
    const known = this.read.get(rows);
    if (known) return known;
    const items = rows.map((r) => this.sheetItem(r, resolved.get(r.id)!));
    const on = new Set(
      activeItems({ items, sections: sectionsOf(report), print: false }).flatMap((h) =>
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

  /** The sheet as it would be printed now, and its fingerprint: «Eg har lese gjennom» holds for exactly
   * this sheet, and the export prints it only while it still has the fingerprint that was read. The sheet
   * carries the portal's words and what the client gets, so a change of that setting is a new sheet. The
   * month on it is not: a report nobody has changed since it was saved as PDF keeps the month of that PDF
   * (14.12; at every month turn it counted as changed, and could no longer be marked as sent), and what it says of
   * the report before and of the plan (2.42, `stands`). */
  async print(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
  ) {
    const compose = async (
      at: Date,
    ): Promise<{ sheet: Sheet; mark: string; at: Date; kept?: boolean }> => {
      const sheet = await this.sheet(client, reader, report, rows, resolved, true, at);
      const mark = createHash('sha256').update(JSON.stringify(sheet)).digest('hex').slice(0, 32);
      return { sheet, mark, at };
    };
    if (report.exported_at && report.exported_mark) {
      const saved = await compose(report.exported_at);
      if (saved.mark === report.exported_mark) return saved;
      // Until somebody takes «Eg har lese gjennom» away: then it is read, and saved, as it is today.
      if (report.read_mark === report.exported_mark) {
        const version = await this.prisma.clientReportExport.findFirst({
          where: { report_id: report.id, number: report.number, mark: report.exported_mark },
          orderBy: { version: 'desc' },
        });
        const kept = keptOf(version?.sheet ?? null);
        if (kept && stands(saved.sheet, kept.sheet))
          return { ...saved, sheet: kept.sheet, mark: report.exported_mark, kept: true };
      }
    }
    return compose(new Date());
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

  /** Whether the report may be printed: the concept's `teiknKlar`, on the server. */
  gate(rows: readonly Row[], resolved: ReadonlyMap<string, Resolved>, report: ClientReport) {
    const items = rows.map((r) => this.sheetItem(r, resolved.get(r.id)!));
    const a = activeItems({ items, sections: sectionsOf(report), print: false });
    const missing = a.filter((h) => !h.comment.trim()).length;
    const drafts = a.filter((h) => h.comment.trim() && h.status !== 'godkjend').length;
    return { count: a.length, missing, drafts, ready: a.length > 0 && !missing && !drafts };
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
