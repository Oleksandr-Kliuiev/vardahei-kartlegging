// Shared by the tests of «Teknisk» and «Tiltaksplan»: the shapes of the answers and the cleanup.
import type { SeminarApp } from '../support/seminars.js';

export interface TechRow {
  id: string;
  kind: string;
  priority: string;
  area: string;
  title: string;
  place: string;
  detail: string;
  advice: string;
  version: string;
  highlight: string | null;
  in_plan: boolean;
}
export interface TechView {
  id: string;
  name: string;
  held_on: string | null;
  status: string;
  version: string;
  document: { id: string; name: string } | null;
  findings: Record<string, number>;
  checks: { ok: number; avvik: number; ukjent: number; total: number };
  summary: string;
  unchecked: string;
  points: { id: string; group: string; text: string; state: string | null }[];
  list: string;
  rows: TechRow[];
}
export interface PlanActionView {
  id: string;
  title: string;
  detail: string;
  reason: string;
  priority: string;
  status: string;
  due_on: string | null;
  done_on: string | null;
  outcome: string;
  note: string;
  overdue: boolean;
  origin: string;
  version: string;
}
export interface PlanView {
  plan: {
    agreed_on: string | null;
    agreed_with: string;
    next_review_on: string | null;
    version: string | null;
  };
  progress: Record<string, number> & {
    all: Record<string, number>;
    left: Record<string, number>;
  };
  checks: { now: object; change: object; latest: string } | null;
  actions: PlanActionView[];
  candidates: { from: string; id: string; title: string; reason: string; due_on: string }[];
}

export const tech = (client: string, rest = '') => `/api/admin/clients/${client}/tech${rest}`;
export const plan = (client: string, rest = '') => `/api/admin/clients/${client}/plan${rest}`;

export async function cleanPlans(t: SeminarApp, clients: string[]) {
  const where = { client_id: { in: clients } };
  await t.prisma.planAction.deleteMany({ where });
  await t.prisma.clientPlan.deleteMany({ where });
  await t.prisma.techReview.deleteMany({ where });
  await t.prisma.clientActivity.deleteMany({ where });
  await t.prisma.clientReport.deleteMany({ where });
  await t.prisma.clientHighlight.deleteMany({ where });
  await t.prisma.clientDocument.deleteMany({ where });
}

/** A done review with two findings and one step, made through the API. */
export async function doneReview(t: SeminarApp, client: string, name = 'Synfaring') {
  const made = await t.call('POST', tech(client), { name, held_on: '2026-12-15' });
  const { id } = made.json<{ id: string }>();
  for (const body of [
    {
      priority: 'hog',
      area: 'nett',
      title: 'Eitt flatt nett',
      place: 'Kontoret',
      detail: 'PC-ar og låsar ligg i same nett.',
      advice: 'Del nettet i VLAN. Tillat berre naudsynt trafikk.',
    },
    { priority: 'lag', area: 'anna', title: 'Garantien er ute' },
    {
      kind: 'steg',
      priority: 'middels',
      area: 'backup',
      title: 'Test gjenoppretting',
      advice: 'Test gjenoppretting',
    },
  ])
    await t.call('POST', tech(client, `/${id}/findings`), body);
  const view = async () => (await t.call('GET', tech(client, `/${id}`))).json<TechView>();
  const done = await t.call('POST', tech(client, `/${id}/done`), {
    version: (await view()).version,
  });
  if (done.statusCode !== 200) throw new Error(done.body);
  return { id, view };
}
