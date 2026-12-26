// «Rapport» on the client page (2.24, Kundeinnsikt): one working report per client, built from its
// highlights. Each highlight is an item of the report, created the first time the report is read (or
// with its highlight, whichever comes first) and gone with it. Every field is saved against the value
// the screen last saw (409 with the current value when another screen changed it), as conversations
// are. What the client reads is a document (2.43, report-document.service.ts); every change to it takes the
// read-through mark away. «Eg har lese gjennom» is the one approval: it holds for exactly the document that is
// printed (its fingerprint), and approves the comments in it. AuditLog has ids and counts.
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Current, ReportDocuments } from './report-document.service.js';
import { stateFor } from './report-doc.js';
import { saidOf } from './report-doc-compose.js';
import { latestVersion, recordVersion, versionView } from './report-versions.js';
import type { Level } from './insight-input.js';
import { type Actor } from './insight.service.js';
import {
  type Due,
  type ItemFieldInput,
  type ReportFieldInput,
  type SentInput,
  type Tone,
} from './report-input.js';
import {
  changed,
  EMPTY,
  ended,
  GONE,
  NOT_READ,
  ORIGIN,
  ReportStore,
  type Row,
  sectionsOf,
  STALE,
  STALE_READ,
  type Tx,
} from './report-store.js';
import type { Resolved } from './report-sources.js';
import { plain } from '@varde/schema/report-doc';

/** The sheet is composed again inside these: a busy database gets the time it takes. */
const SLOW = { timeout: 20_000 };

/** Nothing on it but its own heading: nobody means to send that. */
const blank = ({ doc }: Current) =>
  !(doc.content ?? []).some(
    (n) => !String(n.attrs?.key).startsWith('ramme/') && (plain(n).trim() || n.type === 'bilete'),
  );

@Injectable()
export class ReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
    private readonly documents: ReportDocuments,
    private readonly events: EventsService,
  ) {}

  /** GET: the builder's state and the sheet the server composed from it. */
  async view(id: string) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    const resolved = await this.store.resolveAll(reader, rows);
    const print = await this.documents.current(client, reader, report, rows, resolved);
    const about = await this.store.sources.twins(
      client.id,
      rows.map((r) => r.highlight),
    );
    const history = await this.prisma.clientReportExport.findMany({
      where: { report_id: report.id },
      orderBy: { version: 'desc' },
    });
    return {
      client: { id: client.id, name: client.name },
      report: {
        id: report.id,
        sections: sectionsOf(report),
        tone: report.tone as Tone,
        // The mark holds for the sheet that was read: a source that says something else since
        // (a new round released, a rating changed) takes it away here and at the export.
        read:
          report.read_at && report.read_mark === print.mark && (print.saved || !print.stale)
            ? { by: report.read_by, at: report.read_at }
            : null,
        /** The fingerprint of the sheet as it would be printed now: sent back with «Eg har lese gjennom». */
        mark: print.mark,
        ...versionView(history, report.number, print),
        rev: report.rev,
        /** Which report of the client it is (2.41). */
        number: report.number,
        /** What there is to say in the sections that only some reports have. */
        has: {
          endring: (await this.store.past.previous(report)) !== null,
          uvisst: rows.some((r) => {
            const s = resolved.get(r.id)!;
            return r.included && s.kind === 'tech' && !!s.finding?.review.unchecked.trim();
          }),
        },
      },
      items: rows.map((r) => {
        const s = resolved.get(r.id)!;
        return {
          id: r.id,
          highlight: r.highlight_id,
          kind: r.highlight.kind,
          /** What it is about: two of one report with the same say the same thing twice. */
          about: about.get(r.highlight_id) ?? null,
          origin: ORIGIN[r.highlight.kind as keyof typeof ORIGIN] ?? 'dok',
          level: r.highlight.level as Level,
          included: r.included,
          available: s.available,
          area: r.area,
          due: r.due as Due | null,
          title: r.title ?? s.title ?? '',
          title_default: s.title,
          ...(s.kind === 'document' ? { excerpt: s.excerpt } : {}),
          action: r.action,
          comment: r.comment,
          note: r.note,
          status: this.store.statusOf(r, s),
          /** Approved, but the source says something else since: to be read and approved again. */
          stale: r.comment_status === 'godkjend' && this.store.statusOf(r, s) !== 'godkjend',
          from: r.origin as 'eige' | 'mal',
          length: r.draft_length as Tone | null,
          approved: r.approved_at ? { by: r.approved_by, at: r.approved_at } : null,
          updated_by: r.updated_by,
          updated_at: r.updated_at,
        };
      }),
      sheet: print.sheet,
      document: this.documents.facts(print),
    };
  }

  /** A field of the report: a section, the length of the drafts, the read-through mark. */
  async saveReport(id: string, input: ReportFieldInput, actor: Actor, number?: number) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    const resolved =
      input.field === 'read' && input.value ? await this.store.resolveAll(reader, rows) : null;
    const out = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      if (number !== undefined && number !== now.number) throw ended();
      const current = input.field === 'read' ? now.read_at !== null : now[input.field];
      // A mark another screen set for an older sheet is no mark: it may be set again for this one.
      if (current !== input.expect && !(input.field === 'read' && input.value))
        throw changed(current, now.updated_by, now.updated_at);
      if (input.field === 'read') {
        let mark: string | null = null;
        if (input.value) {
          const fresh = await this.store.rows(tx, report.id);
          // An item made meanwhile (a new highlight) has no source read here: read the page again.
          if (fresh.some((r) => !resolved!.has(r.id))) throw new ConflictException(STALE);
          // The sheet the person read is the one the screen showed: anything newer is read again.
          const read = await this.documents.current(client, reader, now, fresh, resolved!);
          if (blank(read)) throw new ConflictException(EMPTY);
          mark = read.mark;
          if (input.seen !== mark) throw new ConflictException(STALE_READ);
          await this.approve(tx, fresh, resolved!, read, actor);
        }
        await tx.clientReport.update({
          where: { id: report.id },
          data: input.value
            ? { read_by: actor.name, read_at: new Date(), read_mark: mark }
            : {
                ...{ read_by: null, read_at: null },
                // A saved report is still that PDF when the tick is taken away: nobody has changed it.
                ...(now.read_mark === now.exported_mark ? {} : { read_mark: null }),
              },
        });
        if (input.value)
          await tx.auditLog.create({
            data: {
              who: actor.audit,
              what: 'insight.report.read',
              target: `client:${client.id}`,
              details: { report: report.id, rev: now.rev },
            },
          });
        return { value: input.value, rev: now.rev };
      }
      await tx.clientReport.update({
        where: { id: report.id },
        data: { [input.field]: input.value },
      });
      // The length of the drafts changes no text on the sheet; a section and the introduction do.
      const { rev } = await this.store.touch(tx, report.id, actor, input.field !== 'tone');
      return { value: input.value, rev };
    }, SLOW);
    this.events.changed('innsikt');
    return out;
  }

  /** A field of an item, against the value the screen last saw. */
  async saveItem(id: string, itemId: string, input: ItemFieldInput, actor: Actor) {
    const client = await this.store.client(id);
    const { report, source } = await this.store.item(client, itemId);
    const out = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id, itemId);
      const row = await tx.clientReportItem.findUniqueOrThrow({
        where: { id: itemId },
        include: { highlight: true },
      });
      if (row.closed_in !== null) throw ended();
      const current =
        input.field === 'level'
          ? row.highlight.level
          : input.field === 'title'
            ? (row.title ?? source.title ?? '')
            : row[input.field];
      if (current !== input.expect) throw changed(current, row.updated_by, row.updated_at);
      const data: Prisma.ClientReportItemUpdateInput = {
        updated_by: actor.name,
        updated_at: new Date(),
      };
      const back = () => {
        // What the client reads changed after approval: a draft again, to be approved again.
        if (row.comment_status === 'godkjend')
          Object.assign(data, {
            comment_status: 'utkast',
            approved_by: null,
            approved_at: null,
            approved_mark: null,
          });
      };
      if (input.field === 'included') {
        if (input.value && !source.available) throw new BadRequestException(GONE);
        data.included = input.value;
      } else if (input.field === 'area') data.area = input.value;
      else if (input.field === 'due') data.due = input.value;
      else if (input.field === 'level')
        await tx.clientHighlight.update({
          where: { id: row.highlight_id },
          data: { level: input.value },
        });
      else if (input.field === 'title') {
        // Empty, or the source's own title again: the source's title (no override).
        const v = input.value.trim();
        data.title = !v || v === source.title ? null : input.value;
        back();
      } else if (input.field === 'action') {
        data.action = input.value;
        back();
      } else if (input.field === 'comment') {
        data.comment = input.value;
        if (!input.value.trim())
          Object.assign(data, {
            comment_status: 'tom',
            origin: 'eige',
            approved_by: null,
            approved_at: null,
            approved_mark: null,
          });
        else {
          // A text a person has written or changed is theirs (`eige`): «Skriv på nytt» asks before
          // it writes over it.
          data.origin = 'eige';
          if (row.comment_status === 'tom') data.comment_status = 'utkast';
          else back();
        }
      } else data.note = input.value;
      await tx.clientReportItem.update({ where: { id: itemId }, data });
      // The note is for Vardahei only: it is not on the sheet, so the read-through mark stays.
      const { rev } = await this.store.touch(tx, report.id, actor, input.field !== 'note');
      return { value: input.value, rev };
    });
    this.events.changed('innsikt');
    return out;
  }

  /** Whoever has read the report through, has read every comment that stands in it: they are approved for the source as
   * it says now, and the client is handed them (`rapport.csv`). One that is not on the sheet has been read by nobody. */
  private async approve(
    tx: Tx,
    rows: readonly Row[],
    resolved: ReadonlyMap<string, Resolved>,
    { doc, auto }: Pick<Current, 'doc' | 'auto'>,
    actor: Actor,
  ) {
    const [read, written] = [saidOf(doc), saidOf(auto)];
    for (const r of rows) {
      const source = resolved.get(r.id)!;
      if (!r.included || !source.available || !r.comment.trim()) continue;
      const said = read.get(r.id)?.comment ?? null;
      if (
        said === null ||
        (said !== written.get(r.id)?.comment && said.trim() !== r.comment.trim())
      )
        continue;
      if (this.store.statusOf(r, source) === 'godkjend') continue;
      await tx.clientReportItem.update({
        where: { id: r.id },
        data: {
          comment_status: 'godkjend',
          approved_by: actor.name,
          approved_at: new Date(),
          approved_mark: source.mark,
        },
      });
    }
  }

  /** «Lagre som PDF»: read through, or not printed; the export stamped and logged, and the sheet to print. */
  async export(id: string, actor: Actor, confirm?: string) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    const resolved = await this.store.resolveAll(reader, rows);
    const known = confirm ? await this.store.past.known(client) : null;
    const stamped = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      const fresh = await this.store.rows(tx, report.id);
      if (fresh.some((r) => !resolved.has(r.id))) throw new ConflictException(STALE);
      if (!now.read_at) throw new ConflictException(NOT_READ);
      // Only the sheet that was read through is printed. A source that says something else since (a
      // new round released, a highlight taken away) takes the mark away instead.
      const print = await this.documents.current(client, reader, now, fresh, resolved);
      if (print.mark !== now.read_mark || (print.stale && !print.saved)) {
        await tx.clientReport.update({
          where: { id: report.id },
          data: { read_by: null, read_at: null, read_mark: null },
        });
        return null;
      }
      // Only the manual confirmation of this exact sheet records a version.
      if (confirm && confirm !== print.mark) throw new ConflictException(STALE_READ);
      const version = known
        ? await recordVersion(tx, report.id, print, actor.name, { number: now.number, ...known })
        : null;
      // What is edited after this is a change of this version: what the server wrote in it is what it is measured by.
      if (version && !print.saved) {
        const state = stateFor(print.doc, print.auto, print.state, print.doc, print.all);
        await tx.clientReport.update({
          where: { id: report.id },
          data: { doc: state ? (state as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
        });
      }
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: version ? 'insight.report.export' : 'insight.report.print',
          target: `client:${client.id}`,
          details: {
            report: report.id,
            rev: now.rev,
            items: fresh.filter((r) => r.included).length,
            version: version?.version ?? null,
          },
        },
      });
      return {
        exported_at: version?.exported_at ?? null,
        version: version?.version ?? null,
        sheet: print.sheet,
        mark: print.mark,
      };
    }, SLOW);
    this.events.changed('innsikt');
    if (!stamped) throw new ConflictException(STALE_READ);
    return stamped;
  }

  /** «Merk som sendt» (2.29): the exported report went to the client by hand; `sent: false` takes the
   * mark back. Varde sends nothing itself. Each change is in AuditLog. */
  async markSent(id: string, { sent, version, seen }: SentInput, actor: Actor) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    const resolved = await this.store.resolveAll(reader, rows);
    const out = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      const latest = await latestVersion(tx, report.id);
      if (!latest?.mark || latest.number !== report.number)
        throw new ConflictException('Lagre rapporten som PDF før du merkar han som sendt.');
      if (latest.version !== version)
        throw new ConflictException('Det finst ein nyare versjon. Sjekk kva PDF du har sendt.');
      const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      const fresh = await this.store.rows(tx, report.id);
      if (fresh.some((r) => !resolved.has(r.id))) throw new ConflictException(STALE);
      const print = await this.documents.current(client, reader, now, fresh, resolved);
      if (
        print.mark !== latest.mark ||
        seen !== print.mark ||
        now.exported_mark !== print.mark ||
        (!sent && now.sent_at && now.sent_mark !== print.mark)
      )
        throw new ConflictException(
          'Rapporten er endra. Lagre ein ny PDF før du endrar sendemerket.',
        );
      if (sent === !!latest.sent_at)
        return { sent: latest.sent_at ? { by: latest.sent_by, at: latest.sent_at } : null };
      const at = sent ? new Date() : null;
      const data = { sent_at: at, sent_by: sent ? actor.name : null };
      await tx.clientReportExport.update({
        where: { report_id_version: { report_id: report.id, version } },
        data,
      });
      await tx.clientReport.update({
        where: { id: report.id },
        data: { ...data, sent_mark: sent ? print.mark : null },
      });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: sent ? 'insight.report.sent' : 'insight.report.unsent',
          target: `client:${client.id}`,
          details: { report: report.id, rev: now.rev, version },
        },
      });
      return { sent: at ? { by: actor.name, at } : null };
    }, SLOW);
    this.events.changed('innsikt');
    return out;
  }
}
