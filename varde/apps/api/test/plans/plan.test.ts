// «Tiltaksplan» (2.31) through the real app: what may go into the plan, the rules between the fields, the
// sheet for the client, the overview, and the data class in forget, ledger and handover.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ReportView } from '../insight/report-support.js';
import { activitiesCsv, planCsv, techCsv } from '../../src/modules/plans/plan-retention.js';
import { addMonths } from '../../src/modules/plans/plan-input.js';
import { today } from '../../src/modules/plans/tech-input.js';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { previewId } from '../support/forget.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import {
  cleanPlans,
  doneReview,
  plan,
  type PlanView,
  tech,
  type TechView,
} from './plans-support.js';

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
const view = async (client = a) => (await t.call('GET', plan(client))).json<PlanView>();
const own = {
  title: 'Lag ein beredskapsplan',
  priority: 'middels',
  area: 'backup',
  party: 'kunde',
  person: 'Kari Nordmann',
  due_on: '2026-01-15',
  note: 'Internt: ring først.',
};

describe('what goes into the plan', () => {
  it('offers findings and steps with an advice, from a done review, once', async () => {
    const { id } = await doneReview(t, a);
    const before = await view();
    // «Garantien er ute» has no advice: there is nothing to do yet.
    expect(before.candidates.map((c) => [c.from, c.title, c.reason, c.due_on])).toEqual([
      ['tech', 'Del nettet i VLAN', 'Eitt flatt nett (Kontoret)', addMonths(today(), 1)],
      ['tech', 'Test gjenoppretting', '', addMonths(today(), 3)],
    ]);
    const ids = before.candidates.map((c) => c.id);
    expect((await t.call('POST', plan(b, '/fill'), { tech: ids })).json()).toMatchObject({
      added: 0,
    });
    // Two screens at once: each source gives one measure.
    const both = await Promise.all(
      [1, 2].map(() => t.call('POST', plan(a, '/fill'), { tech: ids })),
    );
    expect(both.map((r) => r.json<{ added: number }>().added).reduce((x, y) => x + y)).toBe(2);
    const after = await view();
    expect(after.candidates).toEqual([]);
    expect(after.actions.map((x) => [x.title, x.detail, x.origin, x.status])).toEqual([
      ['Del nettet i VLAN', 'Del nettet i VLAN. Tillat berre naudsynt trafikk.', 'tech', 'open'],
      ['Test gjenoppretting', '', 'tech', 'open'],
    ]);
    // An agreement outlives the review it came from.
    const version = (await t.call('GET', tech(a, `/${id}`))).json<{ version: string }>().version;
    expect((await t.call('DELETE', tech(a, `/${id}?version=${version}`))).statusCode).toBe(200);
    expect((await view()).actions.map((x) => x.origin)).toEqual(['own', 'own']);
  });

  it('a finding met again in a later review is one measure, until it comes back after it was done', async () => {
    const next = async (held_on: string) => {
      const { id } = (await t.call('POST', tech(a), { name: held_on, held_on })).json<{
        id: string;
      }>();
      await t.call('POST', tech(a, `/${id}/findings`), {
        priority: 'hog',
        area: 'nett',
        title: 'Eitt flatt nett',
        place: 'Kontoret',
        advice: 'Del nettet i VLAN. Tillat berre naudsynt trafikk.',
      });
      const read = async () => (await t.call('GET', tech(a, `/${id}`))).json<TechView>();
      await t.call('POST', tech(a, `/${id}/done`), { version: (await read()).version });
      return read;
    };
    await doneReview(t, a);
    const second = await next('2026-12-20');
    const vlan = async () =>
      (await view()).candidates.filter((c) => c.title === 'Del nettet i VLAN');
    // Two reviews say it: it is offered once, as the latest one says it.
    const offered = await vlan();
    expect(offered).toHaveLength(1);
    expect(offered[0]!.id).toBe((await second()).rows[0]!.id);
    await t.call('POST', plan(a, '/fill'), { tech: [offered[0]!.id] });
    expect(await vlan()).toEqual([]);
    expect((await (await next('2026-12-22'))()).rows[0]).toMatchObject({ in_plan: true });
    // Done, and found once more on a later day: it has come back.
    const action = (await view()).actions[0]!;
    const url = plan(a, `/actions/${action.id}`);
    const done = { version: action.version, status: 'done', done_on: '2026-12-21' };
    expect((await t.call('PUT', url, done)).statusCode).toBe(200);
    expect(await vlan()).toHaveLength(1);
  });

  it('the same finding about two places is two measures', async () => {
    const { id } = (
      await t.call('POST', tech(a), { name: 'To PC-ar', held_on: '2026-12-15' })
    ).json<{ id: string }>();
    for (const place of ['PC-A', 'PC-B'])
      await t.call('POST', tech(a, `/${id}/findings`), {
        priority: 'hog',
        area: 'einingar',
        title: 'Windows 10 utan støtte',
        place,
        advice: 'Byt PC-en',
      });
    const read = async () => (await t.call('GET', tech(a, `/${id}`))).json<TechView>();
    await t.call('POST', tech(a, `/${id}/done`), { version: (await read()).version });
    const { candidates } = await view();
    expect(candidates.map((c) => c.reason)).toEqual([
      'Windows 10 utan støtte (PC-A)',
      'Windows 10 utan støtte (PC-B)',
    ]);
    await t.call('POST', plan(a, '/fill'), { tech: [candidates[0]!.id] });
    expect((await read()).rows.map((r) => r.in_plan)).toEqual([true, false]);
  });

  it('takes an item of the client report only when somebody has read it for the client', async () => {
    await t.prisma.clientDocument.create({
      data: {
        client_id: a,
        name: 'Syntetisk',
        format: 'pdf',
        bytes: Buffer.from('x'),
        size: 1,
        digest: 'd1',
        text: 'Ingen backup av filene.',
        created_by: 'test',
      },
    });
    const doc = await t.prisma.clientDocument.findFirstOrThrow({ where: { client_id: a } });
    await t.call('POST', `/api/admin/clients/${a}/documents/${doc.id}/highlights`, {
      start: 0,
      end: 23,
      level: 'kritisk',
      area: 'backup',
    });
    const report = async () =>
      (await t.call('GET', `/api/admin/clients/${a}/report`)).json<ReportView>();
    const item = (await report()).items[0]!;
    const base = `/api/admin/clients/${a}/report/items/${item.id}`;
    const put = (field: string, value: string) => t.call('PUT', base, { field, value, expect: '' });
    expect((await put('action', 'Set opp backup av filene.')).statusCode).toBe(200);
    expect((await put('comment', 'Filene er ikkje sikra.')).statusCode).toBe(200);
    expect((await view()).candidates).toEqual([]);
    const read = await t.call('PUT', `/api/admin/clients/${a}/report`, {
      field: 'read',
      value: true,
      expect: false,
      seen: (await report()).report.mark,
    });
    expect(read.statusCode, read.body).toBe(200);
    expect((await view()).candidates).toMatchObject([
      { from: 'report', id: item.highlight, title: 'Set opp backup av filene' },
    ]);
    await t.call('POST', plan(a, '/fill'), { report: [item.highlight] });
    expect((await view()).actions).toMatchObject([{ priority: 'hog', origin: 'report' }]);
    // Marked again after it was taken off the report: a new id, and still the same measure.
    await t.prisma.planAction.updateMany({
      where: { client_id: a },
      data: { highlight_id: null },
    });
    expect((await view()).candidates).toEqual([]);
  });
});

it('an area nobody thought of goes all the way to the sheet', async () => {
  const added = await t.call('POST', plan(a, '/actions'), { ...own, area: 'Skip og hamn' });
  expect(added.statusCode, added.body).toBe(201);
  // Written by hand, a known one is still the known one.
  await t.call('POST', plan(a, '/actions'), { ...own, area: 'nettverk' });
  const sheet = (await t.call('GET', plan(a, '/sheet'))).body;
  expect(sheet).toContain('"area":"Skip og hamn"');
  expect(sheet).toContain('"area":"Nettverk"');
  expect((await t.call('POST', plan(a, '/actions'), { ...own, area: ' ' })).statusCode).toBe(400);
});

describe('a measure', () => {
  const add = async () => {
    const r = await t.call('POST', plan(a, '/actions'), own);
    expect(r.statusCode, r.body).toBe(201);
    return (await view()).actions[0]!;
  };
  const put = (id: string, body: object) => t.call('PUT', plan(a, `/actions/${id}`), body);

  it('is late after its day, gets a day when it is done and loses it when it is opened again', async () => {
    const first = await add();
    expect(first).toMatchObject({ overdue: true, origin: 'own', note: own.note });
    const done = await put(first.id, { version: first.version, status: 'done' });
    expect(done.statusCode, done.body).toBe(200);
    const now = (await view()).actions[0]!;
    expect(now).toMatchObject({ status: 'done', done_on: today(), overdue: false });
    expect((await put(first.id, { version: first.version, status: 'open' })).statusCode).toBe(409);
    expect(
      (await put(first.id, { version: now.version, done_on: addMonths(today(), 1) })).statusCode,
    ).toBe(400);
    expect((await put(first.id, { version: now.version, status: 'doing' })).statusCode).toBe(200);
    expect((await view()).actions[0]).toMatchObject({ status: 'doing', done_on: null });
  });

  it('an accepted risk and a measure taken out say why, and the client gets to read it', async () => {
    const first = await add();
    for (const status of ['accepted', 'dropped'])
      expect((await put(first.id, { version: first.version, status })).statusCode).toBe(400);
    const outcome = 'Dagleg leiar vil vente til 2028.';
    expect(
      (await put(first.id, { version: first.version, status: 'accepted', outcome })).statusCode,
    ).toBe(200);
    const sheet = await t.call('GET', plan(a, '/sheet'));
    expect(sheet.body).toContain(outcome);
    expect(sheet.json()).toMatchObject({ progress: { accepted: 1, done: 0, total: 1 } });
    // Vardahei's own note never reaches the client, on the sheet or on paper.
    expect(sheet.body).not.toContain('Internt');
    const print = await t.call('POST', plan(a, '/print'));
    expect(print.json()).toEqual(sheet.json());
    expect(
      await t.prisma.auditLog.count({ where: { what: 'plan.print', target: `client:${a}` } }),
    ).toBeGreaterThan(0);
  });

  it('is refused with a wrong day or party, and is unknown to another client', async () => {
    for (const bad of [
      { ...own, due_on: '2026-13-01' },
      { ...own, party: 'andre' },
      { ...own, title: ' ' },
      { ...own, title: 'a\nb' },
    ])
      expect((await t.call('POST', plan(a, '/actions'), bad)).statusCode).toBe(400);
    const first = await add();
    const url = `/actions/${first.id}`;
    expect(
      (await t.call('PUT', plan(b, url), { version: first.version, status: 'done' })).statusCode,
    ).toBe(404);
    expect((await t.call('DELETE', plan(b, `${url}?version=${first.version}`))).statusCode).toBe(
      404,
    );
    expect((await t.call('DELETE', plan(a, `${url}?version=${first.version}`))).statusCode).toBe(
      200,
    );
  });
});

describe('the agreement and the overview', () => {
  it('the first save needs no version, the next one does', async () => {
    const body = { agreed_on: '2026-12-20', agreed_with: 'styret', next_review_on: '2027-03-01' };
    const first = await t.call('PUT', plan(a), { ...body, version: null });
    expect(first.statusCode, first.body).toBe(200);
    expect((await t.call('PUT', plan(a), { ...body, version: null })).statusCode).toBe(409);
    expect((await view()).plan).toMatchObject(body);
  });

  it('shows every active client with a plan, and what waits by day', async () => {
    await t.call('POST', plan(a, '/actions'), { ...own, title: 'Seinare', due_on: '2099-01-01' });
    await t.call('POST', plan(a, '/actions'), own);
    const list = async () =>
      (await t.call('GET', '/api/admin/plans'))
        .json<{ clients: { id: string; pending: { title: string }[]; progress: object }[] }>()
        .clients.filter((c) => [a, b].includes(c.id));
    expect(await list()).toMatchObject([
      {
        id: a,
        progress: { total: 2, overdue: 1 },
        pending: [{ title: own.title }, { title: 'Seinare' }],
      },
    ]);
    // Vardahei's own note is for the client's page, not for the list.
    expect(JSON.stringify(await list())).not.toContain('Internt');
    await t.prisma.client.update({ where: { id: a }, data: { archived_at: new Date() } });
    expect(await list()).toEqual([]);
    await t.prisma.client.update({ where: { id: a }, data: { archived_at: null } });
  });
});

describe('data class innsikt: reviews and plans', () => {
  it('compares only what was looked at more than once, whatever lists the reviews had', async () => {
    const held = async (held_on: string, answers: Record<string, string>) => {
      const { id } = (await t.call('POST', tech(a), { name: held_on, held_on })).json<{
        id: string;
      }>();
      await t.call('PUT', tech(a, `/${id}/list`), {
        content: Object.keys(answers).join('\n'),
        expect: '',
      });
      const { points } = (await t.call('GET', tech(a, `/${id}`))).json<TechView>();
      const saved = await t.call('PUT', tech(a, `/${id}`), {
        points: Object.fromEntries(points.map((p) => [p.id, answers[p.text] || null])),
      });
      await t.call('POST', tech(a, `/${id}/done`), saved.json<object>());
    };
    await held('2026-01-10', { 'Alle har MFA': 'avvik', 'PC-ane er oppdaterte': 'ok' });
    await held('2026-06-10', { 'Backup er testa': 'avvik', 'Kassa har eige nett': '' });
    await held('2026-12-10', { 'Alle har MFA.': 'ok', 'Skrivaren har passord': '' });
    expect((await view()).checks).toEqual({
      // MFA and the PCs in order, the backup not; the printer not looked at; the till is on no list now.
      now: { ok: 2, avvik: 1, ukjent: 1, total: 4 },
      change: { count: 1, before: 0, now: 1 },
      latest: '2026-12-10',
    });
    // The client reads the same on the sheet, with the point by name; a survey asked once is not mentioned.
    const { changes } = (await t.call('GET', plan(a, '/sheet'))).json<{
      changes: { title: string; rows: { key: string; now: string; word: string }[]; fixed: object };
    }>();
    expect(changes.title).toBe('Dette er blitt betre');
    expect(changes.rows).toMatchObject([{ key: 'kontroll', now: '1 av 1 i orden', word: 'Betre' }]);
    expect(changes.fixed).toEqual({ points: ['Alle har MFA.'], more: 0 });
  });

  it('hands over what the client may read, and forgets all of it, also after a restore', async () => {
    await doneReview(t, a);
    await t.call('POST', tech(a), { name: 'Eit utkast ingen har lese' });
    await t.call('POST', '/api/admin/activities', {
      clients: [a],
      activities: [{ kind: 'anna', title: 'Øving', note: 'Internt: ring først.' }],
    });
    await t.call('POST', plan(a, '/actions'), own);
    await t.call('PUT', plan(a), {
      version: null,
      agreed_on: null,
      agreed_with: '',
      next_review_on: null,
    });
    const csv =
      (await techCsv(t.prisma, a)) +
      (await planCsv(t.prisma, a)) +
      (await activitiesCsv(t.prisma, a));
    expect(csv).toContain('Eitt flatt nett');
    expect(csv).toContain('Øving');
    expect(csv).toContain(own.title);
    expect(csv).not.toContain('Internt');
    expect(csv).not.toContain('Eit utkast');

    // One deleted by hand before the client was: the copy of the database has it still.
    await t.call('POST', plan(a, '/actions'), { ...own, title: 'Sletta for hand' });
    const early = await t.prisma.planAction.findFirstOrThrow({
      where: { client_id: a, title: 'Sletta for hand' },
    });
    const version = early.updated_at.toISOString();
    expect(
      (await t.call('DELETE', plan(a, `/actions/${early.id}?version=${version}`))).statusCode,
    ).toBe(200);
    const kept = await t.prisma.planAction.findFirstOrThrow({ where: { client_id: a } });
    const agreement = await t.prisma.clientPlan.findUniqueOrThrow({ where: { client_id: a } });
    const input = { scope: { scope: 'client', client: a }, reason: 'Syntetisk' };
    const forget = async () =>
      t.call('POST', '/api/admin/retention/forget', {
        ...input,
        dry_run: false,
        preview_id: await previewId(t.call, input),
      });
    expect((await t.call('GET', `/api/admin/clients/${a}/ties`)).json()).toMatchObject({
      reviews: 2,
      actions: 1,
    });
    const done = await forget();
    expect(done.json(), done.body).toMatchObject({
      tech_reviews: 2,
      tech_findings: 3,
      plan_actions: 1,
      plans: 1,
      activities: 1,
      total: 8,
    });
    expect(await view()).toMatchObject({ actions: [], plan: { version: null } });
    // A restore brings the rows back; the ledger takes them away again, and leaves a newer plan alone.
    await t.prisma.planAction.createMany({ data: [kept, early] });
    await t.prisma.clientPlan.create({ data: agreement });
    expect(await t.app.get(DeletionLedger).apply()).toBeGreaterThanOrEqual(2);
    expect(await t.prisma.planAction.count({ where: { client_id: a } })).toBe(0);
    expect(await t.prisma.clientPlan.count({ where: { client_id: a } })).toBe(0);
    await t.call('POST', plan(a, '/actions'), own);
    await t.call('PUT', plan(a), {
      version: null,
      agreed_on: null,
      agreed_with: 'nye',
      next_review_on: null,
    });
    await t.app.get(DeletionLedger).apply();
    expect((await view()).plan.agreed_with).toBe('nye');
    expect((await view()).actions).toHaveLength(1);
  });
});
