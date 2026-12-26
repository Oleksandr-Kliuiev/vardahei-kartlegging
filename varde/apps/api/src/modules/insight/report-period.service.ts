// One report after the other (2.41): a new report starts empty, and the one before is ended with its texts and
// its saved versions. «Angre» takes the last one up again while the new one is still empty. A saved version
// keeps the sheet the client was given: it is read and printed again here, and marked as sent whenever somebody
// remembers it. AuditLog has ids and numbers.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor } from './insight.service.js';
import { SECTIONS, type Section } from './report-input.js';
import { type Client, ReportStore, type Row, sectionsOf, STALE, type Tx } from './report-store.js';
import { docOf } from './report-doc-compose.js';
import { keptOf, type Noted } from './report-versions.js';

/** The number of the report the screen showed: two presses start one report. */
export const PeriodInput = z.strictObject({ number: z.number().int().positive() });
export const VersionSentInput = z.strictObject({ sent: z.boolean() });
const NOT_KEPT = 'Innhaldet i denne versjonen er ikkje lagra.';
/** What the report before had that was not on its findings: the document, and which parts were in it. */
interface Former {
  doc: Prisma.InputJsonValue | null;
  sections: Record<Section, boolean>;
  read: { mark: string | null; at: string | null; by: string | null };
}

@Injectable()
export class ReportPeriods {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
    private readonly events: EventsService,
  ) {}

  /** «Start ny rapport». */
  async start(id: string, { number }: z.infer<typeof PeriodInput>, actor: Actor) {
    const client = await this.store.client(id);
    const next = await this.prisma.$transaction(async (tx) => {
      // Reading it gives every highlight its item, so none is left to turn up in the new report by itself.
      const { report, rows } = await this.store.load(client, tx);
      await this.store.lock(tx, report.id);
      const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      if (now.number !== number) throw new ConflictException(STALE);
      const saved = await tx.clientReportExport.count({
        where: { report_id: report.id, number },
      });
      if (!saved && !rows.some((r) => r.included))
        throw new ConflictException('Rapporten er tom. Vel funn til han først.');
      await this.note(tx, client, report.id, number, rows);
      await tx.clientReportItem.updateMany({
        where: { report_id: report.id, closed_in: null },
        data: { closed_in: number },
      });
      const { rev } = await this.store.touch(tx, report.id, actor, true);
      await tx.clientReport.update({
        where: { id: report.id },
        data: {
          number: number + 1,
          // It starts as the server writes it, with every part; the one before is there for «Gå tilbake».
          ...Object.fromEntries(SECTIONS.map((s) => [s, true])),
          doc: Prisma.DbNull,
          former_doc: {
            doc: now.doc,
            sections: sectionsOf(now),
            read: { mark: now.read_mark, at: now.read_at?.toISOString() ?? null, by: now.read_by },
          },
          exported_mark: null,
          exported_at: null,
          exported_by: null,
          sent_mark: null,
          sent_at: null,
          sent_by: null,
        },
      });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.report.new',
          target: `client:${client.id}`,
          details: { report: report.id, number: number + 1, rev },
        },
      });
      return number + 1;
    });
    this.events.changed('innsikt');
    return { number: next };
  }

  /** A report whose version was saved before sheets were kept is ended with its points written down: those that
   * were approved by the day it was saved, so nothing is said to have been in it that was not. */
  private async note(tx: Tx, client: Client, report: string, number: number, rows: readonly Row[]) {
    const former = await this.store.past.previous({ id: report, number: number + 1 });
    if (!former || former.kept || former.version.number !== number) return;
    const { version, exported_at } = former.version;
    const reader = this.store.sources.reader(client);
    const points: Noted['points'] = [];
    for (const r of rows) {
      const read = r.comment_status === 'godkjend' && r.approved_at && r.approved_at <= exported_at;
      if (!r.included || !read || r.highlight.level === 'ok') continue;
      const title = (r.title ?? (await reader.resolve(r.highlight)).title ?? '').trim();
      if (title) points.push({ item: r.id, title });
    }
    const noted: Noted = { format: 0, points };
    await tx.clientReportExport.update({
      where: { report_id_version: { report_id: report, version } },
      data: { sheet: noted as unknown as Prisma.InputJsonValue },
    });
  }

  /** «Gå tilbake til førre rapport»: while nothing is chosen for the new one. */
  async undo(id: string, { number }: z.infer<typeof PeriodInput>, actor: Actor) {
    const client = await this.store.client(id);
    const former = await this.prisma.$transaction(async (tx) => {
      const { report, rows } = await this.store.load(client, tx);
      await this.store.lock(tx, report.id);
      const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      if (now.number !== number || number < 2) throw new ConflictException(STALE);
      const where = { report_id: report.id, number };
      if (rows.length || now.doc !== null || (await tx.clientReportExport.count({ where })))
        throw new ConflictException('Den nye rapporten har alt innhald.');
      await tx.clientReportItem.updateMany({
        where: { report_id: report.id, closed_in: number - 1 },
        data: { closed_in: null },
      });
      const last = await tx.clientReportExport.findFirst({
        where: { report_id: report.id, number: number - 1 },
        orderBy: { version: 'desc' },
      });
      await this.store.touch(tx, report.id, actor, true);
      const former = now.former_doc as Former | null;
      await tx.clientReport.update({
        where: { id: report.id },
        data: {
          number: number - 1,
          ...former?.sections,
          doc: former?.doc ?? Prisma.DbNull,
          former_doc: Prisma.DbNull,
          exported_mark: last?.mark ?? null,
          exported_at: last?.exported_at ?? null,
          exported_by: last?.exported_by ?? null,
          sent_mark: last?.sent_at ? last.mark : null,
          sent_at: last?.sent_at ?? null,
          sent_by: last?.sent_by ?? null,
          // As it was left: read, or changed since it was saved.
          read_mark: former?.read.mark ?? null,
          read_at: former?.read.at ? new Date(former.read.at) : null,
          read_by: former?.read.by ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.report.back',
          target: `client:${client.id}`,
          details: { report: report.id, number: number - 1 },
        },
      });
      return number - 1;
    });
    this.events.changed('innsikt');
    return { number: former };
  }

  private async row(client: string, version: number) {
    const row = await this.prisma.clientReportExport.findFirst({
      where: { version, report: { client_id: client } },
    });
    if (!row) throw new NotFoundException('Versjonen finst ikkje.');
    return row;
  }

  /** A saved version as the client was given it. */
  async version(id: string, version: number) {
    const client = await this.store.client(id);
    const row = await this.row(client.id, version);
    const kept = keptOf(row.sheet);
    if (!kept) throw new NotFoundException(NOT_KEPT);
    return {
      client: { id: client.id, name: client.name },
      version: row.version,
      number: row.number,
      exported: { by: row.exported_by, at: row.exported_at },
      sent: row.sent_at ? { by: row.sent_by, at: row.sent_at } : null,
      sheet: { ...kept.sheet, doc: kept.sheet.doc ?? docOf(kept.sheet) },
    };
  }

  /** «Merk som sendt» on a version that is kept, whatever the report says by now; `sent: false` takes it back. */
  async markSent(id: string, version: number, sent: boolean, actor: Actor) {
    const client = await this.store.client(id);
    const { report_id } = await this.row(client.id, version);
    const out = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report_id);
      const key = { report_id_version: { report_id, version } };
      const row = await tx.clientReportExport.findUniqueOrThrow({ where: key });
      if (!keptOf(row.sheet)) throw new ConflictException(NOT_KEPT);
      if (sent === !!row.sent_at) return row.sent_at ? { by: row.sent_by, at: row.sent_at } : null;
      const at = sent ? new Date() : null;
      const data = { sent_at: at, sent_by: sent ? actor.name : null };
      await tx.clientReportExport.update({ where: key, data });
      const report = await tx.clientReport.findUniqueOrThrow({ where: { id: report_id } });
      if (report.number === row.number && report.exported_mark === row.mark)
        await tx.clientReport.update({
          where: { id: report_id },
          data: { ...data, sent_mark: sent ? row.mark : null },
        });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: sent ? 'insight.report.sent' : 'insight.report.unsent',
          target: `client:${client.id}`,
          details: { report: report_id, version },
        },
      });
      return at ? { by: actor.name, at } : null;
    });
    this.events.changed('innsikt');
    return { sent: out };
  }
}
