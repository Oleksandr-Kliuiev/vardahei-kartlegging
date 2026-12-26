// «Teknisk» (2.30): the technical reviews of a client — the control points, the findings with priority and
// advice, what is in order and what could not be checked. Written by hand or read from one of our own reports
// in the bank (tech-import.ts). A review is a draft until it is marked done; only a done one gives highlights
// to the client report and measures to the action plan, and it is reopened to be changed. Admin session only;
// AuditLog keeps ids and counts, never a text.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, TechFinding, TechReview } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor, InsightService } from '../insight/insight.service.js';
import { requestLedgerExport } from '../retention/ledger-signal.js';
import { plannedFindings } from './plan-match.js';
import { recordDeletion } from './plan-retention.js';
import { CheckLists } from './check-lists.service.js';
import {
  countPoints,
  listText,
  mergeList,
  parseList,
  type Point,
  readPoints,
  SUGGESTED,
} from './tech-checks.js';
import { readReport } from './tech-import.js';
import {
  after,
  type CreateFinding,
  type CreateReview,
  dayOf,
  PRIORITIES,
  REVIEW_FIELDS,
  type SaveFinding,
  type SaveReview,
  stale,
  type SavePoints,
  toDay,
  today,
} from './tech-input.js';
import { dropFindings } from '../insight/report-doc-tidy.js';

type Tx = Prisma.TransactionClient;
type Full = TechReview & {
  tech_findings: TechFinding[];
  document: { id: string; name: string } | null;
};

const MISSING = 'Gjennomgangen finst ikkje hos denne kunden.';
const stored = (points: readonly Point[]) => points.map((p) => ({ ...p })) as Prisma.InputJsonValue;
const LOCKED = 'Gjennomgangen er ferdig. Opne han att for å endre noko.';
const include = {
  tech_findings: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
  document: { select: { id: true, name: true } },
} satisfies Prisma.TechReviewInclude;

const countFindings = (list: readonly Pick<TechFinding, 'kind' | 'priority'>[]) =>
  Object.fromEntries(
    PRIORITIES.map((p) => [p, list.filter((f) => f.kind === 'funn' && f.priority === p).length]),
  ) as Record<(typeof PRIORITIES)[number], number>;

@Injectable()
export class TechService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly insight: InsightService,
    private readonly lists: CheckLists,
  ) {}

  private async client(id: string) {
    const c = await this.prisma.client.findFirst({
      where: { id, kind: 'client' },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Kunden finst ikkje.');
  }

  private head(r: Full) {
    return {
      id: r.id,
      name: r.name,
      held_on: dayOf(r.held_on),
      status: r.status as 'draft' | 'done',
      document: r.document,
      done: r.done_at && r.done_by ? { at: r.done_at, by: r.done_by } : null,
      findings: countFindings(r.tech_findings),
      checks: countPoints(readPoints(r.points)),
      version: r.updated_at.toISOString(),
    };
  }

  /** Newest first: the day it was held, then when it was made. */
  async list(client: string) {
    await this.client(client);
    const rows = await this.prisma.techReview.findMany({
      where: { client_id: client },
      include,
      orderBy: [{ held_on: { sort: 'desc', nulls: 'first' } }, { created_at: 'desc' }],
    });
    return rows.map((r) => this.head(r));
  }

  private async find(client: string, id: string, db: Pick<Tx, 'techReview'> = this.prisma) {
    const r = await db.techReview.findFirst({ where: { id, client_id: client }, include });
    if (!r) throw new NotFoundException(MISSING);
    return r;
  }

  async view(client: string, id: string) {
    const r = await this.find(client, id);
    const [marks, { planned }] = await Promise.all([
      this.prisma.clientHighlight.findMany({
        where: {
          client_id: client,
          kind: 'tech',
          source: { in: r.tech_findings.map((f) => f.id) },
        },
        select: { id: true, source: true },
      }),
      plannedFindings(this.prisma, client),
    ]);
    const mark = new Map(marks.map((m) => [m.source, m.id]));
    return {
      ...this.head(r),
      scope: r.scope,
      summary: r.summary,
      in_order: r.in_order,
      unchecked: r.unchecked,
      points: readPoints(r.points),
      /** The same list as text, for «Endre lista». */
      list: listText(readPoints(r.points)),
      rows: r.tech_findings.map((f) => ({
        id: f.id,
        kind: f.kind as 'funn' | 'steg',
        priority: f.priority,
        area: f.area,
        title: f.title,
        place: f.place,
        detail: f.detail,
        advice: f.advice,
        version: f.updated_at.toISOString(),
        highlight: mark.get(f.id) ?? null,
        in_plan: planned(f, r.held_on),
      })),
    };
  }

  private audit(tx: Tx, actor: Actor, what: string, client: string, details: object) {
    return tx.auditLog.create({
      data: { who: actor.audit, what, target: `client:${client}`, details: { ...details } },
    });
  }

  /** The list a review starts with. From an earlier review the points keep their ids, so a reworded one is
   * still known as the same; the answers are for this time. */
  private async startPoints(client: string, from: CreateReview['points']): Promise<Point[]> {
    if (!from) return [];
    if (from === 'suggested') return mergeList([], parseList(SUGGESTED)).points;
    if ('list' in from) return mergeList([], parseList(await this.lists.content(from.list))).points;
    return readPoints((await this.find(client, from.review)).points).map((p) => ({
      ...p,
      state: null,
    }));
  }

  async create(client: string, input: CreateReview, actor: Actor) {
    await this.client(client);
    let read: ReturnType<typeof readReport> | null = null;
    if (input.document) {
      const doc = await this.prisma.clientDocument.findFirst({
        where: { id: input.document, client_id: client },
        select: { text: true, format: true },
      });
      if (!doc) throw new NotFoundException('Dokumentet finst ikkje hos denne kunden.');
      if (doc.format !== 'docx')
        throw new BadRequestException(
          'Varde kan berre hente funn frå Word-dokument. Last opp Word-fila av rapporten.',
        );
      read = readReport(doc.text);
    }
    const points = await this.startPoints(client, input.points);
    const now = new Date();
    const made = await this.prisma.$transaction(async (tx) => {
      const row = await tx.techReview.create({
        data: {
          client_id: client,
          document_id: input.document ?? null,
          name: input.name,
          held_on: toDay(input.held_on),
          points: stored(points),
          created_by: actor.name,
          updated_by: actor.name,
          updated_at: now,
          ...(read
            ? {
                summary: read.summary,
                in_order: read.in_order,
                unchecked: read.unchecked,
                tech_findings: {
                  create: read.findings.map((f, i) => ({
                    ...f,
                    position: i + 1,
                    updated_at: now,
                    updated_by: actor.name,
                  })),
                },
              }
            : {}),
        },
        select: { id: true },
      });
      await this.audit(tx, actor, 'tech.review.create', client, {
        review: row.id,
        ...(read ? { document: input.document, findings: read.findings.length } : {}),
      });
      return row;
    });
    this.events.changed('innsikt');
    return {
      id: made.id,
      read: read
        ? {
            findings: read.findings.filter((f) => f.kind === 'funn').length,
            steps: read.findings.filter((f) => f.kind === 'steg').length,
            unsure: read.unsure,
          }
        : null,
    };
  }

  /** Locks the review for a change; a done one is reopened first. */
  private async open(tx: Tx, client: string, id: string) {
    await tx.$queryRaw`SELECT id FROM tech_review WHERE id = ${id}::uuid AND client_id = ${client}::uuid FOR UPDATE`;
    const r = await this.find(client, id, tx);
    if (r.status === 'done') throw new ConflictException(LOCKED);
    return r;
  }

  async save(client: string, id: string, input: SaveReview, actor: Actor) {
    const { points, expect } = input;
    const next = await this.prisma.$transaction(async (tx) => {
      const r = await this.open(tx, client, id);
      const now = { ...r, held_on: dayOf(r.held_on) };
      const data: Prisma.TechReviewUpdateInput = {};
      for (const k of REVIEW_FIELDS) {
        const value = input[k];
        if (value === undefined) continue;
        // What is there is what was to be put there, or what the screen saw: else somebody was first.
        if (now[k] !== value && now[k] !== expect?.[k])
          throw new ConflictException({
            statusCode: 409,
            message: `${r.updated_by ?? 'Nokon'} har endra dette sidan du byrja å skrive.`,
            field: k,
            current: now[k],
          });
        if (k === 'held_on') data.held_on = toDay(value);
        else data[k] = value ?? '';
      }
      if (points) {
        const all = readPoints(r.points);
        for (const [key, state] of Object.entries(points)) {
          const point = all.find((p) => p.id === key);
          if (!point)
            throw new ConflictException('Punktet er teke ut av lista. Last sida på nytt.');
          point.state = state;
        }
        data.points = stored(all);
      }
      const at = after(r.updated_at.toISOString());
      await tx.techReview.update({
        where: { id },
        data: { ...data, updated_at: at, updated_by: actor.name },
      });
      return at;
    });
    this.events.changed('innsikt');
    return { version: next.toISOString() };
  }

  /** «Endre lista»: the whole list as text. Answers stay with their points (tech-checks.ts, `mergeList`), also
   * those given on another screen while this one was writing; a list changed there meanwhile is refused. */
  async saveList(client: string, id: string, input: SavePoints, actor: Actor) {
    const next = await this.prisma.$transaction(async (tx) => {
      const r = await this.open(tx, client, id);
      const now = readPoints(r.points);
      if (listText(now) !== input.expect)
        throw new ConflictException({
          statusCode: 409,
          message: `${r.updated_by ?? 'Nokon'} har endra lista sidan du opna ho.`,
          field: 'list',
          current: listText(now),
        });
      const at = after(r.updated_at.toISOString());
      const { points, reworded } = mergeList(now, parseList(input.content));
      await tx.techReview.update({
        where: { id },
        data: { points: stored(points), updated_at: at, updated_by: actor.name },
      });
      return { at, points: points.length, reworded };
    });
    this.events.changed('innsikt');
    return { version: next.at.toISOString(), points: next.points, reworded: next.reworded };
  }

  /** «Merk som ferdig» and «Opne att». Nothing is hidden by it: what is not checked is said as such. */
  async setDone(client: string, id: string, done: boolean, version: string, actor: Actor) {
    const next = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tech_review WHERE id = ${id}::uuid AND client_id = ${client}::uuid FOR UPDATE`;
      const r = await this.find(client, id, tx);
      if ((r.status === 'done') === done) return r.updated_at;
      if (r.updated_at.toISOString() !== version) throw stale(r.updated_by);
      const at = after(version);
      await tx.techReview.update({
        where: { id },
        data: {
          status: done ? 'done' : 'draft',
          // A comparison needs a day: the one it was held, or this one.
          ...(done && !r.held_on ? { held_on: toDay(today()) } : {}),
          done_at: done ? at : null,
          done_by: done ? actor.name : null,
          updated_at: at,
          updated_by: actor.name,
        },
      });
      await this.audit(tx, actor, done ? 'tech.review.done' : 'tech.review.reopen', client, {
        review: id,
      });
      return at;
    });
    this.events.changed('innsikt');
    return { version: next.toISOString() };
  }

  /** A finding that goes takes its highlight (and the item in the report) with it; a measure in the plan is
   * an agreement of its own and stays. */
  private async dropMarks(tx: Tx, client: string, findings: readonly string[]) {
    if (findings.length)
      await dropFindings(tx, [client], () =>
        tx.clientHighlight.deleteMany({
          where: { client_id: client, kind: 'tech', source: { in: [...findings] } },
        }),
      );
  }

  async remove(client: string, id: string, version: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tech_review WHERE id = ${id}::uuid AND client_id = ${client}::uuid FOR UPDATE`;
      const r = await this.find(client, id, tx);
      if (r.updated_at.toISOString() !== version) throw stale(r.updated_by);
      await this.dropMarks(
        tx,
        client,
        r.tech_findings.map((f) => f.id),
      );
      await recordDeletion(tx, client, actor.audit, { tech_reviews: [id] });
      await tx.techReview.delete({ where: { id } });
      await this.audit(tx, actor, 'tech.review.delete', client, {
        review: id,
        findings: r.tech_findings.length,
      });
    });
    await requestLedgerExport();
    this.events.changed('innsikt');
    return { id };
  }

  async addFinding(client: string, id: string, input: CreateFinding, actor: Actor) {
    const made = await this.prisma.$transaction(async (tx) => {
      const r = await this.open(tx, client, id);
      const last = r.tech_findings.at(-1)?.position ?? 0;
      return tx.techFinding.create({
        data: {
          ...input,
          review_id: id,
          position: last + 1,
          updated_at: new Date(),
          updated_by: actor.name,
        },
        select: { id: true },
      });
    });
    this.events.changed('innsikt');
    return made;
  }

  async saveFinding(client: string, id: string, finding: string, input: SaveFinding, actor: Actor) {
    const { version, ...fields } = input;
    const next = await this.prisma.$transaction(async (tx) => {
      const r = await this.open(tx, client, id);
      const row = r.tech_findings.find((f) => f.id === finding);
      if (!row) throw new NotFoundException('Funnet finst ikkje i gjennomgangen.');
      if (row.updated_at.toISOString() !== version) throw stale(row.updated_by);
      const at = after(version);
      await tx.techFinding.update({
        where: { id: finding },
        data: { ...fields, updated_at: at, updated_by: actor.name },
      });
      return at;
    });
    this.events.changed('innsikt');
    return { version: next.toISOString() };
  }

  async removeFinding(client: string, id: string, finding: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.open(tx, client, id);
      if (!r.tech_findings.some((f) => f.id === finding))
        throw new NotFoundException('Funnet finst ikkje i gjennomgangen.');
      await this.dropMarks(tx, client, [finding]);
      await tx.techFinding.delete({ where: { id: finding } });
      await this.audit(tx, actor, 'tech.finding.delete', client, { review: id, finding });
    });
    this.events.changed('innsikt');
    return { id: finding };
  }

  /** «Ta med alle i rapporten»: every finding of the done review becomes a highlight, as one does alone. */
  async toReport(client: string, id: string, actor: Actor) {
    const r = await this.find(client, id);
    if (r.status !== 'done') throw new ConflictException('Merk gjennomgangen som ferdig først.');
    let created = 0;
    for (const f of r.tech_findings.filter((x) => x.kind === 'funn'))
      if ((await this.insight.mark(client, { kind: 'tech', ref: { tech: f.id } }, actor)).created)
        created += 1;
    return { created };
  }
}
