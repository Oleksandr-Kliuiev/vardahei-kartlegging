// «Funn» (2.34) through the real app: survey findings, a conversation and a technical review in one list; into the
// report and out of it without losing what a person wrote; and one step that approves the measure somebody has
// read and puts it into the plan — for every source, never for another client, and never over an agreed measure.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DashboardFixture } from '../dashboard/fixture.js';
import { dashboardFixture } from '../dashboard/fixture.js';
import { type Call, caller, conversation, publishGuide } from '../insight/support.js';
import type { ReportView } from '../insight/report-support.js';
import {
  cleanPlans,
  doneReview,
  plan,
  type PlanView,
  tech,
  type TechView,
} from './plans-support.js';
import type { SeminarApp } from '../support/seminars.js';

interface Row {
  key: string;
  kind: string;
  ref: Record<string, string> | null;
  level: string;
  title: string;
  advice: string;
  detail: string;
  rule?: string;
  saved: { version: string; fields: string } | null;
  source: { id: string | null; name: string };
  highlight: string | null;
  in_report: boolean;
  plan: { id: string; status: string } | null;
}
interface View {
  rounds: { id: string; name: string }[];
  interview: { id: string } | null;
  rows: Row[];
}
let f: DashboardFixture, call: Call, t: SeminarApp;
let daco: string, other: string, talk: string;
const mark = `zzfunn${Date.now().toString(36)}`;
const url = (client: string, rest = '') => `/api/admin/clients/${client}/findings${rest}`;
/** The fixture's own round: other test files leave newer rounds of the same clients on a shared database. */
const view = async (client = daco, query = `?round=${f.tryggleik}`) => {
  const r = await call('GET', url(client, query));
  expect(r.statusCode, r.body).toBe(200);
  return r.json<View>();
};
const report = async (client = daco) =>
  (await call('GET', `/api/admin/clients/${client}/report`)).json<ReportView>();
const planView = async (client = daco) => (await call('GET', plan(client))).json<PlanView>();
const of = (v: View, kind: string) => v.rows.filter((r) => r.kind === kind);
const measure = (r: Row, text = r.advice) => ({
  ...(r.highlight ? { highlight: r.highlight } : { mark: { kind: r.kind, ref: r.ref } }),
  title: r.title,
  level: r.level,
  advice: r.advice,
  text,
});
const take = (items: object[], client = daco) => call('POST', url(client, '/measures'), { items });
const find = (v: View, key: string) => v.rows.find((r) => r.key === key)!;
/** A done review of a day with these findings, most of it as `doneReview` has it. */
async function review(held_on: string, findings: object[]) {
  const { id } = (await call('POST', tech(daco), { name: `Synfaring ${held_on}`, held_on })).json<{
    id: string;
  }>();
  for (const body of findings) await call('POST', tech(daco, `/${id}/findings`), body);
  const { version } = (await call('GET', tech(daco, `/${id}`))).json<TechView>();
  const done = await call('POST', tech(daco, `/${id}/done`), { version });
  expect(done.statusCode, done.body).toBe(200);
}
const FLAT = {
  priority: 'hog',
  area: 'nett',
  title: 'Eitt flatt nett',
  place: 'Kontoret',
  advice: 'Del nettet i VLAN. Tillat berre naudsynt trafikk.',
};
const OTHER = { priority: 'middels', area: 'anna', title: 'Gamal skrivar', advice: 'Byt han ut.' };

beforeAll(async () => {
  f = await dashboardFixture();
  call = caller(f.app, f.cookie);
  // The helpers of the plans tests ask for the app of the seminar tests: the same calls on this one.
  t = { prisma: f.prisma, call } as unknown as SeminarApp;
  const client = (slug: string) =>
    f.prisma.client.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  daco = (await client('daco')).id;
  other = (
    await f.prisma.client.findFirstOrThrow({
      where: { slug: { not: 'daco' }, kind: 'client', archived_at: null },
      select: { id: true },
    })
  ).id;
  const guide = await publishGuide(call, `Guide ${mark}`);
  talk = (
    await conversation(call, {
      guide,
      client: daco,
      name: `Samtalar ${mark}`,
      held_on: '2026-12-18',
      ratings: { N2: 'manglar', N3: 'forbetring', N4: 'ivaretatt' },
      done: false,
    })
  ).id;
  const said = await call('PUT', `/api/admin/interviews/${talk}/answers/N2`, {
    field: 'action',
    value: 'Peik ut ein ansvarleg for IT.',
    expect: '',
  });
  expect(said.statusCode, said.body).toBe(200);
  expect((await call('POST', `/api/admin/interviews/${talk}/done`)).statusCode).toBe(201);
}, 180_000);
beforeEach(() => cleanPlans(t, [daco, other]));
afterAll(async () => {
  await cleanPlans(t, [daco, other]);
  await f.prisma.interview.deleteMany({ where: { round: { name: { contains: mark } } } });
  await f.prisma.interviewRound.deleteMany({ where: { name: { contains: mark } } });
  await f.close();
});

describe('one list', () => {
  it('has every source, with the advice a measure starts from, and no word a client said', async () => {
    await doneReview(t, daco);
    const v = await view();
    expect(new Set(v.rows.map((r) => r.kind))).toEqual(
      new Set(['finding', 'theme', 'interview', 'tech']),
    );
    expect(of(v, 'finding').every((r) => r.advice.length > 0)).toBe(true);
    expect(of(v, 'tech').map((r) => [r.level, r.title, r.advice])).toEqual([
      ['kritisk', 'Eitt flatt nett', 'Del nettet i VLAN. Tillat berre naudsynt trafikk.'],
      ['bor', 'Garantien er ute', ''],
    ]);
    // The step the review advises is no finding: the plan offers it.
    expect((await planView()).candidates.map((c) => c.title)).toContain('Test gjenoppretting');
    // The follow-up at a seminar is kept by the rule.
    expect(of(v, 'finding').every((r) => r.rule?.includes('.'))).toBe(true);
    const asked = of(v, 'interview');
    expect(asked.map((r) => [r.level, r.advice])).toEqual([
      ['kritisk', 'Peik ut ein ansvarleg for IT.'],
      ['bor', ''],
      ['ok', ''],
    ]);
    // The answer, the names and the roles of the conversation never leave it.
    expect(JSON.stringify(v)).not.toMatch(/ZZSVARTEKST|Kari Syntetisk|dagleg leiar/);
    // Most urgent first.
    const rank = ['kritisk', 'bor', 'ok'];
    const levels = v.rows.map((r) => rank.indexOf(r.level));
    expect(levels).toEqual([...levels].sort((x, y) => x - y));
    expect(
      (await view(other)).rows.filter((r) => r.kind !== 'finding' && r.kind !== 'theme'),
    ).toEqual([]);
  });
  it('has the latest round of each survey, and an older one in its place when asked', async () => {
    const latest = (await view(daco, '')).rounds.map((r) => r.id);
    expect(new Set(latest).size).toBe(latest.length);
    const templates = await f.prisma.round.findMany({
      where: { id: { in: latest } },
      select: { template_version: { select: { template_id: true } } },
    });
    expect(new Set(templates.map((r) => r.template_version!.template_id)).size).toBe(latest.length);
    const asked = (await view()).rounds.map((r) => r.id);
    expect(asked).toContain(f.tryggleik);
    expect(asked).toHaveLength(latest.length);
    // Another client's round, or no round at all, changes nothing.
    expect((await view(daco, `?round=${daco}`)).rounds.map((r) => r.id)).toEqual(latest);
    expect((await call('GET', url(daco, '?round=x'))).statusCode).toBe(400);
  });
});

describe('the list of clients', () => {
  it('says the same of a client as its own page: the assessment, and what is serious without a measure', async () => {
    const all = async () => {
      const r = await call('GET', '/api/admin/clients/work/standing');
      expect(r.statusCode, r.body).toBe(200);
      return r.json<{ id: string; zone: { zone: number } | null; urgent: number }[]>();
    };
    const serious = (v: View) =>
      v.rows.filter((r) => r.kind !== 'theme' && r.level === 'kritisk' && !r.plan);
    await doneReview(t, daco);
    const own = await view(daco, '');
    const before = await all();
    const active = await f.prisma.client.count({ where: { kind: 'client', archived_at: null } });
    expect(before).toHaveLength(active);
    expect(before.find((c) => c.id === daco)!.urgent).toBe(serious(own).length);
    // A number for the client, never who or what.
    expect(Object.keys(before[0]!).sort()).toEqual(['id', 'urgent', 'zone']);
    await take([measure(serious(own)[0]!)]);
    expect((await all()).find((c) => c.id === daco)!.urgent).toBe(serious(own).length - 1);
  });
});

describe('«Rapport»', () => {
  it('takes a finding in and out, and keeps what somebody wrote for it', async () => {
    const row = of(await view(), 'finding')[0]!;
    const on = await call('PUT', url(daco, '/report'), {
      on: true,
      mark: { kind: 'finding', ref: row.ref },
    });
    expect(on.statusCode, on.body).toBe(200);
    const inn = (await view()).rows.find((r) => r.key === row.key)!;
    expect(inn).toMatchObject({ in_report: true });
    const off = (highlight: string | null, value = false) =>
      call('PUT', url(daco, '/report'), { on: value, highlight });
    expect((await off(inn.highlight)).json()).toEqual({ on: false });
    // Nobody had written anything: the highlight is gone too.
    expect((await view()).rows.find((r) => r.key === row.key)).toMatchObject({
      in_report: false,
      highlight: null,
    });

    await call('PUT', url(daco, '/report'), { on: true, mark: { kind: 'finding', ref: row.ref } });
    const item = (await report()).items[0]!;
    await call('PUT', `/api/admin/clients/${daco}/report/items/${item.id}`, {
      field: 'comment',
      value: 'Skriven for hand.',
      expect: item.comment,
    });
    expect((await off(item.highlight)).json()).toEqual({ on: false });
    expect((await report()).items[0]).toMatchObject({
      included: false,
      comment: 'Skriven for hand.',
    });
    expect((await off(item.highlight, true)).json()).toEqual({ on: true });
    expect((await report()).items[0]).toMatchObject({ included: true });
    // Not through another client.
    expect(
      (await call('PUT', url(other, '/report'), { on: false, highlight: item.highlight }))
        .statusCode,
    ).toBe(404);
  });
});

describe('«Til rapport og plan»', () => {
  it('takes findings of every source into both, approved as they were read', async () => {
    await doneReview(t, daco);
    const v = await view();
    const chosen = [of(v, 'finding')[0]!, of(v, 'tech')[0]!, of(v, 'interview')[0]!];
    const r = await take(
      chosen.map((c, i) => measure(c, i === 0 ? 'Lær folk å kjenne att svindel.' : c.advice)),
    );
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ added: 3, unread: 0, asked: 3 });
    const actions = (await planView()).actions;
    expect(actions.map((a) => a.title).sort()).toEqual([
      'Del nettet i VLAN',
      'Lær folk å kjenne att svindel',
      'Peik ut ein ansvarleg for IT',
    ]);
    // The finding is why; all of what was read is on the measure.
    expect(actions.find((a) => a.title.startsWith('Lær'))!.reason).toBe(chosen[0]!.title);
    expect(actions.find((a) => a.title.startsWith('Del'))!.detail).toBe(
      'Del nettet i VLAN. Tillat berre naudsynt trafikk.',
    );
    const items = (await report()).items;
    expect(items.map((i) => [i.status, i.included, i.comment === i.action])).toEqual([
      ['godkjend', true, true],
      ['godkjend', true, true],
      ['godkjend', true, true],
    ]);
    const after = await view();
    for (const c of chosen)
      expect(after.rows.find((x) => x.key === c.key)).toMatchObject({
        in_report: true,
        plan: { status: 'open' },
      });
    // Nothing of these is offered to the plan a second time.
    const again = await planView();
    expect(again.candidates.map((c) => c.title)).toEqual(['Test gjenoppretting']);
    // A finding in the plan keeps its highlight when it leaves the report: the measure is still its own.
    const first = after.rows.find((x) => x.key === chosen[0]!.key)!;
    await call('PUT', url(daco, '/report'), { on: false, highlight: first.highlight });
    expect((await view()).rows.find((x) => x.key === first.key)).toMatchObject({
      in_report: false,
      plan: { id: first.plan!.id },
    });
    const log = await f.prisma.auditLog.findFirstOrThrow({
      where: { what: 'plan.measures', target: `client:${daco}` },
      orderBy: { at: 'desc' },
    });
    expect(JSON.stringify(log.details)).not.toMatch(/svindel|VLAN|Peik/);
  });

  it('never approves a comment this screen did not show, and never writes over an agreed measure', async () => {
    const row = of(await view(), 'finding')[0]!;
    await call('PUT', url(daco, '/report'), { on: true, mark: { kind: 'finding', ref: row.ref } });
    const item = (await report()).items[0]!;
    await call('PUT', `/api/admin/clients/${daco}/report/items/${item.id}`, {
      field: 'comment',
      value: 'Eit utkast ingen har lese.',
      expect: item.comment,
    });
    const now = (await view()).rows.find((r) => r.key === row.key)!;
    const first = await take([measure(now, 'Tiltak éin.')]);
    expect(first.json(), first.body).toEqual({ added: 1, unread: 1, asked: 1 });
    expect((await report()).items[0]).toMatchObject({
      status: 'utkast',
      comment: 'Eit utkast ingen har lese.',
      action: 'Tiltak éin.',
    });
    // Another screen, a moment later, with other words: it has not seen the first, and is told so.
    expect((await take([measure(now, 'Tiltak to.')])).statusCode).toBe(409);
    const seen = find(await view(), row.key);
    const second = await take([measure(seen, 'Tiltak to.')]);
    expect(second.json(), second.body).toEqual({ added: 0, unread: 0, asked: 1 });
    expect((await planView()).actions.map((a) => a.title)).toEqual(['Tiltak éin']);
    expect((await report()).items[0]!.action).toBe('Tiltak éin.');
  });

  it('is all or nothing: a changed title, an empty measure, or a finding of another client', async () => {
    const { rows } = await view();
    const [a, b] = rows.filter((r) => r.kind === 'finding');
    const send = (client: string, ...items: object[]) => take(items, client);
    for (const changed of [{ title: 'Noko anna' }, { level: b!.level === 'ok' ? 'bor' : 'ok' }])
      expect((await send(daco, measure(a!), { ...measure(b!), ...changed })).statusCode).toBe(409);
    expect((await planView()).actions).toEqual([]);
    // Not half of it either: the first is not in the report.
    expect((await view()).rows.some((r) => r.in_report || r.highlight)).toBe(false);
    expect((await send(daco, measure(a!, '   '))).statusCode).toBe(400);
    expect((await send(daco)).statusCode).toBe(400);
    const wrong = await send(other, measure(a!));
    expect([400, 404]).toContain(wrong.statusCode);
    expect((await view(other)).rows.some((r) => r.in_report)).toBe(false);
    // Two screens at once: one measure.
    const both = await Promise.all([1, 2].map(() => send(daco, measure(a!, 'Same tiltak.'))));
    expect(both.map((r) => r.statusCode).filter((s) => s !== 200 && s !== 409)).toEqual([]);
    expect((await planView()).actions).toHaveLength(1);
  });

  it('does not write over what somebody wrote in the report after the list was read', async () => {
    const row = of(await view(), 'finding')[0]!;
    await call('PUT', url(daco, '/report'), { on: true, mark: { kind: 'finding', ref: row.ref } });
    const seen = find(await view(), row.key);
    const item = (await report()).items[0]!;
    await call('PUT', `/api/admin/clients/${daco}/report/items/${item.id}`, {
      field: 'action',
      value: 'Skrive av ein annan.',
      expect: item.action,
    });
    expect((await take([measure(seen, 'Mitt tiltak.')])).statusCode).toBe(409);
    expect((await report()).items[0]!.action).toBe('Skrive av ein annan.');
    // Read again, with the words of the other on the screen, it is the reader's choice.
    const now = find(await view(), row.key);
    expect(now.advice).toBe('Skrive av ein annan.');
    expect((await take([measure(now, 'Mitt tiltak.')])).json()).toMatchObject({ added: 1 });
  });

  it('takes the words of a document on, and shows which words they are', async () => {
    const text = 'Brannmuren har standardpassord. Resten er i orden.';
    const document = await f.prisma.clientDocument.create({
      data: {
        client_id: daco,
        name: 'Eldre rapport.pdf',
        format: 'pdf',
        size: 4,
        digest: `zz-${mark}`,
        bytes: Buffer.from('%PDF'),
        text,
        created_by: 'ZZ Admin',
      },
    });
    const marked = await call(
      'POST',
      `/api/admin/clients/${daco}/documents/${document.id}/highlights`,
      {
        start: 0,
        end: 31,
        level: 'kritisk',
        area: 'nett',
      },
    );
    expect(marked.statusCode, marked.body).toBe(201);
    const row = of(await view(), 'document')[0]!;
    expect(row).toMatchObject({
      in_report: true,
      advice: '',
      detail: 'Brannmuren har standardpassord.',
      source: { id: document.id, name: 'Eldre rapport.pdf' },
    });
    const r = await take([measure(row, 'Byt passordet på brannmuren.')]);
    expect(r.json(), r.body).toEqual({ added: 1, unread: 0, asked: 1 });
    // The client gets the measure, never the words of the document or its name.
    expect(JSON.stringify(await planView())).not.toMatch(/standardpassord|Eldre rapport/);
  });

  it('can be deleted when it was marked by mistake, with what was written for it named first', async () => {
    const row = of(await view(), 'finding')[0]!;
    await call('PUT', url(daco, '/report'), { on: true, mark: { kind: 'finding', ref: row.ref } });
    expect(find(await view(), row.key).saved).toBeNull();
    const item = (await report()).items[0]!;
    await call('PUT', `/api/admin/clients/${daco}/report/items/${item.id}`, {
      field: 'comment',
      value: 'Feil punkt.',
      expect: item.comment,
    });
    const { saved, highlight } = find(await view(), row.key);
    expect(saved!.fields).toContain('kommentar');
    const url_ = `/api/admin/clients/${daco}/highlights/${highlight}`;
    expect((await call('DELETE', url_)).statusCode).toBe(409);
    const gone = await call('DELETE', `${url_}?confirm=${encodeURIComponent(saved!.version)}`);
    expect(gone.statusCode, gone.body).toBe(200);
    expect(find(await view(), row.key)).toMatchObject({ highlight: null, saved: null });
  });
});

describe('the same thing found again', () => {
  it('knows a survey finding by its rule, and two findings with the same advice apart', async () => {
    const v = await view();
    const [a, b] = of(v, 'finding');
    // An older release of the round found the first one too, and it was taken on there with other words.
    const now = await f.prisma.finding.findUniqueOrThrow({ where: { id: a!.ref!.finding! } });
    const { round_id, client_id, rule_key, rule_version } = now;
    const old = await f.prisma.finding.create({
      data: { round_id, client_id, rule_key, rule_version, release_id: randomUUID(), numbers: {} },
    });
    const highlight = await f.prisma.clientHighlight.create({
      data: {
        client_id: daco,
        kind: 'finding',
        source: old.id,
        ref: { finding: old.id },
        level: 'kritisk',
        created_by: 'ZZ Admin',
      },
    });
    const action = await f.prisma.planAction.create({
      data: {
        client_id: daco,
        highlight_id: highlight.id,
        title: b!.advice.replace(/[.]$/, ''),
        reason: '3 av 9 i ein tidlegare runde',
        priority: 'hog',
        created_by: 'ZZ Admin',
      },
    });
    try {
      let seen = await view();
      expect(find(seen, a!.key).plan).toEqual({ id: action.id, status: 'open' });
      // It has the words of the other finding's advice, and is not a measure for it.
      expect(find(seen, b!.key).plan).toBeNull();
      // Taking it on once more gives no second measure.
      const again = await take([measure(find(seen, a!.key), 'Eit nytt tiltak.')]);
      expect(again.json(), again.body).toEqual({ added: 0, unread: 0, asked: 1 });
      // Done before this round was closed: it has come back.
      await f.prisma.planAction.update({
        where: { id: action.id },
        data: { status: 'done', done_on: new Date('2020-01-01T00:00:00Z') },
      });
      seen = await view();
      expect(find(seen, a!.key).plan).toBeNull();
      expect((await take([measure(find(seen, a!.key), 'Eit nytt tiltak.')])).json()).toMatchObject({
        added: 1,
      });
    } finally {
      await f.prisma.finding.delete({ where: { id: old.id } });
    }
  });

  it('a technical finding that was put right does not come back, and one found twice is one measure', async () => {
    await review('2026-12-01', [FLAT, OTHER]);
    const first = of(await view(), 'tech').find((r) => r.title === FLAT.title)!;
    await take([measure(first)]);
    // Found again while the measure waits: one row, still in the report and in the plan.
    await review('2026-12-10', [FLAT]);
    const twice = of(await view(), 'tech').filter((r) => r.title === FLAT.title);
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ in_report: true, plan: { status: 'open' } });
    expect((await planView()).candidates.map((c) => c.title)).not.toContain('Del nettet i VLAN');
    // Put right, and not found by the next review: it is done, not open.
    const [action] = (await planView()).actions;
    const saved = await call('PUT', plan(daco, `/actions/${action!.id}`), {
      version: action!.version,
      status: 'done',
      done_on: '2026-12-15',
    });
    expect(saved.statusCode, saved.body).toBe(200);
    await review('2026-12-20', [{ ...OTHER, title: 'Noko nytt' }]);
    expect(of(await view(), 'tech').find((r) => r.title === FLAT.title)).toMatchObject({
      plan: { status: 'done' },
    });
    // Found after it was put right: it has come back, and is offered again.
    await review('2026-12-22', [FLAT]);
    const back = of(await view(), 'tech').filter((r) => r.title === FLAT.title && !r.plan);
    expect(back).toHaveLength(1);
  });

  it('marked in two reviews before anybody took it on, it is still one measure', async () => {
    await review('2026-12-01', [FLAT]);
    const on = async () => {
      const row = of(await view(), 'tech').find((r) => !r.in_report)!;
      await call('PUT', url(daco, '/report'), { on: true, mark: { kind: 'tech', ref: row.ref } });
    };
    await on();
    // More serious than the report says, so both stand.
    await f.prisma.clientHighlight.updateMany({
      where: { client_id: daco },
      data: { level: 'bor' },
    });
    await review('2026-12-10', [FLAT]);
    await on();
    const both = of(await view(), 'tech').filter((r) => r.title === FLAT.title);
    expect(both.map((r) => r.level)).toEqual(['kritisk', 'bor']);
    const r = await take(both.map((x) => measure(x)));
    expect(r.json(), r.body).toEqual({ added: 1, unread: 0, asked: 2 });
    expect((await planView()).actions).toHaveLength(1);
    expect(of(await view(), 'tech').every((x) => x.plan?.status === 'open')).toBe(true);
  });
});
