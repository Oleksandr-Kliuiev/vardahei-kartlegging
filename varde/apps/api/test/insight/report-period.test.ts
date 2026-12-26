// 2.41 «one report after the other» on Postgres: a client gets a report of the first round, and a second one after
// the next round. The new one starts empty; the first is kept as it was given, is told apart from the new one and
// can be taken up again while nothing is chosen. The new report says what became of each point of the first, from
// the released result of the later round, the action plan and the reviews, and nothing that is not known.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { plain } from '@varde/schema/report-doc';
import { RoundInsight, type RoundBlock } from '../../src/modules/reports/round-insight.js';
import { dashboardFixture, type DashboardFixture } from '../dashboard/fixture.js';
import { cleanPlans, plan, type PlanView, tech, type TechView } from '../plans/plans-support.js';
import type { SeminarApp } from '../support/seminars.js';
import { clients } from '../support/fixtures.js';
import { type Call, caller } from './support.js';
import { cleanReports, keepSprak, type ReportView, type SheetView } from './report-support.js';

let f: DashboardFixture, call: Call, restoreSprak: () => Promise<void>;
let client: { id: string; slug: string };
let first: RoundBlock, second: RoundBlock;
let techId: string;
const base = (rest = '') => `/api/admin/clients/${client.id}/report${rest}`;
const ok = async <T>(...args: Parameters<Call>): Promise<T> => {
  const r = await call(...args);
  expect(r.statusCode, `${args[0]} ${args[1]}: ${r.body}`).toBeLessThan(300);
  return r.json<T>();
};
const get = () => ok<ReportView>('GET', base());
interface Row {
  key: string;
  kind: string;
  ref: object | null;
  level: string;
  title: string;
  advice: string;
  why: string;
  note: string;
  highlight: string | null;
  in_report: boolean;
  ended?: boolean;
  source: { id: string };
}
const funn = () =>
  ok<{
    report: { number: number; included: number; versions: number; settled: object | null };
    rows: Row[];
  }>('GET', `/api/admin/clients/${client.id}/findings?round=${f.tryggleik}`);
const choose = (body: object) => ok('PUT', `/api/admin/clients/${client.id}/findings/report`, body);
/** Written, approved, read, saved as PDF and (when asked) sent, as a person does it. */
async function finish(sent: boolean) {
  await ok('POST', base('/draft'));
  const { mark } = (await get()).report;
  await ok('PUT', base(), { field: 'read', value: true, expect: false, seen: mark });
  const out = await ok<{ version: number; sheet: SheetView }>('POST', base('/export'), {
    confirm: mark,
  });
  if (sent) await ok('PUT', base('/sent'), { sent: true, version: out.version, seen: mark });
  return out;
}

beforeAll(async () => {
  f = await dashboardFixture();
  call = caller(f.app, f.cookie);
  await cleanReports(f.prisma);
  restoreSprak = await keepSprak(f.prisma);
  await ok('PUT', '/api/admin/sprak', { ordsett: 'handling', kunde: 'poeng' });
  // The import closes both today; the first was over in January.
  await f.prisma.round.update({
    where: { id: f.runde1 },
    data: { closed_at: new Date('2026-01-30T12:00:00Z') },
  });
  const rounds = f.app.get(RoundInsight);
  for (const { slug } of clients()) {
    const c = await f.prisma.client.findUniqueOrThrow({ where: { slug } });
    const [a, b] = [await rounds.block(f.runde1, c), await rounds.block(f.tryggleik, c)];
    if (a.status !== 'ok' || b.status !== 'ok') continue;
    const later = new Set(b.block.findings.map((x) => x.key));
    // One finding that is there again, and one that is not.
    if (!a.block.findings.some((x) => later.has(x.key))) continue;
    if (a.block.findings.every((x) => later.has(x.key))) continue;
    [client, first, second] = [c, a.block, b.block];
    break;
  }
  expect(client, 'a client with two rounds').toBeDefined();
  await cleanPlans(f as unknown as SeminarApp, [client.id]);
  // A technical review before the first report, with something in order and something nobody could check.
  const made = await ok<{ id: string }>('POST', tech(client.id), {
    name: 'Synfaring mars',
    held_on: '2026-03-02',
  });
  await ok('POST', tech(client.id, `/${made.id}/findings`), {
    priority: 'hog',
    area: 'nett',
    title: 'Eitt flatt nett',
    place: 'Kontoret',
    detail: 'PC-ar og låsar ligg i same nett.',
    advice: 'Del nettet i VLAN.',
  });
  await ok('PUT', tech(client.id, `/${made.id}`), {
    in_order: '- Kopien er testa\nBrannmuren er oppdatert',
    unchecked: '- Skrivaren i andre etasje',
    expect: { in_order: '', unchecked: '' },
  });
  const { version, rows } = await ok<TechView>('GET', tech(client.id, `/${made.id}`));
  techId = rows[0]!.id;
  await ok('POST', tech(client.id, `/${made.id}/done`), { version });
}, 180_000);

afterAll(async () => {
  await cleanPlans(f as unknown as SeminarApp, [client.id]);
  await cleanReports(f.prisma);
  await restoreSprak();
  await f.close();
});

describe('one report after the other (2.41)', () => {
  let given: SheetView;

  it('starts from the first round and keeps the sheet as it was given', async () => {
    for (const x of first.findings)
      await choose({ on: true, mark: { kind: 'finding', ref: { finding: x.id } } });
    await choose({ on: true, mark: { kind: 'tech', ref: { tech: techId } } });
    const { document } = await get();
    const words = { type: 'paragraph', content: [{ type: 'text', text: 'Takk for sist.' }] };
    await ok('PUT', base('/document'), {
      from: document.hash,
      doc: { ...document.doc, content: [words, ...document.doc.content!] },
    });
    const out = await finish(true);
    given = out.sheet;
    expect(out.version).toBe(1);
    expect(plain(given.doc)).toContain('Takk for sist.');
    expect(given).toMatchObject({
      orden: ['Kopien er testa', 'Brannmuren er oppdatert'],
      uvisst: ['Skrivaren i andre etasje'],
    });
    expect(given).not.toHaveProperty('endring');
    const kept = await ok<{ sheet: SheetView; number: number; sent: object }>(
      'GET',
      base('/versions/1'),
    );
    expect(kept.sheet).toEqual(given);
    expect(kept).toMatchObject({ number: 1, sent: { by: 'Syntetisk admin' } });
    expect((await call('GET', base('/versions/7'))).statusCode).toBe(404);
    expect((await call('GET', base('/versions/1'), undefined, {})).statusCode).toBe(401);
    // Another client's versions are no versions of this one.
    const other = await f.prisma.client.findFirstOrThrow({ where: { slug: { not: client.slug } } });
    expect((await call('GET', `/api/admin/clients/${other.id}/report/versions/1`)).statusCode).toBe(
      404,
    );
    expect((await funn()).report).toMatchObject({
      number: 1,
      versions: 1,
      settled: { sent: true },
    });
  });

  it('ends it for a new one, once, and takes it up again while nothing is chosen', async () => {
    expect((await call('POST', base('/new'), { number: 2 })).statusCode).toBe(409);
    expect(await ok('POST', base('/new'), { number: 1 })).toEqual({ number: 2 });
    expect((await call('POST', base('/new'), { number: 1 })).statusCode).toBe(409);
    // An empty one is not ended for another empty one.
    expect((await call('POST', base('/new'), { number: 2 })).statusCode).toBe(409);
    const empty = await get();
    expect(empty.items).toEqual([]);
    expect(plain(empty.document.doc)).not.toContain('Takk for sist.');
    expect(empty.report).toMatchObject({
      number: 2,
      version: null,
      exported: null,
      sent: null,
      has: { endring: true },
    });
    expect(empty.report.history).toMatchObject([{ version: 1, number: 1, kept: true }]);
    const list = await funn();
    expect(list.report).toEqual({ number: 2, included: 0, versions: 1, settled: null });
    // What the first round said stands in the first report; the list says what the later one found.
    expect(list.rows.some((r) => r.source.id === f.runde1)).toBe(false);
    expect(list.rows.find((r) => r.key === `tech:${techId}`)).toMatchObject({
      in_report: false,
      ended: true,
    });

    expect(await ok('POST', base('/back'), { number: 2 })).toEqual({ number: 1 });
    const back = await get();
    expect(back.items).toHaveLength(first.findings.length + 1);
    expect(back.report).toMatchObject({
      number: 1,
      version: 1,
      sent: { by: 'Syntetisk admin' },
    });
    expect(back.report.read).not.toBeNull();
    expect(plain(back.document.doc)).toContain('Takk for sist.');
    await ok('POST', base('/new'), { number: 1 });
  });

  it('takes the new findings with the words for a client, approved as they were read', async () => {
    // Of this survey: another one the client has answered has findings of its own on the list.
    const rows = (await funn()).rows.filter(
      (r) => r.kind === 'finding' && r.source.id === f.tryggleik && !r.in_report,
    );
    expect(rows).toHaveLength(second.findings.length);
    const [row] = rows;
    const source = second.findings.find((x) => `finding:${x.id}` === row!.key)!;
    expect(row).toMatchObject({ why: source.client.why });
    expect(row!.advice).toContain(source.client.action.slice(0, 40));
    const items = (list: Row[]) =>
      list.map((r) => ({
        mark: { kind: r.kind, ref: r.ref },
        title: r.title,
        level: r.level,
        advice: r.advice,
        why: r.why,
        text: r.advice,
      }));
    const measures = `/api/admin/clients/${client.id}/findings/measures`;
    // What the screen showed is not what is there: nothing is approved unseen.
    const stale = items([row!]).map((i) => ({ ...i, why: 'Noko anna.' }));
    expect((await call('POST', measures, { items: stale })).statusCode).toBe(409);
    await ok('POST', measures, { items: items(rows) });
    const r = await get();
    expect(r.items.map((i) => i.kind)).toEqual(rows.map(() => 'finding'));
    for (const i of r.items) {
      const s = second.findings.find((x) => i.title === `${x.tal} ${x.text}`)!;
      expect(i).toMatchObject({
        status: 'godkjend',
        area: s.client.area,
        comment: s.client.why || i.action,
      });
      // The rule's own advice is a note to Vardahei, in the report and in the plan.
      expect(i.note).toContain(s.action.slice(0, 30));
      expect(JSON.stringify(r.sheet)).not.toContain(s.action);
    }
    const actions = (await ok<PlanView>('GET', plan(client.id))).actions;
    expect(actions.every((a) => a.note.length > 0)).toBe(true);
  });

  it('says what became of each point of the report before', async () => {
    const { endring } = (await get()).sheet;
    const later = new Map(second.findings.map((x) => [x.key, x]));
    // By the version of the rule each was found with: fewer than it asks for, or too few to say.
    const measured = await f.app.get(RoundInsight).askedAgain(
      f.tryggleik,
      client,
      first.findings.map((x) => x.id),
    );
    for (const x of first.findings) {
      const p = endring!.points.find((q) => q.title === `${x.tal} ${x.text}`);
      const again = later.get(x.key);
      if (again)
        expect(p).toMatchObject({
          became: 'att',
          now: again.tal,
          where: second.name,
          word: 'Står att',
        });
      else {
        // Never a number: what is no finding is too few to tell a client about.
        const said = { below: 'betre', few: 'uvisst', medium: 'att', high: 'att' } as const;
        const now = measured.get(x.id);
        expect(p!.became).toBe(now ? said[now] : 'ukjent');
        expect(p!.now).not.toMatch(/\d+ av \d+/);
      }
    }
    // Nobody has looked at the net again.
    expect(endring!.points.find((p) => p.title === 'Eitt flatt nett')).toMatchObject({
      became: 'ukjent',
      now: '',
    });
    expect(endring!.points).toHaveLength(first.findings.length + 1);
    // The later round against the first, as the client gets it.
    // The later round was there when the first report was saved, so nothing was measured since.
    expect(endring!.rows).toEqual([]);
    // Saved before the later round, as it is with a client: then the two are compared.
    const row = await f.prisma.clientReportExport.findFirstOrThrow({
      where: { version: 1, report: { client_id: client.id } },
    });
    await f.prisma.clientReportExport.update({
      where: { report_id_version: { report_id: row.report_id, version: 1 } },
      data: { sheet: { ...(row.sheet as object), rounds: [f.runde1] } },
    });
    const { rows } = (await get()).sheet.endring!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.before_when).toBe(first.name);
    expect(rows[0]!.before).toMatch(/ av 100 poeng$/);
  });

  it('takes a point of the first report into the new one with its words, to be read again', async () => {
    const highlight = (await funn()).rows.find((r) => r.key === `tech:${techId}`)!.highlight!;
    await choose({ on: true, highlight });
    const item = () => get().then((r) => r.items.find((i) => i.highlight === highlight));
    expect(await item()).toMatchObject({
      included: true,
      status: 'utkast',
      comment: 'PC-ar og låsar ligg i same nett. Dette gjeld: Kontoret.',
      action: 'Del nettet i VLAN.',
    });
    await choose({ on: false, highlight });
    expect(await item()).toMatchObject({ included: false });
    // Not an empty report any more: there is nothing to go back from.
    expect((await call('POST', base('/back'), { number: 2 })).statusCode).toBe(409);
  });

  it('a done measure puts a point right; the first report stays as it was given', async () => {
    const { candidates } = await ok<PlanView>('GET', plan(client.id));
    const c = candidates.find((x) => x.id === techId)!;
    await ok('POST', plan(client.id, '/fill'), { tech: [c.id], report: [] });
    const a = (await ok<PlanView>('GET', plan(client.id))).actions.find((x) =>
      x.title.startsWith('Del nettet'),
    )!;
    await f.prisma.planAction.update({
      where: { id: a.id },
      data: { status: 'done', done_on: new Date('2026-12-03') },
    });
    const { sheet } = await get();
    expect(sheet.endring!.points[0]).toEqual({
      title: 'Eitt flatt nett',
      became: 'retta',
      now: '3. desember 2026',
      word: 'Retta',
    });
    expect(sheet.samandrag).toContain('Sidan førre rapport er ');
    const out = await finish(false);
    expect(out.version).toBe(2);
    expect(out.sheet.endring!.points).toHaveLength(first.findings.length + 1);
    expect((await ok<{ sheet: SheetView }>('GET', base('/versions/1'))).sheet).toEqual(given);
  });

  it('stays the PDF that was saved while the plan goes on, until somebody reads it anew (2.42)', async () => {
    const saved = await get();
    expect(saved.report).toMatchObject({ version: 2 });
    const done = await f.prisma.planAction.findFirstOrThrow({
      where: { client_id: client.id, status: 'done' },
    });
    const net = (sheet: SheetView) =>
      sheet.endring!.points.find((p) => p.title === 'Eitt flatt nett')!.became;
    const goOn = async (status: string, done_on: Date | null, next_review_on: Date | null) => {
      await f.prisma.planAction.update({ where: { id: done.id }, data: { status, done_on } });
      await f.prisma.clientPlan.upsert({
        where: { client_id: client.id },
        create: { client_id: client.id, next_review_on },
        update: { next_review_on },
      });
    };
    await goOn('open', null, new Date('2099-01-12'));
    const later = await get();
    expect(later.report).toMatchObject({ version: 2, mark: saved.report.mark });
    expect(later.report.read).not.toBeNull();
    expect(later.report.parts).toEqual(later.report.history[0]!.parts);
    expect(later.sheet).toEqual(saved.sheet);
    const again = await ok<{ mark: string; sheet: SheetView }>('POST', base('/export'));
    expect(again.mark).toBe(saved.report.mark);
    expect(net(again.sheet)).toBe('retta');
    // What is chosen in it is another matter: that is a change of the report.
    await ok('PUT', base(), { field: 'uvisst', value: false, expect: true });
    expect((await get()).report.version).toBeNull();
    await ok('PUT', base(), { field: 'uvisst', value: true, expect: false });
    // Read anew: as it is today.
    const today = await get();
    expect(net(today.sheet)).toBe('att');
    expect(today.sheet.vidare!.text).toContain('Neste statusmøte er 12. januar 2099.');
    await goOn('done', done.done_on, null);
    const { mark } = (await get()).report;
    expect(mark).toBe(saved.report.mark);
    await ok('PUT', base(), { field: 'read', value: true, expect: false, seen: mark });
  });

  it('marks a kept version as sent whenever somebody remembers it', async () => {
    // Changed since: the report is no longer the one that was saved, but what was sent is what was sent.
    await ok('PUT', base(), { field: 'grunnlag', value: false, expect: true });
    const url = base('/versions/2/sent');
    expect((await call('PUT', url, { sent: 'ja' })).statusCode).toBe(400);
    await ok('PUT', url, { sent: true });
    const history = async () => (await get()).report.history;
    expect(await history()).toMatchObject([
      { version: 2, sent: {} },
      { version: 1, sent: {} },
    ]);
    await ok('PUT', url, { sent: false });
    expect((await history())[0]).toMatchObject({ version: 2, sent: null });
    const logged = await f.prisma.auditLog.findMany({
      where: {
        target: `client:${client.id}`,
        what: { in: ['insight.report.new', 'insight.report.back'] },
      },
      orderBy: { at: 'asc' },
    });
    expect(logged.map((l) => l.what)).toEqual([
      'insight.report.new',
      'insight.report.back',
      'insight.report.new',
    ]);
    expect(JSON.stringify(logged)).not.toContain('Takk for sist');
  });
});
