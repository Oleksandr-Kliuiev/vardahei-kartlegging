// «Opplegg» (2.32) through the real app: one client gets a survey twice a year and nothing else, another has
// everything once; what was done is seen without anybody marking it.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { addMonths } from '../../src/modules/plans/plan-input.js';
import { today } from '../../src/modules/plans/tech-input.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { cleanPlans, doneReview } from './plans-support.js';

interface Activity {
  id: string;
  title: string;
  kind: string;
  last: string | null;
  next: string | null;
  state: string;
  by_hand: boolean;
  last_on: string | null;
  next_on: string | null;
  planned_on: string;
  every_months: number | null;
  template: { key: string } | null;
  version: string;
  client?: { id: string };
}
let t: SeminarApp, a: string, b: string;
beforeAll(async () => {
  t = await seminarApp();
  const clients = await makeClients(t);
  a = clients[0]!.id;
  b = clients[1]!.id;
}, 120_000);
beforeEach(() => cleanPlans(t, [a, b]));
afterAll(async () => {
  await cleanPlans(t, [a, b]);
  await t.close();
});
const url = (client: string, rest = '') => `/api/admin/clients/${client}/activities${rest}`;
const view = async (client: string) =>
  (await t.call('GET', url(client))).json<{ activities: Activity[]; other: object[] }>();
const add = (clients: string[], ...activities: object[]) =>
  t.call('POST', '/api/admin/activities', { clients, activities });
const survey = { kind: 'runde', title: 'Undersøking blant tilsette', every_months: 6 };

it('nothing is required of a client: none, one, or something Varde has no name for', async () => {
  expect(await view(a)).toEqual({ activities: [], other: [] });
  const made = await add([a, b], survey, { kind: 'anna', title: 'Øving på brannøving av IT' });
  expect(made.json()).toEqual({ added: 4, skipped: 0 });
  // A second press, or a client that has it from before, makes no double.
  expect((await add([a, b], survey)).json()).toEqual({ added: 0, skipped: 2 });
  expect((await view(a)).activities.map((x) => [x.kind, x.state])).toEqual([
    ['runde', 'soon'],
    ['anna', 'open'],
  ]);
  expect((await add([a], { ...survey, every_months: 0 })).statusCode).toBe(400);
  expect((await add([a, '00000000-0000-4000-8000-000000000000'], survey)).statusCode).toBe(404);
  expect((await t.call('GET', url(a), undefined, { cookie: '' })).statusCode).toBe(401);
});

it('sees by itself what was done, and shows what was done without being planned', async () => {
  await doneReview(t, a);
  expect((await view(a)).other).toEqual([{ kind: 'teknisk', last: '2026-12-15', going: false }]);
  await add([a], { kind: 'teknisk', title: 'Synfaring', every_months: 12 });
  const seen = await view(a);
  expect(seen.other).toEqual([]);
  expect(seen.activities).toMatchObject([
    { last: '2026-12-15', next: '2027-12-15', by_hand: false },
  ]);
});

it('is changed, marked by hand, paused and taken away, each against the version it was opened with', async () => {
  await add([a], { kind: 'anna', title: 'Kaffimøte', every_months: 3 });
  const [first] = (await view(a)).activities;
  const put = (client: string, version: string, body: object) =>
    t.call('PUT', url(client, `/${first!.id}`), { version, ...body });
  const saved = await put(a, first!.version, { last_on: today() });
  expect(saved.statusCode, saved.body).toBe(200);
  expect((await put(a, first!.version, { title: 'X' })).statusCode).toBe(409);
  const { version } = saved.json<{ version: string }>();
  expect((await put(b, version, { title: 'X' })).statusCode).toBe(404);
  expect((await put(a, version, { last_on: addMonths(today(), 1) })).statusCode).toBe(400);
  expect((await view(a)).activities[0]).toMatchObject({
    by_hand: true,
    next: addMonths(today(), 3),
  });
  const coming = async () =>
    (await t.call('GET', '/api/admin/activities'))
      .json<Activity[]>()
      .filter((x) => x.client?.id === a);
  expect(await coming()).toHaveLength(1);
  const paused = await put(a, version, { paused: true });
  expect(await coming()).toEqual([]);
  const gone = await t.call(
    'DELETE',
    url(a, `/${first!.id}?version=${paused.json<{ version: string }>().version}`),
  );
  expect(gone.statusCode).toBe(200);
  expect((await view(a)).activities).toEqual([]);
});

it('«Gjort i dag» taken back is the plan that was there: the day, and when it was planned', async () => {
  await add([a], { kind: 'anna', title: 'Øving', every_months: 6, next_on: addMonths(today(), 1) });
  const [made] = (await view(a)).activities;
  const id = made!.id;
  // Planned some time ago.
  const planned_on = addMonths(today(), -2);
  await t.prisma.clientActivity.update({
    where: { id },
    data: { planned_on: new Date(`${planned_on}T00:00:00Z`) },
  });
  const put = (version: string, body: object) =>
    t.call('PUT', url(a, `/${id}`), { version, ...body });
  const [was] = (await view(a)).activities;
  const done = await put(was!.version, { last_on: today(), next_on: null });
  const { version } = done.json<{ version: string }>();
  expect((await view(a)).activities[0]).toMatchObject({ next: addMonths(today(), 6) });
  expect((await put(version, { planned_on: addMonths(today(), 1) })).statusCode).toBe(400);
  const back = await put(version, {
    last_on: was!.last_on,
    next_on: was!.next_on,
    planned_on: was!.planned_on,
  });
  expect(back.statusCode, back.body).toBe(200);
  const [now] = (await view(a)).activities;
  expect({ ...now, version: '' }).toEqual({ ...was, version: '' });
});

it('a survey that is chosen belongs to a round only', async () => {
  const template = await t.prisma.surveyTemplate.create({
    data: { key: `tilsette-${t.mark}`, audience: 'client_survey', required_languages: ['nn'] },
  });
  await add([a], { ...survey, template: template.id });
  const [round] = (await view(a)).activities;
  expect(round!.template).toMatchObject({ key: template.key });
  await t.call('PUT', url(a, `/${round!.id}`), { version: round!.version, kind: 'samtale' });
  expect((await view(a)).activities[0]).toMatchObject({ kind: 'samtale', template: null });
  const missing = { ...survey, title: 'Anna', template: '00000000-0000-4000-8000-000000000000' };
  expect((await add([a], missing)).statusCode).toBe(400);
  // A survey that is planned is in use.
  await add([b], { ...survey, template: template.id });
  const refused = await t.call('DELETE', `/api/admin/surveys/${template.id}`);
  expect(refused.statusCode).toBe(409);
  expect(refused.json<{ message: string }>().message).toContain('planlagt for 1 kunde');
  await t.prisma.clientActivity.deleteMany({ where: { client_id: b } });
  await t.prisma.surveyTemplate.delete({ where: { id: template.id } });
});
