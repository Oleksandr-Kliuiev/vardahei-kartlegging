// Data class `innsikt` (2.30–2.31, ADR-017): the technical reviews and the action plan of a client live as
// long as the client's answers and go with them on the client's request (`retention.forget`, scope client) or
// are handed over with them. A deletion is a DeletionRequest (scope client) whose `scope_ref` lists the ids:
// `deletion_request` is in the ledger export, so a restore deletes them again. The pattern of
// insight/report-retention.ts. Vardahei's own note on a measure is not handed over, as «Til oss» is not.
import type { Prisma } from '@prisma/client';
import { csv } from '../exports/csv.js';
import { areaName } from '../insight/report-input.js';
import type { DeletionPreview } from '../retention/deletion-preview.js';
import { PARTIES, PLAN_STATUS } from './plan-input.js';
import { readPoints } from './tech-checks.js';
import { dayOf, PRIORITY_WORD } from './tech-input.js';

type Db = Prisma.TransactionClient;
interface Locked {
  id: string;
  rev: string;
}

export async function forgetPlan(
  tx: Db,
  client: string,
  who: string,
  reason: string,
  preview: DeletionPreview | null,
) {
  // Without a client, Prisma would read `client_id: undefined` as no filter at all.
  if (!client) throw new Error('forgetPlan needs a client');
  // Locked as they are read: a save made meanwhile waits, so the ledger lists exactly what goes.
  const reviews = await tx.$queryRaw<Locked[]>`
    SELECT id, xmin::text AS rev FROM tech_review WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  const findings = await tx.$queryRaw<Locked[]>`
    SELECT f.id, f.xmin::text AS rev FROM tech_finding f JOIN tech_review r ON r.id = f.review_id
    WHERE r.client_id = ${client}::uuid ORDER BY f.id FOR UPDATE OF f`;
  const actions = await tx.$queryRaw<Locked[]>`
    SELECT id, xmin::text AS rev FROM plan_action WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  const plans = await tx.$queryRaw<Locked[]>`
    SELECT client_id AS id, xmin::text AS rev FROM client_plan WHERE client_id = ${client}::uuid FOR UPDATE`;
  const activities = await tx.$queryRaw<Locked[]>`
    SELECT id, xmin::text AS rev FROM client_activity WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  for (const rows of [reviews, findings, actions, plans, activities]) preview?.include(rows);
  const counts = {
    tech_reviews: reviews.length,
    tech_findings: findings.length,
    plan_actions: actions.length,
    plans: plans.length,
    activities: activities.length,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (preview || !total) return { counts, total };
  const request = await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason,
      scope: 'client',
      scope_ref: {
        scope: 'client',
        client,
        tech_reviews: reviews.map((r) => r.id),
        plan_actions: actions.map((a) => a.id),
        plan: plans.length > 0,
        activities: activities.map((a) => a.id),
      },
    },
  });
  await tx.clientActivity.deleteMany({ where: { client_id: client } });
  await tx.planAction.deleteMany({ where: { client_id: client } });
  await tx.clientPlan.deleteMany({ where: { client_id: client } });
  await tx.techReview.deleteMany({ where: { client_id: client } });
  await tx.auditLog.create({
    data: {
      who,
      what: 'retention.forget',
      target: request.id,
      details: { scope: 'client', reason, ...counts },
    },
  });
  return { counts, total };
}

/** After a restore: what was deleted on request is deleted again. A plan has no id of its own, so one that
 * was made after the deletion is told apart by its day. */
export async function applyPlanLedger(tx: Db): Promise<number> {
  const requests = await tx.deletionRequest.findMany({ where: { scope: 'client' } });
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  let n = 0;
  for (const r of requests) {
    const ref = (r.scope_ref ?? {}) as Record<string, unknown>;
    if (typeof ref['client'] !== 'string') continue;
    const where = { client_id: ref['client'] };
    const reviews = strings(ref['tech_reviews']);
    const actions = strings(ref['plan_actions']);
    if (actions.length)
      n += (await tx.planAction.deleteMany({ where: { ...where, id: { in: actions } } })).count;
    if (reviews.length) {
      // As when it was deleted: what was marked in it goes from the report too.
      const found = await tx.techFinding.findMany({
        where: { review_id: { in: reviews } },
        select: { id: true },
      });
      const source = { in: found.map((f) => f.id) };
      await tx.clientHighlight.deleteMany({ where: { ...where, kind: 'tech', source } });
      n += (await tx.techReview.deleteMany({ where: { ...where, id: { in: reviews } } })).count;
    }
    const activities = strings(ref['activities']);
    if (activities.length)
      n += (await tx.clientActivity.deleteMany({ where: { ...where, id: { in: activities } } }))
        .count;
    if (ref['plan'] === true)
      n += (
        await tx.clientPlan.deleteMany({
          where: { ...where, updated_at: { lte: r.at } },
        })
      ).count;
  }
  return n;
}

/** One review, measure or activity deleted by hand: in the ledger too, so a copy of the database from before does
 * not bring it back — also when the client itself has been erased since, for that list has only what was
 * there then. As one document deleted from the bank is. */
export async function recordDeletion(
  tx: Pick<Db, 'deletionRequest'>,
  client: string,
  who: string,
  ids: { tech_reviews: string[] } | { plan_actions: string[] } | { activities: string[] },
) {
  await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason:
        'tech_reviews' in ids
          ? 'Teknisk gjennomgang sletta'
          : 'activities' in ids
            ? 'Aktivitet sletta frå opplegget'
            : 'Tiltak sletta frå planen',
      scope: 'client',
      scope_ref: { scope: 'client', client, ...ids },
    },
  });
}

const CHECK_WORD = { ok: 'I orden', avvik: 'Avvik', ikkje_aktuelt: 'Ikkje aktuelt' } as const;

/** `teknisk.csv` of a handover: the findings and the control points of the done reviews. A draft is
 * Vardahei's work in progress and stays, as a draft of a comment does. */
export async function techCsv(db: Pick<Db, 'techReview'>, client: string) {
  const reviews = await db.techReview.findMany({
    where: { client_id: client, status: 'done' },
    include: { tech_findings: { orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
    orderBy: [{ held_on: 'asc' }, { created_at: 'asc' }],
  });
  return csv(
    [
      'Gjennomgang',
      'Dato',
      'Type',
      'Prioritet',
      'Område',
      'Tittel',
      'Kvar',
      'Skildring',
      'Tilråding',
    ],
    reviews.flatMap((r) => {
      const head = [r.name, dayOf(r.held_on) ?? ''];
      return [
        ...r.tech_findings.map((f) => [
          ...head,
          f.kind === 'steg' ? 'Tilrådd steg' : 'Funn',
          PRIORITY_WORD[f.priority as keyof typeof PRIORITY_WORD],
          areaName(f.area),
          f.title,
          f.place,
          f.detail,
          f.advice,
        ]),
        ...readPoints(r.points).map((p) => [
          ...head,
          'Kontrollpunkt',
          '',
          p.group,
          p.text,
          '',
          p.state ? CHECK_WORD[p.state] : 'Ikkje kontrollert',
          '',
        ]),
      ];
    }),
  );
}

/** `tiltaksplan.csv` of a handover: the plan as the client may read it. */
export async function planCsv(db: Pick<Db, 'planAction'>, client: string) {
  const rows = await db.planAction.findMany({
    where: { client_id: client },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  return csv(
    [
      'Tiltak',
      'Skildring',
      'Bakgrunn',
      'Prioritet',
      'Område',
      'Ansvarleg',
      'Person',
      'Frist',
      'Status',
      'Resultat',
      'Gjennomført',
    ],
    rows.map((a) => [
      a.title,
      a.detail,
      a.reason,
      PRIORITY_WORD[a.priority as keyof typeof PRIORITY_WORD],
      areaName(a.area),
      PARTIES[a.party as keyof typeof PARTIES],
      a.person,
      dayOf(a.due_on) ?? '',
      PLAN_STATUS[a.status as keyof typeof PLAN_STATUS],
      a.outcome,
      dayOf(a.done_on) ?? '',
    ]),
  );
}

/** `opplegg.csv` of a handover: what was planned for the client, without Vardahei's own note. */
export async function activitiesCsv(db: Pick<Db, 'clientActivity'>, client: string) {
  const rows = await db.clientActivity.findMany({
    where: { client_id: client },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  return csv(
    ['Aktivitet', 'Kvar (månader)', 'Avtalt dag', 'Merkt som gjort', 'Pause'],
    rows.map((a) => [
      a.title,
      a.every_months ?? '',
      dayOf(a.next_on) ?? '',
      dayOf(a.last_on) ?? '',
      a.paused ? 'Ja' : '',
    ]),
  );
}
