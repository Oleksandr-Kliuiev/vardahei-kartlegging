// «Tiltaksplan» (2.31): what a client and Vardahei do about what was found, and how far it is. Measures come
// from the findings and steps of done technical reviews, from the approved items of the client report
// (rounds, conversations and documents, so nothing reaches the plan that the client may not read) or are
// written by hand; each source gives one measure. The texts are the plan's own: an agreement does not change
// when its source does. `overview` is the same for every client: what is late, what is due, who has a status
// meeting coming. Admin session only; AuditLog keeps ids and statuses, never a text.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { type PlanAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor, InsightService } from '../insight/insight.service.js';
import type { Area, Due } from '../insight/report-input.js';
import { ReportStore } from '../insight/report-store.js';
import {
  type CreateAction,
  DUE_OF,
  dueDay,
  type FillInput,
  type Party,
  PENDING,
  type PlanInput,
  type PlanStatus,
  type SaveAction,
} from './plan-input.js';
import { requestLedgerExport } from '../retention/ledger-signal.js';
import { composeChanges } from './plan-change.js';
import { foundOn, knownMeasures } from './plan-known.js';
import { findingKey, findingReason, measureTitle, plannedFindings } from './plan-match.js';
import { recordDeletion } from './plan-retention.js';
import { byDue, type Checked, composePlanSheet, type PlanRow, progressOf } from './plan-sheet.js';
import { change, countPoints, lastSeen, readPoints, type Turned, turned } from './tech-checks.js';
import { after, dayOf, type Priority, stale, toDay, today } from './tech-input.js';

type Client = { id: string; slug: string; name: string };
interface Candidate {
  from: 'tech' | 'report';
  /** The finding or the highlight it is made from. */
  id: string;
  source: string;
  title: string;
  detail: string;
  reason: string;
  priority: Priority;
  area: Area;
  due: Due;
}

const SOURCE = {
  runde: 'Kartlegging blant tilsette',
  samtale: 'Samtale med leiinga',
  dok: 'Dokument',
  eige: 'Rapporten',
} as const;
const GONE = 'Tiltaket finst ikkje i planen.';

/** What to do as one line, and the whole text when it says more. */
function split(advice: string) {
  const title = measureTitle(advice);
  return { title, detail: advice.trim().replace(/[.;:]$/, '') === title ? '' : advice.trim() };
}

const rowOf = (a: PlanAction): PlanRow => ({
  id: a.id,
  title: a.title,
  detail: a.detail,
  reason: a.reason,
  priority: a.priority as Priority,
  area: a.area,
  party: a.party as Party,
  person: a.person,
  due_on: dayOf(a.due_on),
  status: a.status as PlanStatus,
  outcome: a.outcome,
  done_on: dayOf(a.done_on),
});

@Injectable()
export class PlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly reports: ReportStore,
    private readonly insight: InsightService,
  ) {}

  private client(id: string): Promise<Client> {
    return this.reports.client(id);
  }

  /** What may go into the plan and is not there yet, most urgent first. */
  private async candidates(client: Client): Promise<Candidate[]> {
    const out: Candidate[] = [];
    const { planned } = await plannedFindings(this.prisma, client.id);
    const findings = await this.prisma.techFinding.findMany({
      where: {
        review: { client_id: client.id, status: 'done' },
        action: null,
        NOT: { advice: '' },
      },
      include: { review: { select: { name: true, held_on: true } } },
      orderBy: [{ review: { held_on: 'desc' } }, { position: 'asc' }],
    });
    // Newest review first: what two of them say is offered once, as the latest one says it.
    const said = new Set<string>();
    for (const f of findings) {
      const key = findingKey(f);
      if (said.has(key) || planned(f, f.review.held_on)) continue;
      said.add(key);
      out.push({
        from: 'tech',
        id: f.id,
        source: f.review.name,
        ...split(f.advice),
        reason: findingReason(f),
        priority: f.priority as Priority,
        area: f.area,
        due: DUE_OF[f.priority as Priority],
      });
    }
    const report = await this.prisma.clientReport.findUnique({ where: { client_id: client.id } });
    if (report) {
      const rows = await this.reports.rows(this.prisma, report.id);
      const reader = this.reports.sources.reader(client);
      const measured = await knownMeasures(this.prisma, this.reports.sources, client.id);
      const subjects = await this.reports.sources.subjects(
        client.id,
        rows.map((r) => r.highlight),
      );
      for (const r of rows) {
        // A technical finding comes from its review, with its own priority; an item nobody has approved
        // is not for the client, and so not for the plan either.
        if (r.highlight.kind === 'tech' || !r.action.trim()) continue;
        const source = await reader.resolve(r.highlight);
        const item = this.reports.sheetItem(r, source);
        if (!item.active || item.level === 'ok' || item.status !== 'godkjend') continue;
        // Marked again, or found again in a new round, it is still the same measure.
        const subject = subjects.get(r.highlight_id) ?? null;
        const day = await foundOn(reader, source);
        if (measured.of({ highlight: r.highlight_id, subject, title: item.title, day })) continue;
        out.push({
          from: 'report',
          id: r.highlight_id,
          source: SOURCE[item.origin],
          ...split(item.action),
          reason: item.title,
          priority: item.level === 'kritisk' ? 'hog' : 'middels',
          area: item.area,
          due: item.due ?? (item.level === 'kritisk' ? 'no' : 'tre'),
        });
      }
    }
    const rank = { hog: 0, middels: 1, lag: 2 };
    return out.sort((a, b) => rank[a.priority] - rank[b.priority]);
  }

  /** The points of every done review, oldest first. */
  private async reviews(client: string) {
    const done = await this.prisma.techReview.findMany({
      where: { client_id: client, status: 'done' },
      select: { held_on: true, points: true },
      orderBy: [{ held_on: 'asc' }, { created_at: 'asc' }],
    });
    return { points: done.map((r) => readPoints(r.points)), latest: done.at(-1)?.held_on ?? null };
  }

  /** What the done reviews say of the control points; null when none has an answer. */
  private async checks(client: string): Promise<{ checks: Checked; turned: Turned } | null> {
    const { points: reviews, latest } = await this.reviews(client);
    const now = countPoints(lastSeen(reviews));
    if (now.ok + now.avvik === 0) return null;
    return {
      checks: { now, change: change(reviews), latest: dayOf(latest) },
      turned: turned(reviews),
    };
  }

  private async read(client: Client) {
    const [plan, actions, seen] = await Promise.all([
      this.prisma.clientPlan.findUnique({ where: { client_id: client.id } }),
      this.prisma.planAction.findMany({
        where: { client_id: client.id },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
      this.checks(client.id),
    ]);
    return {
      plan,
      actions,
      checks: seen?.checks ?? null,
      turned: seen?.turned ?? { fixed: [], lost: [] },
    };
  }

  async view(id: string) {
    const client = await this.client(id);
    const [{ plan, actions, checks }, candidates] = await Promise.all([
      this.read(client),
      this.candidates(client),
    ]);
    const now = today();
    const byId = new Map(actions.map((a) => [a.id, a]));
    return {
      client: { id: client.id, name: client.name },
      plan: {
        agreed_on: dayOf(plan?.agreed_on ?? null),
        agreed_with: plan?.agreed_with ?? '',
        next_review_on: dayOf(plan?.next_review_on ?? null),
        version: plan?.updated_at.toISOString() ?? null,
      },
      progress: progressOf(actions.map(rowOf), now),
      checks,
      actions: actions
        .map(rowOf)
        .sort(byDue)
        .map((r) => {
          const a = byId.get(r.id)!;
          return {
            ...r,
            note: a.note,
            overdue: PENDING.includes(r.status) && r.due_on !== null && r.due_on < now,
            origin: a.finding_id ? 'tech' : a.highlight_id ? 'report' : 'own',
            updated_by: a.updated_by,
            version: a.updated_at.toISOString(),
          };
        }),
      candidates: candidates.map(({ due, ...c }) => ({ ...c, due_on: dueDay(due, now) })),
    };
  }

  async sheet(id: string) {
    const client = await this.client(id);
    const [{ plan, actions, checks, turned }, surveys, sprak] = await Promise.all([
      this.read(client),
      this.insight.surveys(client.id),
      this.reports.sources.reader(client).sprak(),
    ]);
    return composePlanSheet({
      client: client.name,
      today: today(),
      agreed_on: dayOf(plan?.agreed_on ?? null),
      agreed_with: plan?.agreed_with ?? '',
      next_review_on: dayOf(plan?.next_review_on ?? null),
      rows: actions.map(rowOf),
      checks,
      changes: composeChanges({
        surveys,
        sprak,
        checks: checks?.change ?? null,
        turned,
      }),
    });
  }

  private audit(
    tx: Pick<Prisma.TransactionClient, 'auditLog'>,
    actor: Actor,
    what: string,
    client: string,
    details?: Prisma.InputJsonObject,
  ) {
    return tx.auditLog.create({
      data: {
        who: actor.audit,
        what,
        target: `client:${client}`,
        ...(details ? { details } : {}),
      },
    });
  }

  /** «Lagre som PDF»: the sheet as it is now, with a line in the journal. */
  async print(id: string, actor: Actor) {
    const sheet = await this.sheet(id);
    await this.audit(this.prisma, actor, 'plan.print', id, { actions: sheet.progress.total });
    return sheet;
  }

  async savePlan(id: string, input: PlanInput, actor: Actor) {
    const client = await this.client(id);
    const data = {
      agreed_on: toDay(input.agreed_on),
      agreed_with: input.agreed_with,
      next_review_on: toDay(input.next_review_on),
      updated_by: actor.name,
    };
    const at = await this.prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT client_id FROM client_plan WHERE client_id = ${client.id}::uuid FOR UPDATE`;
        const now = await tx.clientPlan.findUnique({ where: { client_id: client.id } });
        if ((now?.updated_at.toISOString() ?? null) !== input.version)
          throw stale(now?.updated_by ?? null);
        const at = input.version ? after(input.version) : new Date();
        await tx.clientPlan.upsert({
          where: { client_id: client.id },
          create: { client_id: client.id, ...data, updated_at: at },
          update: { ...data, updated_at: at },
        });
        await this.audit(tx, actor, 'plan.save', client.id);
        return at;
      })
      .catch((e: unknown) => {
        // Two first saves at once: the primary key keeps one.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw stale(null);
        throw e;
      });
    this.events.changed('innsikt');
    return { version: at.toISOString() };
  }

  async add(id: string, input: CreateAction, actor: Actor) {
    const client = await this.client(id);
    const { due_on, ...fields } = input;
    const made = await this.prisma.$transaction(async (tx) => {
      const row = await tx.planAction.create({
        data: {
          ...fields,
          client_id: client.id,
          due_on: toDay(due_on),
          created_by: actor.name,
          updated_by: actor.name,
          updated_at: new Date(),
        },
        select: { id: true },
      });
      await this.audit(tx, actor, 'plan.action.create', client.id, { action: row.id });
      return row;
    });
    this.events.changed('innsikt');
    return made;
  }

  /** «Legg til i planen»: the chosen candidates, as the server has them now. One that is in the plan already
   * (another screen was first) is left out, and so is one that is no candidate any more. */
  async fill(id: string, input: FillInput, actor: Actor) {
    const client = await this.client(id);
    const wanted = { tech: new Set(input.tech), report: new Set(input.report) };
    const chosen = (await this.candidates(client)).filter((c) => wanted[c.from].has(c.id));
    const now = today();
    const at = new Date();
    const added = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.planAction.createMany({
        data: chosen.map(({ from, id: source, due, title, detail, reason, priority, area }) => ({
          client_id: client.id,
          ...(from === 'tech' ? { finding_id: source } : { highlight_id: source }),
          title,
          detail,
          reason,
          priority,
          area,
          due_on: toDay(dueDay(due, now)),
          created_by: actor.name,
          updated_by: actor.name,
          created_at: at,
          updated_at: at,
        })),
        skipDuplicates: true,
      });
      if (count) await this.audit(tx, actor, 'plan.fill', client.id, { actions: count });
      return count;
    });
    if (added) this.events.changed('innsikt');
    return { added, asked: input.tech.length + input.report.length };
  }

  private async row(tx: Prisma.TransactionClient, client: string, action: string) {
    await tx.$queryRaw`SELECT id FROM plan_action WHERE id = ${action}::uuid AND client_id = ${client}::uuid FOR UPDATE`;
    const row = await tx.planAction.findFirst({ where: { id: action, client_id: client } });
    if (!row) throw new NotFoundException(GONE);
    return row;
  }

  async save(id: string, action: string, input: SaveAction, actor: Actor) {
    const client = await this.client(id);
    const { version, due_on, done_on, ...rest } = input;
    const at = await this.prisma.$transaction(async (tx) => {
      const row = await this.row(tx, client.id, action);
      if (row.updated_at.toISOString() !== version) throw stale(row.updated_by);
      const status = (input.status ?? row.status) as PlanStatus;
      const outcome = input.outcome ?? row.outcome;
      if ((status === 'accepted' || status === 'dropped') && !outcome)
        throw new BadRequestException(
          status === 'accepted'
            ? 'Skriv kvifor risikoen er akseptert, og av kven.'
            : 'Skriv kvifor tiltaket er teke ut av planen.',
        );
      const now = today();
      const finished = done_on ?? dayOf(row.done_on) ?? now;
      if (status === 'done' && finished > now)
        throw new BadRequestException('Datoen for gjennomføringa kan ikkje vere fram i tid.');
      const at = after(version);
      const fields = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      await tx.planAction.update({
        where: { id: action },
        data: {
          ...fields,
          ...(due_on === undefined ? {} : { due_on: toDay(due_on) }),
          // Only what is done has a day: a measure that is opened again loses it.
          done_on: status === 'done' ? toDay(finished) : null,
          updated_at: at,
          updated_by: actor.name,
        },
      });
      if (status !== row.status)
        await this.audit(tx, actor, 'plan.action.status', client.id, {
          action,
          from: row.status,
          to: status,
        });
      return at;
    });
    this.events.changed('innsikt');
    return { version: at.toISOString() };
  }

  /** For a mistake or a duplicate. What was agreed and is not to be done is «teke ut av planen» instead, with
   * the reason, so the client sees it. */
  async remove(id: string, action: string, version: string, actor: Actor) {
    const client = await this.client(id);
    await this.prisma.$transaction(async (tx) => {
      const row = await this.row(tx, client.id, action);
      if (row.updated_at.toISOString() !== version) throw stale(row.updated_by);
      await recordDeletion(tx, client.id, actor.audit, { plan_actions: [action] });
      await tx.planAction.delete({ where: { id: action } });
      await this.audit(tx, actor, 'plan.action.delete', client.id, { action, status: row.status });
    });
    await requestLedgerExport();
    this.events.changed('innsikt');
    return { id: action };
  }

  /** Every active client with a plan: how far it is and what is late or due. */
  async overview() {
    const clients = await this.prisma.client.findMany({
      where: {
        kind: 'client',
        archived_at: null,
        OR: [{ plan_actions: { some: {} } }, { plan: { isNot: null } }],
      },
      select: { id: true, name: true, plan: true, plan_actions: true },
      orderBy: { name: 'asc' },
    });
    const now = today();
    return {
      today: now,
      clients: clients.map((c) => {
        const rows = c.plan_actions.map(rowOf);
        return {
          id: c.id,
          name: c.name,
          agreed_on: dayOf(c.plan?.agreed_on ?? null),
          next_review_on: dayOf(c.plan?.next_review_on ?? null),
          progress: progressOf(rows, now),
          pending: rows
            .filter((r) => PENDING.includes(r.status))
            .sort(byDue)
            .map(({ id, title, priority, party, person, due_on, status }) => ({
              id,
              title,
              priority,
              party,
              person,
              due_on,
              status,
            })),
        };
      }),
    };
  }
}
