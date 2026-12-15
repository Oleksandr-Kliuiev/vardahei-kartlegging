// 2.24 «a human read exactly this», on Postgres (acceptance of 08.12): the read-through mark is set for
// the print sheet the screen showed and for nothing newer; every change the sheet shows takes it away; an
// export prints only the sheet that was read (a highlight taken away meanwhile: 409, the mark gone);
// «Godkjenn» approves the title and the action line the screen showed; an approval holds for the source
// as it said then (a rating or a conclusion changed since: a draft again); a comment a person changed is
// theirs; a change of the portal's words or of what the client gets is a new sheet to read (2.29), a new
// month is not (14.12); and a deleted conversation takes its highlights and their items with it.
import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { keepSprak, type ReportView } from './report-support.js';
import { caller, conversation, publishGuide, type Call } from './support.js';

let t: SeminarApp;
let call: Call;
let client: string;
let talk: string;
let restoreSprak: () => Promise<void>;

const base = () => `/api/admin/clients/${client}/report`;
const get = async () => {
  const r = await call('GET', base());
  expect(r.statusCode, r.body).toBe(200);
  return r.json<ReportView>();
};
const put = (item: string, body: object) => call('PUT', `${base()}/items/${item}`, body);
const setReport = (body: object) => call('PUT', base(), body);
const markRead = async (seen?: string) =>
  setReport({
    field: 'read',
    value: true,
    expect: false,
    seen: seen ?? (await get()).report.mark,
  });
const approveAll = async () => {
  for (const i of (await get()).items)
    if (i.included && i.status !== 'godkjend') {
      const r = await call('POST', `${base()}/items/${i.id}/approve`, {
        expect: i.comment,
        title: i.title,
        action: i.action,
      });
      expect(r.statusCode, r.body).toBe(200);
    }
};
const message = (r: { json: <T>() => T }) => r.json<{ message: string }>().message;
const STALE_READ = 'Rapporten er endra sidan du las han. Les gjennom på nytt og hak av.';

beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  restoreSprak = await keepSprak(t.prisma);
  expect(
    (await call('PUT', '/api/admin/sprak', { ordsett: 'handling', kunde: 'poeng' })).statusCode,
  ).toBe(200);
  client = (await makeClients(t, ['Rapport lesen']))[0]!.id;
  const guide = await publishGuide(call, `Samtaleguide ${t.mark}`);
  talk = (
    await conversation(call, {
      guide,
      client,
      name: `Rapport lesen ${t.mark}`,
      held_on: '2026-11-20',
      ratings: { N2: 'manglar', N3: 'forbetring' },
      done: true,
    })
  ).id;
  for (const question of ['N2', 'N3']) {
    const r = await call('POST', `/api/admin/clients/${client}/highlights`, {
      kind: 'interview',
      ref: { interview: talk, question },
    });
    expect(r.statusCode, r.body).toBe(201);
  }
  for (const i of (await get()).items)
    expect(
      (await put(i.id, { field: 'comment', value: `Kommentar ${i.id}`, expect: '' })).statusCode,
    ).toBe(200);
}, 180_000);

afterAll(async () => {
  await t.prisma.clientReport.deleteMany({ where: { client_id: client } });
  await t.prisma.clientHighlight.deleteMany({ where: { client_id: client } });
  await t.prisma.auditLog.deleteMany({
    where: { what: { startsWith: 'insight.' }, target: `client:${client}` },
  });
  await t.prisma.interview.deleteMany({ where: { round: { name: { contains: t.mark } } } });
  await t.prisma.interviewRound.deleteMany({ where: { name: { contains: t.mark } } });
  await restoreSprak();
  await t.close();
});

afterEach(() => void vi.useRealTimers());

describe('the read-through mark and the approval hold for what was read (2.24)', () => {
  it('sets the mark only for the sheet the screen showed', async () => {
    await approveAll();
    const old = await markRead('eit-eldre-ark');
    expect(old.statusCode).toBe(409);
    expect(message(old)).toBe(STALE_READ);
    const none = await setReport({ field: 'read', value: true, expect: false });
    expect(none.statusCode).toBe(409);
    expect((await get()).report.read).toBeNull();
    expect((await markRead()).statusCode).toBe(200);
    expect((await get()).report.read).toMatchObject({ by: 'Syntetisk admin' });
  });

  it('takes the mark away with every change the sheet shows', async () => {
    const [a] = (await get()).items;
    const changes: [string, object, object][] = [
      ['area', { value: 'backup', expect: 'anna' }, { value: 'anna', expect: 'backup' }],
      ['due', { value: 'seks', expect: a!.due }, { value: a!.due, expect: 'seks' }],
      ['level', { value: 'bor', expect: a!.level }, { value: a!.level, expect: 'bor' }],
      ['included', { value: false, expect: true }, { value: true, expect: false }],
    ];
    for (const [field, there, back] of changes)
      for (const body of [there, back]) {
        if (!(await get()).report.read) expect((await markRead()).statusCode).toBe(200);
        const r = await put(a!.id, { field, ...body });
        expect(r.statusCode, `${field}: ${r.body}`).toBe(200);
        expect((await get()).report.read, field).toBeNull();
      }
    for (const value of [false, true]) {
      expect((await markRead()).statusCode).toBe(200);
      expect((await setReport({ field: 'tal', value, expect: !value })).statusCode).toBe(200);
      expect((await get()).report.read, 'section').toBeNull();
    }
  });

  it('approves the title and the action line only as the screen showed them', async () => {
    const [a] = (await get()).items;
    expect(
      (await put(a!.id, { field: 'title', value: 'Ansvar for IT', expect: a!.title })).statusCode,
    ).toBe(200);
    expect((await get()).items[0]!.status).toBe('utkast');
    const approve = (title: string, action: string) =>
      call('POST', `${base()}/items/${a!.id}/approve`, { expect: a!.comment, title, action });
    const stale = await approve(a!.title, a!.action);
    expect(stale.statusCode).toBe(409);
    expect((await approve('Ansvar for IT', 'ei anna line')).statusCode).toBe(409);
    expect((await get()).items[0]!.status).toBe('utkast');
    expect((await approve('Ansvar for IT', a!.action)).statusCode).toBe(200);
    expect((await get()).items[0]!.status).toBe('godkjend');
  });

  it('a comment a person changed is theirs, a draft of the portal is not', async () => {
    const [, b] = (await get()).items;
    expect(b!.from).toBe('eige');
    const drafted = await call('POST', `${base()}/items/${b!.id}/draft`, { expect: b!.comment });
    expect(drafted.statusCode, drafted.body).toBe(200);
    const mine = (await get()).items[1]!;
    expect(mine).toMatchObject({ from: 'mal', status: 'utkast' });
    expect(
      (
        await put(b!.id, {
          field: 'comment',
          value: `${mine.comment} Vi ringjer.`,
          expect: mine.comment,
        })
      ).statusCode,
    ).toBe(200);
    expect((await get()).items[1]!.from).toBe('eige');
  });

  it('an approval holds for the source as it said: another rating since makes a draft again', async () => {
    await approveAll();
    expect((await markRead()).statusCode).toBe(200);
    // The conversation reopened, the rating of N2 changed, finished again.
    await t.prisma.interviewAnswer.updateMany({
      where: { interview_id: talk, question_id: 'N2' },
      data: { rating: 'ivaretatt' },
    });
    const r = await get();
    expect(r.items[0]).toMatchObject({ status: 'utkast', stale: true });
    expect(r.items[1]).toMatchObject({ status: 'godkjend', stale: false });
    expect(r.report.read).toBeNull();
    const out = await call('POST', `${base()}/export`);
    expect(out.statusCode).toBe(409);
    expect(message(out)).toBe('PDF-en kan lagrast når alle kommentarane er skrivne og godkjende.');
    await approveAll();
    expect((await get()).items[0]).toMatchObject({ status: 'godkjend', stale: false });
  });

  it('another conclusion since makes a draft again; an approval from before that was checked holds', async () => {
    const answer = { interview_id: talk, question_id: 'N2' };
    const write = (action: string) =>
      t.prisma.interviewAnswer.updateMany({ where: answer, data: { action } });
    const status = async () => (await get()).items[0]!.status;
    const { action } = await t.prisma.interviewAnswer.findFirstOrThrow({ where: answer });
    expect(await status()).toBe('godkjend');
    await write('Peik ut ein annan ansvarleg.');
    expect((await get()).items[0]).toMatchObject({ status: 'utkast', stale: true });
    await approveAll();
    expect(await status()).toBe('godkjend');
    // Approved by an earlier release: marked with the title and the rating alone.
    const item = (await get()).items[0]!;
    const said = JSON.stringify(['interview', item.title_default, 'ivaretatt']);
    const approved_mark = createHash('sha256').update(said).digest('hex').slice(0, 32);
    await t.prisma.clientReportItem.update({ where: { id: item.id }, data: { approved_mark } });
    expect(await status()).toBe('godkjend');
    await write(action);
    expect(await status()).toBe('godkjend');
    await t.prisma.interviewAnswer.updateMany({ where: answer, data: { rating: 'manglar' } });
    expect(await status()).toBe('utkast');
    await t.prisma.interviewAnswer.updateMany({ where: answer, data: { rating: 'ivaretatt' } });
  });

  it('exports only the sheet that was read: a highlight taken away since refuses and takes the mark away', async () => {
    expect((await markRead()).statusCode).toBe(200);
    const second = (await get()).items[1]!;
    const rowBefore = await t.prisma.clientReportItem.findUniqueOrThrow({
      where: { id: second.id },
    });
    const gone = await call(
      'DELETE',
      `/api/admin/clients/${client}/highlights/${second.highlight}?confirm=${encodeURIComponent(rowBefore.updated_at.toISOString())}`,
    );
    expect(gone.statusCode, gone.body).toBeLessThan(300);
    expect((await get()).report.read).toBeNull();
    const out = await call('POST', `${base()}/export`);
    expect(out.statusCode).toBe(409);
    expect(message(out)).toBe(STALE_READ);
    const row = await t.prisma.clientReport.findUniqueOrThrow({ where: { client_id: client } });
    expect(row).toMatchObject({ read_at: null, read_by: null, read_mark: null, exported_at: null });
    // Read again, it prints.
    expect((await markRead()).statusCode).toBe(200);
    const done = await call('POST', `${base()}/export`);
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json<{ sheet: { print: boolean } }>().sheet.print).toBe(true);
  });

  it('a change of the portal’s words or of what the client gets is a new sheet: read it again', async () => {
    const sprak = (ordsett: string, kunde: string) =>
      call('PUT', '/api/admin/sprak', { ordsett, kunde });
    const source = (r: ReportView) => r.sheet.funn![0]!.blocks[0]!.source;
    const before = await get();
    expect(before.report.read).not.toBeNull();
    expect(source(before)).toBe('Samtale med leiinga · Må følgjast opp');
    // Other words: the sheet says them, its fingerprint is another, the mark no longer holds.
    expect((await sprak('farge', 'poeng')).statusCode).toBe(200);
    const farge = await get();
    expect(source(farge)).toBe('Samtale med leiinga · Raud');
    expect(farge.sheet.samandrag).toContain('1 punkt: raud.');
    expect(farge.report.mark).not.toBe(before.report.mark);
    expect(farge.report.read).toBeNull();
    // The export does not print it silently: refused, and the old mark is gone.
    const out = await call('POST', `${base()}/export`);
    expect(out.statusCode).toBe(409);
    expect(message(out)).toBe(STALE_READ);
    expect(
      (await t.prisma.clientReport.findUniqueOrThrow({ where: { client_id: client } })).read_mark,
    ).toBeNull();
    // Only what the client gets changes: still a new sheet to read.
    expect((await markRead()).statusCode).toBe(200);
    expect((await sprak('farge', 'ord')).statusCode).toBe(200);
    const ord = await get();
    expect(ord.sheet.sprak).toEqual({ ordsett: 'farge', kunde: 'ord' });
    expect(ord.report.read).toBeNull();
    // Read again, it prints in the words that were read.
    expect((await markRead()).statusCode).toBe(200);
    const done = await call('POST', `${base()}/export`);
    expect(done.statusCode, done.body).toBe(200);
    const printed = done.json<{ sheet: ReportView['sheet'] }>().sheet;
    expect(printed.sprak).toEqual({ ordsett: 'farge', kunde: 'ord' });
    expect(printed.funn![0]!.blocks[0]!.source).toBe('Samtale med leiinga · Raud');
  });

  it('a new month changes nothing in a report that was saved; a changed one gets the new month', async () => {
    const save = async () => {
      const r = await call('POST', `${base()}/export`, { confirm: (await get()).report.mark });
      expect(r.statusCode, r.body).toBe(200);
      return r.json<{ version: number; sheet: ReportView['sheet'] }>();
    };
    const waiting = async () =>
      (await call('GET', '/api/admin/clients/work/pending'))
        .json<{ kind: string; id: string }[]>()
        .some((r) => r.kind === 'report' && r.id === client);
    const sent = async (value: boolean) => {
      const { version, mark: seen } = (await get()).report;
      return (await call('PUT', `${base()}/sent`, { sent: value, version, seen })).statusCode;
    };
    const first = await save();
    const month = first.sheet.meta;
    const later = new Date();
    later.setMonth(later.getMonth() + 2, 10);
    vi.useFakeTimers({ toFake: ['Date'], now: later });
    const session = await t.store.create({
      oid: 'test:seminar-admin',
      name: 'Syntetisk admin',
      via: 'entra',
      expiresAt: new Date(later.getTime() + 3600_000),
    });
    const signed = t.app.getHttpAdapter().getInstance().signCookie(session.sid);
    call = caller(t.app, { '__Host-varde_session': signed });
    const r = await get();
    expect(r.report).toMatchObject({ version: first.version, read: { by: 'Syntetisk admin' } });
    expect(r.sheet.meta).toBe(`${month} · Utkast`);
    expect(await waiting()).toBe(true);
    expect(await sent(true)).toBe(200);
    expect((await get()).report.sent).not.toBeNull();
    expect(await waiting()).toBe(false);
    expect(await save()).toMatchObject({ version: first.version, sheet: { meta: month } });
    // Something on the sheet changes: a new version, with the month it is now.
    const [a] = r.items;
    const comment = `${a!.comment} Ny setning.`;
    expect(
      (await put(a!.id, { field: 'comment', value: comment, expect: a!.comment })).statusCode,
    ).toBe(200);
    expect((await get()).report).toMatchObject({ version: null, sent: null });
    await approveAll();
    expect((await markRead()).statusCode).toBe(200);
    const second = await save();
    expect(second.version).toBe(first.version + 1);
    expect(second.sheet.meta).not.toBe(month);
  });

  it('a deleted conversation takes its highlights and their items with it', async () => {
    expect(await t.prisma.clientHighlight.count({ where: { client_id: client } })).toBe(1);
    const deleted = await call('DELETE', `/api/admin/interviews/${talk}`);
    expect(deleted.statusCode, deleted.body).toBeLessThan(300);
    expect(await t.prisma.clientHighlight.count({ where: { client_id: client } })).toBe(0);
    expect(
      await t.prisma.clientReportItem.count({ where: { report: { client_id: client } } }),
    ).toBe(0);
    expect((await get()).items).toEqual([]);
  });
});
