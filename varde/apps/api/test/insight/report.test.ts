// 2.24 «Rapport» on Postgres: the report of a client with an item per highlight, a field saved against the
// value it replaces (409 with the current value on another screen's edit), «Skriv forslag» for a finding
// and a theme with the exact texts of the portal in both lengths and no number outside the released
// result, «Godkjenn», editing after approval (a draft again, the read-through mark gone), every refusal of
// the export and its AuditLog, the note «Til oss» never on the sheet, and a theme privacy hides that can be
// neither drafted nor included. The portal's words are «Handling» and the client gets points (2.29).
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RoundInsight } from '../../src/modules/reports/round-insight.js';
import { dashboardFixture, type DashboardFixture } from '../dashboard/fixture.js';
import { clients } from '../support/fixtures.js';
import { type Call, caller } from './support.js';
import { cleanReports, keepSprak, type ReportView, numbersIn } from './report-support.js';

let f: DashboardFixture;
let call: Call;
let other: Record<string, string>;
let daco: { id: string; slug: string; name: string };
let linkCreated: string | null = null;
let actionId: string | null = null;
let restoreSprak: () => Promise<void>;
const mark = `zzrapport${Date.now().toString(36)}`;

const block = async (round: string, slug: string) => {
  const c = await f.prisma.client.findUniqueOrThrow({ where: { slug } });
  const r = await f.app.get(RoundInsight).block(round, { id: c.id, slug });
  if (r.status !== 'ok') throw new Error(`no block for ${slug}`);
  return r.block;
};
const get = async (client = daco.id) => {
  const r = await call('GET', `/api/admin/clients/${client}/report`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json<ReportView>();
};
const base = (client = daco.id) => `/api/admin/clients/${client}/report`;
const put = (item: string, body: object, cookie?: Record<string, string>) =>
  call('PUT', `${base()}/items/${item}`, body, cookie);
const setReport = (body: object) => call('PUT', base(), body);
/** «Eg har lese gjennom», for the sheet as GET shows it now. */
const markRead = async () =>
  setReport({ field: 'read', value: true, expect: false, seen: (await get()).report.mark });
const approve = (item: string, expect: string) =>
  call('POST', `${base()}/items/${item}/approve`, { expect });
const draft = (item: string, expect: string) =>
  call('POST', `${base()}/items/${item}/draft`, { expect });
const exportIt = () => call('POST', `${base()}/export`);

const clean = () => cleanReports(f.prisma);

let theme: Awaited<ReturnType<typeof block>>['themes'][number];
let finding: Awaited<ReturnType<typeof block>>['findings'][number];

beforeAll(async () => {
  f = await dashboardFixture();
  await clean();
  call = caller(f.app, f.cookie);
  restoreSprak = await keepSprak(f.prisma);
  const sprak = await call('PUT', '/api/admin/sprak', { ordsett: 'handling', kunde: 'poeng' });
  expect(sprak.statusCode, sprak.body).toBe(200);
  const second = await f.store.create({
    oid: 'test:rapport-second',
    name: 'Andre admin',
    via: 'entra',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  other = { '__Host-varde_session': f.app.getHttpAdapter().getInstance().signCookie(second.sid) };
  daco = await f.prisma.client.findUniqueOrThrow({
    where: { slug: 'daco' },
    select: { id: true, slug: true, name: true },
  });
  const b = await block(f.tryggleik, 'daco');
  theme = b.themes.find((t) => t.zone !== null)!;
  finding = b.findings[0]!;
  // The finding's rule linked to a catalogue action, so «Utfyllande» has a description to add.
  const linked = await f.prisma.findingRuleAction.findUnique({ where: { rule_key: finding.key } });
  if (!linked) {
    const a = await f.prisma.action.create({
      data: {
        name: `Passordhaldar ${mark}`,
        description: 'Ein passordhaldar lagar og hugsar eit eige passord for kvar teneste.',
        seminar_topic: 'Passord og innlogging',
        created_by: 'test',
      },
    });
    actionId = a.id;
    await f.prisma.findingRuleAction.create({
      data: { rule_key: finding.key, action_id: a.id, linked_by: 'test' },
    });
    linkCreated = finding.key;
  }
  for (const body of [
    { kind: 'theme', ref: { round: f.tryggleik, theme: theme.id } },
    { kind: 'finding', ref: { finding: finding.id } },
  ]) {
    const r = await call('POST', `/api/admin/clients/${daco.id}/highlights`, body);
    expect(r.statusCode, r.body).toBe(201);
  }
}, 180_000);

afterAll(async () => {
  await clean();
  await restoreSprak();
  if (linkCreated) await f.prisma.findingRuleAction.delete({ where: { rule_key: linkCreated } });
  if (actionId) await f.prisma.action.delete({ where: { id: actionId } });
  await f.close();
});

const itemOf = (r: ReportView, kind: string) => r.items.find((i) => i.kind === kind)!;
/** A zone in the words of «Handling» (Gul and Oransje are one word), and points 0–100. */
const WORD = ['I orden', 'Bør rettast', 'Bør rettast', 'Må følgjast opp'];
const poeng = (mean: number) => Math.round(100 * (1 - mean / 3));
/** The concept's zone sentences (after `TEMA`), and the red one new in 2.24. */
const THEME_TEXT = [
  [
    'Vanane er gode, og vi tilrår ingen nye tiltak no. Dette er i orden.',
    'Vi måler på nytt i neste runde.',
  ],
  [
    'Det meste fungerer, men nokre vanar bør strammast inn. Vi tilrår å ta det opp på neste personalmøte.',
    'Vardahei IT kan stille med eit kort opplegg.',
  ],
  [
    'Her er det tydeleg rom for betring, og vi tilrår konkrete tiltak dei neste tre månadene.',
    'Sjå dei enkelte funna for kva vi føreslår.',
  ],
  [
    'Her er risikoen høg, og vi tilrår å setje i gang tiltak så snart som mogleg.',
    'Vardahei IT kan hjelpe med å velje kva som bør gjerast først.',
  ],
];

describe('the report of a client (2.24)', () => {
  it('has an item for every highlight and composes the sheet of the ticked sections', async () => {
    const r = await get();
    expect(r.client).toEqual({ id: daco.id, name: daco.name });
    expect(r.items).toHaveLength(2);
    expect(r.report.sections).toEqual({
      samandrag: true,
      tal: true,
      endring: true,
      tiltak: true,
      funn: true,
      bra: true,
      uvisst: true,
      vidare: true,
      grunnlag: true,
    });
    // The first report of a client: nothing to compare with, and nothing says so on the sheet.
    expect(r.report).toMatchObject({ number: 1, has: { endring: false, uvisst: false } });
    expect(r.sheet).not.toHaveProperty('endring');
    expect(r.report.read).toBeNull();
    for (const i of r.items) {
      expect(i).toMatchObject({ included: true, available: true, status: 'tom' });
      expect(i.title).toBe(i.title_default);
      expect(i.due).toBe({ kritisk: 'no', bor: 'tre', ok: null }[i.level]);
    }
    expect(itemOf(r, 'finding').title).toBe(`${finding.tal} ${finding.text}`);
    // The words for the client say where a finding belongs (2.41).
    expect(itemOf(r, 'finding').area).toBe(finding.client.area);
    expect(r.sheet.title).toBe(`IT-status for ${daco.name}`);
    expect(r.sheet.meta).toMatch(
      new RegExp(`^${daco.name} · [A-ZÆØÅ][a-zæøå]+ 20\\d\\d · Utkast$`),
    );
    expect(r.sheet.samandrag).toMatch(/^Rapporten byggjer på svar frå \d+ tilsette\. /);
    expect(r.sheet.tal).not.toBeNull();
    expect(r.sheet.grunnlag).toContain('blant dei tilsette');
    expect(r.sheet.grunnlag).toContain('Grupper under tre personar er ikkje med.');
    // No comment yet: every block says so.
    const blocks = [...(r.sheet.funn ?? []).flatMap((g) => g.blocks), ...(r.sheet.bra ?? [])];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b.comment).toBeNull();
    // A second read makes no second item.
    expect((await get()).items.map((i) => i.id)).toEqual(r.items.map((i) => i.id));
    expect((await call('GET', base(), undefined, {})).statusCode).toBe(401);
  });

  it('saves a field against the value it replaces; another screen gets 409 with the current value', async () => {
    const item = itemOf(await get(), 'finding');
    if (item.area !== 'anna')
      await put(item.id, { field: 'area', value: 'anna', expect: item.area });
    const saved = await put(item.id, { field: 'area', value: 'innlogging', expect: 'anna' });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ value: 'innlogging', rev: (await get()).report.rev });
    const stale = await put(item.id, { field: 'area', value: 'nett', expect: 'anna' }, other);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ current: 'innlogging', updated_by: 'Syntetisk admin' });
    expect(stale.json<{ message: string }>().message).toBe(
      'Syntetisk admin har endra dette feltet sidan du opna det.',
    );
    // A comment typed by hand is a draft of origin «eige»; emptied, it is missing again.
    expect(
      (await put(item.id, { field: 'comment', value: 'Eigen tekst.', expect: '' })).statusCode,
    ).toBe(200);
    expect(itemOf(await get(), 'finding')).toMatchObject({ status: 'utkast', from: 'eige' });
    expect(
      (await put(item.id, { field: 'comment', value: '', expect: 'Eigen tekst.' })).statusCode,
    ).toBe(200);
    expect(itemOf(await get(), 'finding').status).toBe('tom');
    // A title of its own, then the source's own title again: no override is kept.
    const title = item.title_default!;
    expect(
      (await put(item.id, { field: 'title', value: 'Passord på fleire tenester', expect: title }))
        .statusCode,
    ).toBe(200);
    expect(itemOf(await get(), 'finding').title).toBe('Passord på fleire tenester');
    expect(
      (await put(item.id, { field: 'title', value: title, expect: 'Passord på fleire tenester' }))
        .statusCode,
    ).toBe(200);
    expect(
      (await f.prisma.clientReportItem.findUniqueOrThrow({ where: { id: item.id } })).title,
    ).toBeNull();
    // The level is the highlight's.
    const level = item.level;
    const to = level === 'kritisk' ? 'bor' : 'kritisk';
    expect((await put(item.id, { field: 'level', value: to, expect: level })).statusCode).toBe(200);
    expect(
      (await f.prisma.clientHighlight.findFirstOrThrow({ where: { id: item.highlight } })).level,
    ).toBe(to);
    expect((await put(item.id, { field: 'level', value: level, expect: to })).statusCode).toBe(200);
    // Refused: an area without a name, a title over two lines, a foreign field, another client's item.
    expect(
      (await put(item.id, { field: 'area', value: ' ', expect: 'innlogging' })).statusCode,
    ).toBe(400);
    expect((await put(item.id, { field: 'title', value: 'a\nb', expect: title })).statusCode).toBe(
      400,
    );
    expect((await put(item.id, { field: 'rev', value: 1, expect: 0 })).statusCode).toBe(400);
    const foreign = await f.prisma.client.findFirstOrThrow({
      where: { slug: { not: 'daco' }, kind: 'client' },
    });
    expect(
      (
        await call('PUT', `${base(foreign.id)}/items/${item.id}`, {
          field: 'area',
          value: 'nett',
          expect: 'innlogging',
        })
      ).statusCode,
    ).toBe(404);
    expect((await setReport({ field: 'tone', value: 'lang', expect: 'lang' })).statusCode).toBe(
      409,
    );
  });

  it('drafts a finding and a theme from the portal’s own texts, in both lengths, with no number outside the released result', async () => {
    const r = await get();
    const fi = itemOf(r, 'finding');
    const th = itemOf(r, 'theme');
    const link = await f.prisma.findingRuleAction.findUniqueOrThrow({
      where: { rule_key: finding.key },
      include: { action: true },
    });
    // The item's title is the finding's own sentence, so the comment starts at what it means (09.12, 2.41).
    const short = finding.client.why;
    expect(short).not.toBe('');
    const d1 = await draft(fi.id, '');
    expect(d1.statusCode, d1.body).toBe(200);
    expect(d1.json()).toMatchObject({ comment: short, status: 'utkast', length: 'kort' });
    const key = (finding.key.split('.').at(-1) ?? '').toUpperCase();
    expect(d1.json()).toMatchObject({
      action: finding.client.action,
      note: `${finding.action} · Funn-regel ${key} · Seminartema: «${link.action.seminar_topic}»`,
    });
    // «Skriv på nytt» turns the length round: the catalogue action's description is added.
    const d2 = await draft(fi.id, short);
    expect(d2.json()).toMatchObject({
      comment: `${short} ${link.action.description}`,
      length: 'lang',
    });
    expect((await draft(fi.id, short)).statusCode).toBe(409);
    expect(itemOf(await get(), 'finding')).toMatchObject({ from: 'mal', status: 'utkast' });

    const z = theme.zone!;
    const s = `På området «${theme.label}» er vurderinga «${WORD[z]}», med ${poeng(theme.mean!)} av 100 poeng.`;
    expect(th.title).toBe(`${theme.label}: ${WORD[z]!.toLowerCase()}`);
    const t1 = (await draft(th.id, '')).json<{ comment: string; action: string; note: string }>();
    expect(t1.comment).toBe(`${s} ${THEME_TEXT[z]![0]}`);
    expect(t1.note).toBe('Henta frå publiserte samla tal. Ingen svar per person.');
    expect(t1.action).toBe(
      th.level === 'ok'
        ? ''
        : z >= 2
          ? `Lag ein tiltaksplan for «${theme.label}» saman med Vardahei IT.`
          : `Ta opp «${theme.label}» på neste personalmøte.`,
    );
    const t2 = (await draft(th.id, t1.comment)).json<{ comment: string }>();
    expect(t2.comment).toBe(`${s} ${THEME_TEXT[z]![0]} ${THEME_TEXT[z]![1]}`);

    // Every number of a draft is a number of the released result (or of the template's own texts).
    const allowed = new Set(
      numbersIn(
        [
          finding.tal,
          finding.text,
          finding.client.why,
          link.action.description,
          theme.label,
          String(poeng(theme.mean!)),
          '100',
        ].join(' '),
      ),
    );
    for (const text of [
      d1.json<{ comment: string }>().comment,
      d2.json<{ comment: string }>().comment,
      t1.comment,
      t2.comment,
    ])
      for (const n of numbersIn(text)) expect(allowed, `${n} in «${text}»`).toContain(n);
    // The draft is no approval, and the screen sees it as the server wrote it.
    const after = await get();
    expect(itemOf(after, 'theme')).toMatchObject({ status: 'utkast', comment: t2.comment });
    const audit = await f.prisma.auditLog.findMany({
      where: { what: 'insight.report.draft', target: `client:${daco.id}` },
    });
    expect(audit).toHaveLength(4);
    for (const a of audit)
      expect(Object.keys(a.details as object).sort()).toEqual(['items', 'report']);
  });

  it('approves; editing the comment, the title or the action line after approval makes a draft again and takes the read-through mark away', async () => {
    const edits = [
      ['comment', (i: ReportView['items'][number]) => i.comment, (v: string) => `${v} Endra.`],
      ['title', (i: ReportView['items'][number]) => i.title, (v: string) => `${v} (endra)`],
      ['action', (i: ReportView['items'][number]) => i.action, (v: string) => `${v} Snart.`],
    ] as const;
    for (const [field, now, next] of edits) {
      for (const i of (await get()).items)
        if (i.status !== 'godkjend') expect((await approve(i.id, i.comment)).statusCode).toBe(200);
      expect((await markRead()).statusCode).toBe(200);
      const r = await get();
      expect(r.report.read).toMatchObject({ by: 'Syntetisk admin' });
      const i = itemOf(r, 'finding');
      expect(i.status).toBe('godkjend');
      expect(i.approved).toMatchObject({ by: 'Syntetisk admin' });
      const v = now(i);
      expect((await put(i.id, { field, value: next(v), expect: v })).statusCode, field).toBe(200);
      const after = await get();
      expect(itemOf(after, 'finding'), field).toMatchObject({ status: 'utkast', approved: null });
      expect(after.report.read, field).toBeNull();
    }
    // The note is for us: it is not on the sheet, so approval and read-through stay.
    for (const i of (await get()).items)
      if (i.status !== 'godkjend') expect((await approve(i.id, i.comment)).statusCode).toBe(200);
    expect((await markRead()).statusCode).toBe(200);
    const i = itemOf(await get(), 'finding');
    expect(
      (await put(i.id, { field: 'note', value: `${i.note} Ring først.`, expect: i.note }))
        .statusCode,
    ).toBe(200);
    const kept = await get();
    expect(itemOf(kept, 'finding').status).toBe('godkjend');
    expect(kept.report.read).not.toBeNull();
    // Approving a stale comment, or an empty one, is refused.
    expect((await approve(i.id, 'noko anna')).statusCode).toBe(409);
    const logged = await f.prisma.auditLog.findMany({
      where: { what: 'insight.report.approve', target: `client:${daco.id}` },
    });
    expect(logged.length).toBeGreaterThanOrEqual(4);
    for (const a of logged)
      expect(Object.keys(a.details as object).sort()).toEqual(['highlight', 'item', 'report']);
  });

  it('keeps the order somebody puts the points in, and takes the read-through mark away (2.42)', async () => {
    const ids = async () => (await get()).items.map((i) => i.id);
    const order = (items: string[], cookie?: Record<string, string>) =>
      call('PUT', `${base()}/order`, { items }, cookie);
    const [a, b] = await ids();
    expect((await get()).report.read).not.toBeNull();
    expect((await order([b!, a!])).statusCode).toBe(200);
    expect(await ids()).toEqual([b, a]);
    expect((await get()).report.read).toBeNull();
    // One that is not named keeps its place after those that are.
    expect((await order([a!])).statusCode).toBe(200);
    expect(await ids()).toEqual([a, b]);
    expect((await order([a!, a!])).statusCode).toBe(409);
    expect((await order([randomUUID()])).statusCode).toBe(409);
    expect((await order([])).statusCode).toBe(400);
    expect((await order([a!], {})).statusCode).toBe(401);
    expect(await ids()).toEqual([a, b]);
    expect((await markRead()).statusCode).toBe(200);
  });

  it('the export refuses each missing step on the server, then stamps it and logs ids and counts', async () => {
    const r0 = await get();
    const fi = itemOf(r0, 'finding');
    const th = itemOf(r0, 'theme');
    const message = async () => (await exportIt()).json<{ message: string }>().message;
    // Nothing in the report.
    expect((await put(fi.id, { field: 'included', value: false, expect: true })).statusCode).toBe(
      200,
    );
    expect((await put(th.id, { field: 'included', value: false, expect: true })).statusCode).toBe(
      200,
    );
    expect((await exportIt()).statusCode).toBe(409);
    expect(await message()).toBe('Ingen funn er med i rapporten enno.');
    // 2.29: nothing to mark as sent before it is saved as PDF.
    expect(
      (await call('PUT', `${base()}/sent`, { sent: true, version: 1, seen: '0'.repeat(32) }))
        .statusCode,
    ).toBe(409);
    expect((await markRead()).statusCode).toBe(409);
    expect((await put(fi.id, { field: 'included', value: true, expect: false })).statusCode).toBe(
      200,
    );
    expect((await put(th.id, { field: 'included', value: true, expect: false })).statusCode).toBe(
      200,
    );
    // A comment missing.
    const c = itemOf(await get(), 'theme').comment;
    expect((await put(th.id, { field: 'comment', value: '', expect: c })).statusCode).toBe(200);
    expect((await exportIt()).statusCode).toBe(409);
    expect(await message()).toBe(
      'PDF-en kan lagrast når alle kommentarane er skrivne og godkjende.',
    );
    // A draft not approved.
    expect((await put(th.id, { field: 'comment', value: c, expect: '' })).statusCode).toBe(200);
    expect(await message()).toBe(
      'PDF-en kan lagrast når alle kommentarane er skrivne og godkjende.',
    );
    expect((await markRead()).statusCode).toBe(409);
    // Approved, not read through.
    expect((await approve(th.id, c)).statusCode).toBe(200);
    expect(await message()).toBe('Hak av at du har lese gjennom, så kan du lagre.');
    expect((await markRead()).statusCode).toBe(200);
    const before = await f.prisma.auditLog.count({ where: { what: 'insight.report.export' } });
    const done = await exportIt();
    expect(done.statusCode, done.body).toBe(200);
    const unconfirmed = (await get()).report;
    expect(unconfirmed.exported).toBeNull();
    expect(unconfirmed.history).toHaveLength(0);
    expect(done.json()).toMatchObject({ version: null, exported_at: null });
    const confirm = done.json<{ mark: string }>().mark;
    expect((await call('POST', `${base()}/export`, { confirm: '0'.repeat(32) })).statusCode).toBe(
      409,
    );
    expect((await call('POST', `${base()}/export`, { confirm })).statusCode).toBe(200);
    const sheet = done.json<{ sheet: ReportView['sheet'] }>().sheet;
    expect(sheet.print).toBe(true);
    expect(sheet.meta).not.toContain('Utkast');
    const blocks = [...(sheet.funn ?? []).flatMap((g) => g.blocks), ...(sheet.bra ?? [])];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b).toMatchObject({ draft: false });
    for (const b of blocks) expect(b.comment).not.toBeNull();
    const logs = await f.prisma.auditLog.findMany({
      where: { what: 'insight.report.export' },
      orderBy: { at: 'desc' },
    });
    expect(logs).toHaveLength(before + 1);
    expect(logs[0]!.target).toBe(`client:${daco.id}`);
    const details = logs[0]!.details as Record<string, unknown>;
    expect(Object.keys(details).sort()).toEqual(['items', 'report', 'rev', 'version']);
    expect(details.items).toBe(2);
    expect(JSON.stringify(logs[0])).not.toContain(c);
    expect((await get()).report.exported).toMatchObject({ by: 'Syntetisk admin' });
  });

  it('«Merk som sendt» after the export; «Angre» takes it back; both in AuditLog (2.29)', async () => {
    const sent = (body: unknown) => call('PUT', `${base()}/sent`, body);
    expect((await sent({ sent: 'ja' })).statusCode).toBe(400);
    expect((await sent({ sent: true })).statusCode).toBe(400);
    const version = (await get()).report.version!;
    expect(version).toBeGreaterThan(0);
    const waiting = async () => {
      const res = await call('GET', '/api/admin/clients/work/pending');
      expect(res.statusCode).toBe(200);
      return res
        .json<{ kind: string; id: string }[]>()
        .some((r) => r.kind === 'report' && r.id === daco.id);
    };
    expect(await waiting()).toBe(true);
    const seen = (await get()).report.mark;
    expect((await sent({ sent: true, version, seen: '0'.repeat(32) })).statusCode).toBe(409);
    const res = await sent({ sent: true, version, seen });
    expect(res.statusCode, res.body).toBe(200);
    expect((await get()).report.sent).toMatchObject({ by: 'Syntetisk admin' });
    expect(await waiting()).toBe(false);
    expect((await sent({ sent: false, version, seen })).statusCode).toBe(200);
    expect((await get()).report.sent).toBeNull();
    expect((await sent({ sent: false, version, seen })).statusCode).toBe(200);
    const whats = (
      await f.prisma.auditLog.findMany({
        where: { what: { startsWith: 'insight.report.' }, target: `client:${daco.id}` },
      })
    ).map((l) => l.what);
    expect(whats.filter((w) => w.endsWith('sent')).sort()).toEqual([
      'insight.report.sent',
      'insight.report.unsent',
    ]);
  });

  it('never puts the note «Til oss» on the sheet: not in the view, not in the export', async () => {
    const secret = `ZZTILOSS-${mark}`;
    const r = await get();
    for (const i of r.items)
      expect((await put(i.id, { field: 'note', value: secret, expect: i.note })).statusCode).toBe(
        200,
      );
    const again = await get();
    expect(JSON.stringify(again.items)).toContain(secret);
    expect(JSON.stringify(again.sheet)).not.toContain(secret);
    const out = await exportIt();
    expect(out.statusCode, out.body).toBe(200);
    expect(out.body).not.toContain(secret);
    const audit = await f.prisma.auditLog.findMany({ where: { target: `client:${daco.id}` } });
    expect(JSON.stringify(audit)).not.toContain(secret);
  });

  it('binds manual delivery to a verified export and keeps the sheet that was sent', async () => {
    const first = (await get()).report;
    const version = first.version!;
    const sent = (value: boolean) =>
      call('PUT', `${base()}/sent`, { sent: value, version, seen: first.mark });
    expect((await sent(true)).statusCode).toBe(200);
    const save = (confirm: string) => call('POST', `${base()}/export`, { confirm });
    const reprint = await save(first.mark);
    expect(reprint.json()).toMatchObject({ version });
    expect((await get()).report.sent).toBeTruthy();
    const previous = first.sections['grunnlag']!;
    const section = await setReport({ field: 'grunnlag', expect: previous, value: !previous });
    expect(section.statusCode).toBe(200);
    expect((await sent(true)).statusCode).toBe(409);
    const changed = (await get()).report;
    expect(section.json()).toEqual({ value: !previous, rev: changed.rev });
    expect(changed.rev).toBeGreaterThan(first.rev);
    expect(changed).toMatchObject({ version: null, exported: null, sent: null });
    expect(changed.parts['grunnlag']).not.toBe(changed.history[0]!.parts['grunnlag']);
    expect((await markRead()).statusCode).toBe(200);
    const duplicates = await Promise.all([save(changed.mark), save(changed.mark)]);
    for (const d of duplicates) expect(d.json()).toMatchObject({ version: version + 1 });
    expect((await sent(false)).statusCode).toBe(409);
    expect((await sent(true)).statusCode).toBe(409);
    const newest = (await get()).report;
    expect(newest.sent).toBeNull();
    expect(newest.history[1]?.sent).toBeTruthy();
    expect(JSON.stringify(newest.history)).not.toContain('ZZTILOSS-');
    const versions = await f.prisma.clientReportExport.findMany({
      where: { report_id: newest.id },
      orderBy: { version: 'asc' },
    });
    // The sheet is kept of what was sent and of the last one (24.12), and never the note «Til oss».
    expect(versions.map((v) => v.sheet !== null)).toEqual(
      versions.map((v, i) => v.sent_at !== null || i === versions.length - 1),
    );
    expect(JSON.stringify(versions)).not.toContain('ZZTILOSS-');
    expect(versions).toHaveLength(newest.history.length);
    for (const v of versions) {
      for (const part of Object.values(v.parts as Record<string, unknown>))
        if (part !== null) expect(part).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(
      (await setReport({ field: 'grunnlag', expect: !previous, value: previous })).statusCode,
    ).toBe(200);
    expect((await markRead()).statusCode).toBe(200);
    expect((await save(first.mark)).statusCode).toBe(200);
  });

  it('keeps delivery of an earlier revision separate after an edit', async () => {
    const before = await get();
    const seen = before.report.mark;
    const send = () =>
      call('PUT', `${base()}/sent`, { sent: true, version: before.report.version, seen });
    expect((await send()).statusCode).toBe(200);
    const delivered = (await get()).report.sent;
    expect(delivered).not.toBeNull();
    const row = itemOf(before, 'finding');
    expect(
      (await put(row.id, { field: 'action', value: 'Avtal eit nytt møte.', expect: row.action }))
        .statusCode,
    ).toBe(200);
    expect((await get()).report).toMatchObject({
      sent: null,
      exported: null,
      previous_sent_at: delivered!.at,
    });
    expect((await send()).statusCode).toBe(409);
  });

  it('«Skriv forslag til alle» fills only the empty included items and leaves a written one', async () => {
    const r = await get();
    const fi = itemOf(r, 'finding');
    const th = itemOf(r, 'theme');
    expect((await put(fi.id, { field: 'comment', value: '', expect: fi.comment })).statusCode).toBe(
      200,
    );
    expect(
      (await put(th.id, { field: 'comment', value: 'Skrive for hand.', expect: th.comment }))
        .statusCode,
    ).toBe(200);
    const all = await call('POST', `${base()}/draft`);
    expect(all.statusCode, all.body).toBe(200);
    expect(all.json()).toEqual({ written: 1 });
    const after = await get();
    expect(itemOf(after, 'theme').comment).toBe('Skrive for hand.');
    expect(itemOf(after, 'finding')).toMatchObject({ status: 'utkast', from: 'mal' });
    expect((await call('POST', `${base()}/draft`)).json()).toEqual({ written: 0 });
  });

  it('a theme privacy hides can be neither drafted nor included, and is never on the sheet', async () => {
    let client: { id: string; slug: string } | null = null;
    let hidden: { id: string; label: string } | null = null;
    for (const c of clients()) {
      const b = await block(f.tryggleik, c.slug).catch(() => null);
      const h = b?.themes.find((t) => t.zone === null);
      if (!b || !h) continue;
      client = await f.prisma.client.findUniqueOrThrow({ where: { slug: c.slug } });
      hidden = h;
      break;
    }
    expect(hidden).not.toBeNull();
    // The API never marks it (2.23); a row put in by hand stands for a theme hidden after a new release.
    await f.prisma.clientHighlight.create({
      data: {
        client_id: client!.id,
        kind: 'theme',
        source: `${f.tryggleik}:${hidden!.id}`,
        ref: { round: f.tryggleik, theme: hidden!.id },
        level: 'bor',
        created_by: 'test',
      },
    });
    const r = await get(client!.id);
    const item = r.items.find((i) => i.kind === 'theme')!;
    expect(item).toMatchObject({ available: false, title_default: null });
    expect(JSON.stringify(r.sheet)).not.toContain(hidden!.label);
    expect(r.sheet.samandrag).toBe('Ingen funn er med i rapporten enno.');
    const p = (body: object) => call('PUT', `${base(client!.id)}/items/${item.id}`, body);
    expect((await p({ field: 'included', value: false, expect: true })).statusCode).toBe(200);
    expect((await p({ field: 'included', value: true, expect: false })).statusCode).toBe(400);
    const d = await call('POST', `${base(client!.id)}/items/${item.id}/draft`, { expect: '' });
    expect(d.statusCode).toBe(400);
    expect(d.json<{ message: string }>().message).toBe(
      'Temaet er skjult: færre enn 3 svar. Det kan ikkje takast med.',
    );
    expect((await call('POST', `${base(client!.id)}/draft`)).json()).toEqual({ written: 0 });
    expect((await call('POST', `${base(client!.id)}/export`)).statusCode).toBe(409);
  });

  it('«Innsikt» knows which highlight has a comment, so taking it away can ask first', async () => {
    const v = (await call('GET', `/api/admin/clients/${daco.id}/insight`)).json<{
      highlights: { kind: string; has_comment: boolean }[];
    }>();
    expect(v.highlights.map((h) => [h.kind, h.has_comment]).sort()).toEqual([
      ['finding', true],
      ['theme', true],
    ]);
    // Taking a highlight away takes its item along.
    const item = itemOf(await get(), 'theme');
    const path = `/api/admin/clients/${daco.id}/highlights/${item.highlight}`;
    expect((await call('DELETE', path)).statusCode).toBe(409);
    const row = await f.prisma.clientReportItem.findUniqueOrThrow({ where: { id: item.id } });
    await call('DELETE', path + '?confirm=' + encodeURIComponent(row.updated_at.toISOString()));
    expect(await f.prisma.clientReportItem.count({ where: { id: item.id } })).toBe(0);
    expect((await get()).items).toHaveLength(1);
  });
});
