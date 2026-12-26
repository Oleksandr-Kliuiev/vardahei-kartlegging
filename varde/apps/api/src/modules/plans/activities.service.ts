// «Opplegg» (2.32): the activities chosen for a client, with what Varde knows of when each was done, and the
// same over all clients for the lists of what comes. Rounds count when the client has a published result of
// its own, conversations when they are finished, reviews when they are done, the report when it was sent and
// the plan when it was agreed. Varde starts and sends nothing by itself: it says when it is time. Admin
// session only; AuditLog keeps ids and counts.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ClientActivity, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import type { Actor } from '../insight/insight.service.js';
import { interviewFacts } from '../interviews/interview-facts.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import { requestLedgerExport } from '../retention/ledger-signal.js';
import {
  activityState,
  type AddActivities,
  type Fact,
  type Kind,
  KINDS,
  type SaveActivity,
} from './activity.js';
import { recordDeletion } from './plan-retention.js';
import { after, dayOf, stale, toDay, today } from './tech-input.js';

type Row = ClientActivity & {
  template: { id: string; key: string; name: string | null } | null;
};
const include = { template: { select: { id: true, key: true, name: true } } } as const;
/** The Norwegian day of a moment. */
const localDay = (d: Date) => today(d);

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly privacy: PrivacyService,
  ) {}

  /** What has happened with these clients, by client. */
  private async facts(clients: readonly string[]): Promise<Map<string, Fact[]>> {
    const out = new Map<string, Fact[]>(clients.map((c) => [c, []]));
    if (!clients.length) return out;
    const where = { client_id: { in: [...clients] } };
    const [rounds, talks, reviews, reports, plans] = await Promise.all([
      this.prisma.roundClient.findMany({
        where: { ...where, round: { type: { not: 'live' } } },
        select: {
          id: true,
          client_id: true,
          status: true,
          round: {
            select: {
              id: true,
              status: true,
              closed_at: true,
              template_version: { select: { template_id: true } },
            },
          },
        },
      }),
      interviewFacts(this.prisma, clients),
      this.prisma.techReview.findMany({
        where,
        select: { client_id: true, held_on: true, status: true },
      }),
      this.prisma.clientReport.findMany({
        where,
        select: {
          client_id: true,
          sent_at: true,
          exports: { where: { sent_at: { not: null } }, select: { sent_at: true } },
          // Of the report being worked on (2.41): one that is ended is no work in progress.
          _count: { select: { items: { where: { closed_in: null, included: true } } } },
        },
      }),
      this.prisma.clientPlan.findMany({
        where: { ...where, agreed_on: { not: null } },
        select: { client_id: true, agreed_on: true },
      }),
    ]);
    const add = (client: string, fact: Fact) => out.get(client)?.push(fact);
    const visible = await this.privacy.releasedRoundClients(
      [...new Set(rounds.map((r) => r.round.id))],
      true,
    );
    for (const r of rounds) {
      const template = r.round.template_version?.template_id ?? null;
      // From the draft until it closes for all, the round is on its way: nobody needs another one.
      if (r.round.status === 'draft' || r.round.status === 'open')
        add(r.client_id, { kind: 'runde', day: null, template });
      else if (visible.has(r.id) && r.round.closed_at)
        add(r.client_id, { kind: 'runde', day: localDay(r.round.closed_at), template });
    }
    for (const t of talks)
      if (t.status === 'done') {
        if (t.day) add(t.client, { kind: 'samtale', day: t.day });
      } else if (t.status === 'in_progress') add(t.client, { kind: 'samtale', day: null });
    for (const r of reviews)
      add(r.client_id, { kind: 'teknisk', day: r.status === 'done' ? dayOf(r.held_on) : null });
    for (const r of reports) {
      const sent = [r.sent_at, ...r.exports.map((e) => e.sent_at)].filter((d) => d !== null);
      for (const d of sent) add(r.client_id, { kind: 'rapport', day: localDay(d) });
      if (!r.sent_at && r._count.items > 0) add(r.client_id, { kind: 'rapport', day: null });
    }
    for (const p of plans) add(p.client_id, { kind: 'plan', day: dayOf(p.agreed_on) });
    return out;
  }

  private shape(a: Row, facts: readonly Fact[], now: string) {
    const planned = {
      kind: a.kind as Kind,
      template: a.template_id,
      every_months: a.every_months,
      next_on: dayOf(a.next_on),
      last_on: dayOf(a.last_on),
      planned_on: dayOf(a.planned_on)!,
      paused: a.paused,
    };
    return {
      id: a.id,
      title: a.title,
      ...planned,
      template: a.template,
      ...activityState(planned, facts, now),
    };
  }

  private async client(id: string) {
    const c = await this.prisma.client.findFirst({
      where: { id, kind: 'client' },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Kunden finst ikkje.');
  }

  /** The client's activities, what is due first; and what was done without being planned, so the page never
   * says less than has happened. */
  async view(client: string) {
    await this.client(client);
    const [rows, facts] = await Promise.all([
      this.prisma.clientActivity.findMany({
        where: { client_id: client },
        include,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      }),
      this.facts([client]),
    ]);
    const mine = facts.get(client) ?? [];
    const now = today();
    const activities = rows
      .map((a) => ({
        ...this.shape(a, mine, now),
        note: a.note,
        version: a.updated_at.toISOString(),
      }))
      .sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999'));
    const planned = new Set(rows.map((r) => r.kind));
    const other = KINDS.filter((k) => !planned.has(k)).flatMap((kind) => {
      const { last, state } = activityState(
        {
          kind,
          template: null,
          every_months: null,
          next_on: null,
          last_on: null,
          planned_on: now,
          paused: false,
        },
        mine,
        now,
      );
      return last || state === 'going' ? [{ kind, last, going: state === 'going' }] : [];
    });
    return { activities, other };
  }

  /** Everything that is late or comes, for every active client. */
  async coming() {
    const rows = await this.prisma.clientActivity.findMany({
      where: { paused: false, client: { kind: 'client', archived_at: null } },
      include: { ...include, client: { select: { id: true, name: true } } },
    });
    const facts = await this.facts([...new Set(rows.map((r) => r.client_id))]);
    const now = today();
    return rows
      .map((a) => ({
        ...this.shape(a, facts.get(a.client_id) ?? [], now),
        // What «Gjort i dag» on the common list names (2.35).
        version: a.updated_at.toISOString(),
        client: a.client,
      }))
      .filter((a) => a.next !== null && a.state !== 'going')
      .sort((a, b) => a.next!.localeCompare(b.next!) || a.client.name.localeCompare(b.client.name));
  }

  private async template(id: string | null | undefined) {
    if (
      id &&
      !(await this.prisma.surveyTemplate.findUnique({ where: { id }, select: { id: true } }))
    )
      throw new BadRequestException('Skjemaet finst ikkje lenger.');
  }

  /** For one client or many. A client that has the same activity already keeps the one it has. */
  async add(input: AddActivities, actor: Actor) {
    const wanted = [...new Set(input.clients)];
    for (const a of input.activities) await this.template(a.template);
    const clients = await this.prisma.client.findMany({
      where: { id: { in: wanted }, kind: 'client' },
      select: { id: true },
    });
    if (clients.length !== wanted.length)
      throw new NotFoundException('Ein av kundane finst ikkje.');
    const key = (a: { kind: string; title: string }) => `${a.kind}|${a.title.toLowerCase()}`;
    const out = await this.prisma.$transaction(async (tx) => {
      // One at a time per client: two screens adding the same make it once.
      await tx.$queryRaw`SELECT id FROM client WHERE id = ANY(${wanted}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
      const has = await tx.clientActivity.findMany({
        where: { client_id: { in: wanted } },
        select: { client_id: true, kind: true, title: true },
      });
      const known = new Set(has.map((a) => `${a.client_id}|${key(a)}`));
      const at = new Date();
      const data = wanted.flatMap((client) =>
        input.activities
          .filter((a) => !known.has(`${client}|${key(a)}`))
          .map(({ template, next_on, ...a }, i) => ({
            ...a,
            client_id: client,
            template_id: a.kind === 'runde' ? template : null,
            next_on: toDay(next_on),
            planned_on: toDay(today())!,
            created_by: actor.name,
            updated_by: actor.name,
            // In the order they were written.
            created_at: new Date(at.getTime() + i),
            updated_at: at,
          })),
      );
      await tx.clientActivity.createMany({ data });
      if (data.length)
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'activity.add',
            ...(wanted.length === 1 ? { target: `client:${wanted[0]}` } : {}),
            details: { clients: wanted.length, activities: data.length },
          },
        });
      return { added: data.length, skipped: wanted.length * input.activities.length - data.length };
    });
    if (out.added) this.events.changed('innsikt');
    return out;
  }

  private async row(tx: Prisma.TransactionClient, client: string, id: string, version: string) {
    await tx.$queryRaw`SELECT id FROM client_activity WHERE id = ${id}::uuid AND client_id = ${client}::uuid FOR UPDATE`;
    const row = await tx.clientActivity.findFirst({ where: { id, client_id: client } });
    if (!row) throw new NotFoundException('Aktiviteten finst ikkje hos denne kunden.');
    if (row.updated_at.toISOString() !== version) throw stale(row.updated_by);
    return row;
  }

  async save(client: string, id: string, input: SaveActivity, actor: Actor) {
    const { version, template, next_on, last_on, planned_on, ...rest } = input;
    await this.template(template);
    if (last_on && last_on > today())
      throw new BadRequestException('Dagen det vart gjort, kan ikkje vere fram i tid.');
    if (planned_on && planned_on > today())
      throw new BadRequestException('Dagen det vart planlagt, kan ikkje vere fram i tid.');
    const at = await this.prisma.$transaction(async (tx) => {
      const row = await this.row(tx, client, id, version);
      const kind = input.kind ?? row.kind;
      const at = after(version);
      const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      await tx.clientActivity.update({
        where: { id },
        data: {
          ...data,
          // Only a round is of a survey.
          ...(kind !== 'runde'
            ? { template_id: null }
            : template === undefined
              ? {}
              : { template_id: template }),
          // A day that is chosen anew is a new plan: what happened before does not count for it.
          ...(next_on === undefined || next_on === dayOf(row.next_on)
            ? {}
            : { next_on: toDay(next_on), ...(next_on ? { planned_on: toDay(today())! } : {}) }),
          ...(planned_on ? { planned_on: toDay(planned_on)! } : {}),
          ...(last_on === undefined ? {} : { last_on: toDay(last_on) }),
          updated_at: at,
          updated_by: actor.name,
        },
      });
      return at;
    });
    this.events.changed('innsikt');
    return { version: at.toISOString() };
  }

  async remove(client: string, id: string, version: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      await this.row(tx, client, id, version);
      await recordDeletion(tx, client, actor.audit, { activities: [id] });
      await tx.clientActivity.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'activity.delete',
          target: `client:${client}`,
          details: { activity: id },
        },
      });
    });
    await requestLedgerExport();
    this.events.changed('innsikt');
    return { id };
  }
}
