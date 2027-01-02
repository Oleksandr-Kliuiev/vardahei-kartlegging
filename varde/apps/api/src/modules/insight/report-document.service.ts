// The report as a document somebody edits (2.43). What nobody has touched is written by the server from the findings
// and the numbers, each time it is read; what a person changes stays theirs (report-doc.ts). A plain change of what
// a finding says is saved on the finding too, so the plan, the summary and the next report say the same.
// A report that was saved as PDF stays that PDF until somebody changes it: news in the sources is told, not mixed in.
import { ConflictException, Injectable } from '@nestjs/common';
import { type ClientReport, Prisma } from '@prisma/client';
import { type DocNode, drop, find, itemOf, merge, plain } from '@varde/schema/report-doc';
import { delarAv, harKjelde, type Material, medGrafar } from '@varde/schema/report-mal';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor } from './insight.service.js';
import {
  accepted,
  followed,
  hashOf,
  news,
  nowOf,
  owned,
  ownOf,
  placed,
  reset,
  sectionOf,
  type Shown,
  type State,
  stateFor,
  stateOf,
  takenOut,
  whole,
  without,
} from './report-doc.js';
import { cleanDoc, picturesOf } from './report-doc-clean.js';
import { areaHeading, docOf, dueHeading, type Said, saidOf } from './report-doc-compose.js';
import { tidyImages } from './report-doc-tidy.js';
import { type Level, LEVELS } from './insight-input.js';
import { slideParts, wordsOf } from './report-material.js';
import { AREAS, NAAR, NO_DUE, SECTIONS, type Section } from './report-input.js';
import type { Sheet } from './report-sheet.js';
import type { Resolved } from './report-sources.js';
import {
  ALL_ON,
  type Client,
  ended,
  type Reader,
  ReportStore,
  type Row,
  sectionsOf,
  STALE,
  type Tx,
} from './report-store.js';
import { keptOf, legacyMark } from './report-versions.js';

/** `from`: the fingerprint of the document the screen had; another one is there now: 409 with it. */
export const DocInput = z.strictObject({
  from: z.string().max(64),
  doc: z.unknown(),
  report: z.number().int().positive().optional(),
});
export const ResetInput = z.strictObject({
  /** Blocks, or parts with «/» at the end; «alt» is the whole report. */
  keys: z.array(z.string().min(1).max(120)).min(1).max(400),
  /** The document the screen had: what another screen has saved since is not thrown away unseen. */
  from: z.string().max(64),
});

export interface Current {
  sheet: Sheet & { doc: DocNode };
  doc: DocNode;
  /** What the server wrote when `doc` was made of it: what an edit is a change of. */
  base: DocNode;
  /** What the server would write now. */
  auto: DocNode;
  /** `doc` and `base` with what is kept but not shown: a part that is off, a finding that is out. */
  all: Pick<State, 'doc' | 'base'>;
  mark: string;
  at: Date;
  state: State | null;
  /** It is the saved version, and nobody has changed it since. */
  saved: boolean;
  /** The sources say something else than the saved version. */
  news: boolean;
  /** A source has changed since its comment was read, though the sheet may say the same: it is to be read again. */
  stale: boolean;
}
type Resolves = ReadonlyMap<string, Resolved>;

@Injectable()
export class ReportDocuments {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
    private readonly events: EventsService,
  ) {}

  private shown(report: ClientReport, rows: readonly Row[], resolved: Resolves): Shown {
    const items = new Set(
      rows.filter((r) => r.included && resolved.get(r.id)?.available).map((r) => r.id),
    );
    return (doc: DocNode) => without(doc, items, sectionsOf(report));
  }

  /** The report as it stands now: what is on the screen, what «Eg har lese gjennom» holds for, and what is printed. */
  async current(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: Resolves,
  ): Promise<Current> {
    const state = stateOf(report.doc);
    const stale = rows.some(
      (r) =>
        r.included &&
        r.comment_status === 'godkjend' &&
        this.store.statusOf(r, resolved.get(r.id)!) !== 'godkjend',
    );
    const version = report.exported_mark
      ? await this.prisma.clientReportExport.findFirst({
          where: { report_id: report.id, number: report.number, mark: report.exported_mark },
          orderBy: { version: 'desc' },
        })
      : null;
    const kept = keptOf(version?.sheet ?? null)?.sheet;
    // Saved before the content was kept (24.12): the approved comments of the ticked sections, as then.
    if (!kept && !state && report.exported_mark && report.exported_at) {
      const at = report.exported_at;
      const sheet = await this.store.sheet(client, reader, report, rows, resolved, at, true);
      if (legacyMark(sheet) === report.exported_mark) {
        const doc = docOf(sheet);
        const [mark, saved] = [report.exported_mark, report.read_mark === report.exported_mark];
        return {
          ...{ sheet: { ...sheet, doc }, doc, base: doc, auto: doc, mark, at, state },
          ...{ saved, news: stale, stale, all: { doc, base: doc } },
        };
      }
    }
    const at = new Date();
    const sheet = await this.store.sheet(client, reader, report, rows, resolved, at);
    const auto = docOf(sheet);
    const shown = this.shown(report, rows, resolved);
    const fill = await this.fill(client, reader, report, rows, resolved, [state?.doc, kept?.doc]);
    const live = (s: Pick<State, 'doc' | 'base'>) =>
      fill(nowOf({ base: shown(s.base), doc: shown(s.doc) }, auto));
    const all = (doc: DocNode, base: DocNode) => ({
      doc: state ? whole(shown, doc, state.doc) : doc,
      base: state ? whole(shown, base, state.base) : base,
    });
    if (kept && report.read_mark === report.exported_mark) {
      const doc = kept.doc ?? docOf(kept);
      const base = state ? shown(state.base) : doc;
      return {
        ...{ sheet: { ...kept, doc }, doc, base, auto, mark: report.exported_mark!, state },
        ...{ at: version!.exported_at, saved: true, stale, all: all(doc, base) },
        news: stale || news(live({ doc, base }), doc),
      };
    }
    const doc = state ? live(state) : auto;
    return {
      ...{ sheet: { ...sheet, doc }, doc, base: auto, auto, mark: hashOf(doc), at, state },
      ...{ saved: false, news: false, stale, all: all(doc, auto) },
    };
  }

  /** Puts the numbers of today into the charts of the portal (2.45). They are only read when there is such a chart. */
  private async fill(
    client: Client,
    reader: Reader,
    report: ClientReport,
    rows: readonly Row[],
    resolved: Resolves,
    docs: readonly (DocNode | undefined)[],
  ): Promise<(doc: DocNode) => DocNode> {
    if (!docs.some((d) => d && harKjelde(d))) return (doc) => doc;
    const charts = await this.store.charts(client, reader, report, rows, resolved);
    return (doc) => medGrafar(doc, charts);
  }

  /** What the editor needs besides the document. */
  facts(c: Current) {
    return {
      doc: c.doc,
      hash: hashOf(c.doc),
      ...ownOf(c.doc, c.auto, c.state?.seen),
      // What is new in the sources is no part that somebody deleted from the saved one.
      ...(c.saved ? { gone: [] } : {}),
      news: c.news,
    };
  }

  private async open(id: string) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    return { client, report, rows, reader, resolved: await this.store.resolveAll(reader, rows) };
  }

  /** What a template is filled with for this client (2.46): the report with every part on, whatever is ticked, with what
   * somebody has written in it; the charts; and the same parts as they are said on a slide. Changes nothing. */
  async material(id: string): Promise<Material> {
    const { client, report, rows, reader, resolved } = await this.open(id);
    const all = { ...report, ...ALL_ON };
    const sheet = await this.store.sheet(client, reader, all, rows, resolved, new Date());
    const auto = docOf(sheet);
    const shown = this.shown(all, rows, resolved);
    const state = stateOf(report.doc);
    const doc = state ? nowOf({ base: shown(state.base), doc: shown(state.doc) }, auto) : auto;
    return {
      ord: wordsOf(client.name, new Date()),
      grafar: await this.store.charts(client, reader, report, rows, resolved),
      // What somebody has deleted from the report is there to be put in again.
      rapport: { ...delarAv(auto), ...delarAv(doc) },
      presentasjon: slideParts(sheet, doc),
    };
  }

  /** The document as somebody has it now. */
  async save(id: string, input: z.infer<typeof DocInput>, actor: Actor) {
    const given = cleanDoc(input.doc);
    const { client, report, reader, resolved } = await this.open(id);
    const out = await this.prisma.$transaction(
      async (tx) => {
        await this.store.lock(tx, report.id);
        const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
        if (input.report !== undefined && input.report !== now.number) throw ended();
        const rows = await this.store.rows(tx, report.id);
        if (rows.some((r) => !resolved.has(r.id))) throw new ConflictException(STALE);
        const before = await this.current(client, reader, now, rows, resolved);
        const facts = this.facts(before);
        if (facts.hash !== input.from) throw elsewhere(facts, now);
        const doc = owned(given, new Set(rows.map((r) => r.id)));
        if (hashOf(doc) === facts.hash) return { ...facts, mark: before.mark, rev: now.rev };
        await this.pictures(tx, report.id, doc);
        const gone = await this.follow(tx, now, rows, resolved, before.doc, doc, actor);
        const kept = await this.keep(tx, client, reader, now, resolved, before, doc, actor);
        return { ...kept, ...gone };
      },
      { timeout: 20_000 },
    );
    this.events.changed('innsikt');
    return out;
  }

  /** Composes again after the findings have got what was written, and keeps what is somebody's own. */
  private async keep(
    tx: Tx,
    client: Client,
    reader: Reader,
    report: ClientReport,
    resolved: Resolves,
    before: Current,
    doc: DocNode,
    actor: Actor,
  ) {
    const fresh = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
    const rows = await this.store.rows(tx, report.id);
    const sheet = await this.store.sheet(client, reader, fresh, rows, resolved, new Date());
    const auto = docOf(sheet);
    const shown = this.shown(fresh, rows, resolved);
    // What this edit brings back, by «Angre» or by a part that is written in again, comes as it was left.
    const given = followed(doc, before.state, before.all.base);
    const mine = merge(before.doc, given, shown(before.all.doc)).doc;
    const fill = await this.fill(client, reader, fresh, rows, resolved, [mine]);
    const next = fill(nowOf({ base: shown(before.all.base), doc: shown(mine) }, auto));
    return this.write(tx, fresh, next, auto, before, shown, actor);
  }

  private async write(
    tx: Tx,
    report: ClientReport,
    doc: DocNode,
    auto: DocNode,
    before: Pick<Current, 'state' | 'doc' | 'all'>,
    shown: Shown,
    actor: Actor,
  ) {
    const all = {
      doc: whole(shown, doc, before.all.doc),
      base: whole(shown, auto, before.all.base),
    };
    const state = stateFor(doc, auto, before.state, before.doc, all);
    await tx.clientReport.update({
      where: { id: report.id },
      data: { doc: state ? (state as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
    await tidyImages(tx, report.id);
    const { rev } = await this.store.touch(tx, report.id, actor, true);
    const mark = hashOf(doc);
    return { doc, hash: mark, mark, rev, ...ownOf(doc, auto, state?.seen), news: false };
  }

  /** Every picture shown is one of this report. */
  private async pictures(tx: Tx, report_id: string, doc: DocNode) {
    const ids = picturesOf(doc);
    if (!ids.length) return;
    const there = await tx.clientReportImage.count({ where: { report_id, id: { in: ids } } });
    if (there !== ids.length)
      throw new ConflictException(
        'Eit bilete finst ikkje lenger. Ta det ut, eller set det inn på nytt.',
      );
  }

  /** What the edit means for the findings and the sections: a text that is changed, a finding that is taken out or put
   * back, their order, a section with nothing left in it. Gives the findings and
   * the parts that were taken out. */
  private async follow(
    tx: Tx,
    report: ClientReport,
    rows: readonly Row[],
    resolved: Resolves,
    before: DocNode,
    after: DocNode,
    actor: Actor,
  ): Promise<{ taken: string[]; parts: Section[] }> {
    const [was, is] = [saidOf(before), saidOf(after)];
    const out = takenOut(before, after);
    const put = placed(before, after);
    const areas = [...new Set([...AREAS, ...rows.map((r) => r.area)])];
    const dues = [...Object.entries(NAAR), [null, NO_DUE] as const];
    const order = (said: ReadonlyMap<string, Said>, other: ReadonlyMap<string, Said>) =>
      [...said.keys()].filter((k) => other.has(k));
    const sorted = order(is, was);
    const moved = sorted.join() !== order(was, is).join();
    const place = new Map(
      [...is.keys(), ...rows.map((r) => r.id).filter((r) => !is.has(r))].map((k, i) => [k, i]),
    );
    for (const row of rows) {
      const data: Prisma.ClientReportItemUpdateInput = {
        ...changes(row, was.get(row.id), is.get(row.id), resolved.get(row.id)?.title ?? null),
        ...(out.has(row.id) ? { included: false } : {}),
        ...(!was.has(row.id) && is.has(row.id) && resolved.get(row.id)?.available
          ? { included: true }
          : {}),
        ...(moved ? { position: place.get(row.id)! } : {}),
      };
      const at = put.get(row.id);
      const due = dues.find(([, words]) => at?.due === dueHeading(words));
      const area = areas.find((a) => at?.area === areaHeading(a));
      if (due) data.due = due[0];
      if (area) data.area = area;
      if (LEVELS.includes(at?.level as Level) && at!.level !== row.highlight.level)
        await tx.clientHighlight.update({
          where: { id: row.highlight_id },
          data: { level: at!.level! },
        });
      if (!Object.keys(data).length) continue;
      await tx.clientReportItem.update({
        where: { id: row.id },
        data: { ...data, updated_by: actor.name, updated_at: new Date() },
      });
    }
    const parts = (doc: DocNode) => new Set((doc.content ?? []).flatMap((n) => sectionOf(n) ?? []));
    const [had, has] = [parts(before), parts(after)];
    const flags: Partial<Record<Section, boolean>> = {};
    for (const s of SECTIONS) {
      if (had.has(s) && !has.has(s)) flags[s] = false;
      if (!report[s] && has.has(s)) flags[s] = true;
    }
    if (Object.keys(flags).length)
      await tx.clientReport.update({ where: { id: report.id }, data: flags });
    return { taken: [...out], parts: SECTIONS.filter((s) => flags[s] === false) };
  }

  /** «Hent automatisk tekst»: the blocks as the server writes them. «alt» is the report with nothing changed in it;
   * the findings that are chosen, and their comments, stay. */
  async reset(id: string, { keys, from }: z.infer<typeof ResetInput>, actor: Actor) {
    const { client, report, reader, resolved } = await this.open(id);
    const out = await this.prisma.$transaction(
      async (tx) => {
        await this.store.lock(tx, report.id);
        const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
        const rows = await this.store.rows(tx, report.id);
        if (rows.some((r) => !resolved.has(r.id))) throw new ConflictException(STALE);
        const c = await this.current(client, reader, now, rows, resolved);
        const facts = this.facts(c);
        if (facts.hash !== from) throw elsewhere(facts, now);
        if (!keys.includes('alt')) {
          const all = { doc: drop(c.all.doc, keys), base: drop(c.all.base, keys) };
          const shown = this.shown(now, rows, resolved);
          return this.write(tx, now, reset(c, c.auto, keys), c.auto, { ...c, all }, shown, actor);
        }
        const data = {
          ...Object.fromEntries(SECTIONS.map((s) => [s, true])),
          doc: Prisma.DbNull,
          read_mark: null,
        };
        const fresh = await tx.clientReport.update({ where: { id: report.id }, data });
        const { auto } = await this.current(client, reader, fresh, rows, resolved);
        const all = { doc: auto, base: auto };
        const shown = this.shown(fresh, rows, resolved);
        const before = { state: null, doc: auto, all };
        return this.write(tx, fresh, auto, auto, before, shown, actor);
      },
      { timeout: 20_000 },
    );
    this.events.changed('innsikt');
    return out;
  }

  /** «Teksten min er rett»: what has changed behind these texts is seen, and they stand. */
  async accept(id: string, { keys, from }: z.infer<typeof ResetInput>) {
    const { client, report, reader, resolved } = await this.open(id);
    await this.prisma.$transaction(
      async (tx) => {
        await this.store.lock(tx, report.id);
        const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
        const rows = await this.store.rows(tx, report.id);
        if (rows.some((r) => !resolved.has(r.id))) throw new ConflictException(STALE);
        const c = await this.current(client, reader, now, rows, resolved);
        const facts = this.facts(c);
        if (facts.hash !== from) throw elsewhere(facts, now);
        if (!c.state) return;
        const doc = accepted(c.state, c.auto, keys) as unknown as Prisma.InputJsonValue;
        await tx.clientReport.update({ where: { id: report.id }, data: { doc } });
      },
      { timeout: 20_000 },
    );
    this.events.changed('innsikt');
    return { ok: true };
  }

  /** «Hent nytt frå kjeldene»: a saved report is taken up again with what the sources say today. */
  async refresh(id: string, actor: Actor) {
    const { client, report, rows, reader, resolved } = await this.open(id);
    await this.prisma.$transaction(
      async (tx) => {
        await this.store.lock(tx, report.id);
        const now = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
        const c = await this.current(client, reader, now, rows, resolved);
        if (!c.saved) return;
        const fill = await this.fill(client, reader, now, rows, resolved, [c.doc]);
        const next = fill(nowOf(c, c.auto));
        await this.write(tx, now, next, c.auto, c, this.shown(now, rows, resolved), actor);
      },
      { timeout: 20_000 },
    );
    this.events.changed('innsikt');
    return this.facts(
      await this.open(id).then((o) =>
        this.current(o.client, o.reader, o.report, o.rows, o.resolved),
      ),
    );
  }
}

const elsewhere = (facts: object, now: ClientReport) =>
  new ConflictException({
    statusCode: 409,
    message: 'Rapporten er endra på ein annan skjerm.',
    document: { ...facts, rev: now.rev, by: now.updated_by },
  });

/** The words of a finding somebody has changed on the sheet, for its item: the comment is theirs, and what was
 * approved is to be read again. */
function changes(
  row: Row,
  was: Said | undefined,
  is: Said | undefined,
  source: string | null,
): Prisma.ClientReportItemUpdateInput {
  if (!was || !is) return {};
  const said = <K extends keyof Said>(k: K) => (is[k] !== null && is[k] !== was[k] ? is[k] : null);
  const title = (said('title') ?? said('under'))?.replace(/\s*\n+\s*/g, ' ').trim() ?? null;
  const [action, comment] = [said('action'), said('comment')];
  const data: Prisma.ClientReportItemUpdateInput = {
    ...(title !== null ? { title: !title || title === source ? null : title } : {}),
    ...(action !== null ? { action: action.replace(/\s*\n+\s*/g, ' ').trim() } : {}),
    ...(comment !== null ? { comment: comment.trim(), origin: 'eige' } : {}),
  };
  if (!Object.keys(data).length) return data;
  const empty = !(comment ?? row.comment).trim();
  if (empty || row.comment_status !== 'utkast')
    Object.assign(data, {
      comment_status: empty ? 'tom' : 'utkast',
      approved_by: null,
      approved_at: null,
      approved_mark: null,
    });
  return data;
}

/** The text of a block of the document, for what is said about the report elsewhere. */
export const textOf = (doc: DocNode, key: string) => plain(find(doc, key)).trim();
export const itemsOf = (doc: DocNode) =>
  new Set((doc.content ?? []).flatMap((n) => itemOf(n) ?? []));
