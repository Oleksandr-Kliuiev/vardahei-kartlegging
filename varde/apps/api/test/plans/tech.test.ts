// «Teknisk» (2.30) through the real app: the draft and its versions, a report read from the bank, the lock of
// a done review, and the way of a finding into the client report and out of it again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ReportView } from '../insight/report-support.js';
import { word } from '../insight/document-files.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { today } from '../../src/modules/plans/tech-input.js';
import { cleanPlans, doneReview, tech, type TechView } from './plans-support.js';

let t: SeminarApp, a: string, b: string;
beforeAll(async () => {
  t = await seminarApp();
  const clients = await makeClients(t);
  a = clients[0]!.id;
  b = clients[1]!.id;
}, 120_000);
afterAll(async () => {
  await cleanPlans(t, [a, b]);
  await t.close();
});
const view = async (client: string, id: string) =>
  (await t.call('GET', tech(client, `/${id}`))).json<TechView>();

describe('a review', () => {
  it('needs an admin session, the own origin and a client that exists', async () => {
    expect((await t.call('GET', tech(a), undefined, { cookie: '' })).statusCode).toBe(401);
    expect(
      (await t.call('POST', tech(a), { name: 'X' }, { origin: 'https://other.test' })).statusCode,
    ).toBe(403);
    expect((await t.call('GET', tech('00000000-0000-4000-8000-000000000000'))).statusCode).toBe(
      404,
    );
    for (const body of [
      {},
      { name: ' ' },
      { name: 'X', held_on: '2026-02-31' },
      { name: 'X', x: 1 },
    ])
      expect((await t.call('POST', tech(a), body)).statusCode, JSON.stringify(body)).toBe(400);
  });

  it('is saved by field against what the field said, and is unknown to another client', async () => {
    const { id } = (await t.call('POST', tech(a), { name: 'Første' })).json<{ id: string }>();
    const before = await view(a, id);
    // No list was asked for: none is given, and none is missed.
    expect(before).toMatchObject({ status: 'draft', held_on: null, rows: [], points: [] });
    const save = (body: object) => t.call('PUT', tech(a, `/${id}`), body);
    const list = (content: string, expect: string) =>
      t.call('PUT', tech(a, `/${id}/list`), { content, expect });
    expect(
      (await list('# Nett\nGjestenettet er skilt\n# Kasse\nKassa har eige nett', '')).statusCode,
    ).toBe(200);
    const [guest, till] = (await view(a, id)).points;
    const first = await save({
      points: { [guest!.id]: 'avvik' },
      summary: ' A ',
      expect: { summary: '' },
    });
    expect(first.statusCode, first.body).toBe(200);
    // The other screen saw the text before that: nothing of it is written, and it is told what is there.
    const late = await save({ summary: 'B', expect: { summary: '' } });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({ field: 'summary', current: 'A' });
    expect(late.json<{ message: string }>().message).toContain('Syntetisk admin');
    // Another point answered from there is no conflict, and takes nothing away.
    expect((await save({ points: { [till!.id]: 'ok' } })).statusCode).toBe(200);
    const now = await view(a, id);
    expect(now.summary).toBe('A');
    expect(now.points.map((p) => p.state)).toEqual(['avvik', 'ok']);
    expect(now.checks).toEqual({ ok: 1, avvik: 1, ukjent: 0, total: 2 });
    // The list is rewritten in the middle of the work: an answer stays with its words, and what looks
    // reworded is told, never decided.
    const text =
      '# Nett\nGjestenettet er skilt frå kontoret\nWi-Fi har WPA3\n# Kasse\nKassa har eige nett';
    expect((await list(text, 'noko anna')).json()).toMatchObject({
      field: 'list',
      current: now.list,
    });
    expect((await list(text, now.list)).json()).toMatchObject({
      points: 3,
      reworded: [{ was: 'Gjestenettet er skilt', state: 'avvik' }],
    });
    expect((await view(a, id)).points.map((p) => [p.text, p.state])).toEqual([
      ['Gjestenettet er skilt frå kontoret', null],
      ['Wi-Fi har WPA3', null],
      ['Kassa har eige nett', 'ok'],
    ]);
    // A point that was taken out meanwhile cannot be answered.
    expect((await list('Berre dette', (await view(a, id)).list)).statusCode).toBe(200);
    expect((await save({ points: { [till!.id]: 'ok' } })).statusCode).toBe(409);
    for (const bad of [
      { points: { ukjend: 'ok' } },
      { points: { [till!.id]: 'kanskje' } },
      { summary: 'C' },
      { status: 'done' },
    ])
      expect((await save(bad)).statusCode, JSON.stringify(bad)).toBe(400);
    expect((await t.call('GET', tech(b, `/${id}`))).statusCode).toBe(404);
    expect((await t.call('GET', tech(b))).json()).toEqual([]);
    // Nothing has to be filled in before it is done; a missing day is today.
    const { version: open } = await view(a, id);
    expect((await t.call('POST', tech(a, `/${id}/done`), { version: open })).statusCode).toBe(200);
    const { version, held_on } = await view(a, id);
    expect(held_on).toBe(today());
    const gone = await t.call('DELETE', tech(a, `/${id}?version=${before.version}`));
    expect(gone.statusCode).toBe(409);
    expect((await t.call('DELETE', tech(a, `/${id}?version=${version}`))).statusCode).toBe(200);
  });

  it('is read from a report in the bank as a draft, and only from the client’s own', async () => {
    const p = (s: string) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
    const table = [
      ['#', 'Prioritet', 'Funn', 'Tilråding'],
      ['1', 'Høg', 'Eitt flatt nett: alt ligg saman.', 'Del nettet.'],
      ['2', 'Låg', 'SNMP «public» på skrivaren.', 'Byt namnet.'],
    ]
      .map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`)
      .join('');
    const file = await word(
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p('8. Funn og tilrådingar')}<w:tbl>${table}</w:tbl></w:body></w:document>`,
    );
    const sent = await t.call(
      'POST',
      `/api/admin/clients/${a}/documents`,
      Buffer.concat([Buffer.from('{"name":"Rapport.docx"}\n'), file]),
      { 'content-type': 'application/vnd.varde.document' },
    );
    expect(sent.statusCode, sent.body).toBe(201);
    const document = sent.json<{ id: string }>().id;
    const made = await t.call('POST', tech(a), { name: 'Frå rapport', document });
    expect(made.json()).toMatchObject({ read: { findings: 2, steps: 0, unsure: 0 } });
    const r = await view(a, made.json<{ id: string }>().id);
    expect(r).toMatchObject({ status: 'draft', document: { id: document, name: 'Rapport.docx' } });
    expect(r.rows.map((f) => [f.priority, f.title, f.advice])).toEqual([
      ['hog', 'Eitt flatt nett', 'Del nettet.'],
      ['lag', 'SNMP «public» på skrivaren', 'Byt namnet.'],
    ]);
    // Nothing is said about the control points: a report that does not mention one proves nothing.
    expect(r.points).toEqual([]);
    expect((await t.call('POST', tech(b), { name: 'X', document })).statusCode).toBe(404);
    // The text of a PDF has lost its columns: half a table of findings is refused, not read.
    const scan = await t.prisma.clientDocument.create({
      data: {
        client_id: a,
        name: 'Rapport.pdf',
        format: 'pdf',
        bytes: Buffer.from('x'),
        size: 1,
        digest: 'pdf',
        text: 'Funn · Kvar · Risiko',
        created_by: 'test',
      },
    });
    const pdf = await t.call('POST', tech(a), { name: 'X', document: scan.id });
    expect(pdf.statusCode).toBe(400);
    expect(pdf.json<{ message: string }>().message).toContain('Word');
    // The review is Vardahei's own work and stays when the file goes.
    expect(
      (await t.call('DELETE', `/api/admin/clients/${a}/documents/${document}`)).statusCode,
    ).toBe(200);
    expect(await view(a, r.id)).toMatchObject({ document: null, rows: [{}, {}] });
  });
});

describe('the way of a finding into the client report', () => {
  const report = async () =>
    (await t.call('GET', `/api/admin/clients/${a}/report`)).json<ReportView>();

  it('goes in from a done review only, with its area, day and text, and out when the review is opened', async () => {
    const { id, view: read } = await doneReview(t, a, 'Til rapporten');
    const first = await read();
    const finding = first.rows[0]!;
    // Locked: a done review is what the client was told.
    expect(
      (await t.call('PUT', tech(a, `/${id}/list`), { content: 'Nytt', expect: '' })).statusCode,
    ).toBe(409);
    expect((await t.call('DELETE', tech(a, `/${id}/findings/${finding.id}`))).statusCode).toBe(409);
    const mark = (client: string, x: string) =>
      t.call('POST', `/api/admin/clients/${client}/highlights`, { kind: 'tech', ref: { tech: x } });
    expect((await mark(b, finding.id)).statusCode).toBe(404);
    // A step is no finding: it belongs to the plan.
    expect((await mark(a, first.rows[2]!.id)).statusCode).toBe(404);
    const all = await t.call('POST', tech(a, `/${id}/highlights`));
    expect(all.json()).toEqual({ created: 2 });
    expect((await t.call('POST', tech(a, `/${id}/highlights`))).json()).toEqual({ created: 0 });

    const item = (await report()).items.find((i) => i.title === 'Eitt flatt nett')!;
    expect(item).toMatchObject({
      origin: 'dok',
      level: 'kritisk',
      area: 'nett',
      due: 'no',
      available: true,
    });
    const base = `/api/admin/clients/${a}/report/items/${item.id}`;
    const d = await t.call('POST', `${base}/draft`, { expect: '' });
    expect(d.json()).toMatchObject({
      comment: 'PC-ar og låsar ligg i same nett. Dette gjeld: Kontoret.',
      action: 'Del nettet i VLAN. Tillat berre naudsynt trafikk.',
      note: 'Frå «Til rapporten»',
    });
    const read_ = await t.call('PUT', `/api/admin/clients/${a}/report`, {
      field: 'read',
      value: true,
      expect: false,
      seen: (await report()).report.mark,
    });
    expect(read_.statusCode, read_.body).toBe(200);
    const sheet = (await report()) as ReportView & {
      sheet: { grunnlag: string; samandrag: string; kontroll?: unknown };
    };
    expect(sheet.sheet.grunnlag).toContain('teknisk gjennomgang 15. desember 2026');
    expect(sheet.sheet.samandrag).toContain('ein teknisk gjennomgang');
    // No control points were set, so the sheet does not claim any.
    expect(sheet.sheet).not.toHaveProperty('kontroll');

    const reopened = await t.call('POST', tech(a, `/${id}/reopen`), { version: first.version });
    expect(reopened.statusCode).toBe(200);
    expect((await report()).items.find((i) => i.id === item.id)).toMatchObject({
      available: false,
    });
    // Changed and done again: the approval was given to another text.
    const f = (await read()).rows[0]!;
    const changed = await t.call('PUT', tech(a, `/${id}/findings/${f.id}`), {
      version: f.version,
      priority: 'hog',
      area: 'nett',
      title: f.title,
      place: f.place,
      detail: 'PC-ar, låsar og betaling ligg i same nett.',
      advice: f.advice,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    await t.call('PUT', tech(a, `/${id}/list`), {
      content: '# Skip og hamn\nRadioen har passord\nKaia har straum',
      expect: '',
    });
    await t.call('PUT', tech(a, `/${id}`), {
      points: { [(await read()).points[0]!.id]: 'avvik' },
    });
    await t.call('POST', tech(a, `/${id}/done`), { version: (await read()).version });
    const after = (await report()) as typeof sheet;
    expect(after.items.find((i) => i.id === item.id)).toMatchObject({
      available: true,
      status: 'utkast',
      stale: true,
    });
    expect(after.sheet.kontroll).toEqual([
      { area: 'Skip og hamn', ok: 0, avvik: 1, ukjent: 1, total: 2 },
    ]);
    // The finding goes, and what was marked goes with it.
    await t.call('POST', tech(a, `/${id}/reopen`), { version: (await read()).version });
    expect((await t.call('DELETE', tech(a, `/${id}/findings/${f.id}`))).statusCode).toBe(200);
    expect((await report()).items.some((i) => i.id === item.id)).toBe(false);
  });

  it('keeps no text in the journal', async () => {
    const rows = await t.prisma.auditLog.findMany({
      where: { target: `client:${a}`, what: { startsWith: 'tech.' } },
    });
    expect(rows.length).toBeGreaterThan(4);
    expect(JSON.stringify(rows)).not.toMatch(/flatt nett|Kontoret|Til rapporten/);
  });
});

describe('the lists to start from', () => {
  it('are made, copied into a review, and changed without changing it', async () => {
    const lists = '/api/admin/check-lists';
    const name = `Butikk ${t.mark}`;
    const content = '# Kasse\n- Kassa har eige nett\n☐ Terminalen er plombert\nKassa har eige nett';
    const made = await t.call('POST', lists, { name, content });
    expect(made.statusCode, made.body).toBe(201);
    const { id } = made.json<{ id: string }>();
    expect((await t.call('POST', lists, { name, content })).statusCode).toBe(409);
    const own = async () =>
      (await t.call('GET', lists))
        .json<{ lists: { id: string; content: string; points: number; version: string }[] }>()
        .lists.find((l) => l.id === id);
    // Pasted marks are no part of a point, and the same point twice is one.
    expect(await own()).toMatchObject({
      points: 2,
      content: '# Kasse\nKassa har eige nett\nTerminalen er plombert',
    });
    const start = async (points: unknown) =>
      view(
        a,
        (await t.call('POST', tech(a), { name: 'Butikken', points })).json<{ id: string }>().id,
      );
    const review = await start({ list: id });
    expect(review.points.map((p) => [p.group, p.state])).toEqual([
      ['Kasse', null],
      ['Kasse', null],
    ]);
    // The next time: the same points, asked anew, and still known as the same.
    await t.call('PUT', tech(a, `/${review.id}`), { points: { [review.points[0]!.id]: 'ok' } });
    const again = await start({ review: review.id });
    expect(again.points).toEqual(review.points);
    expect((await start('suggested')).points.length).toBeGreaterThan(10);
    const changed = { version: (await own())!.version, name, content: 'Heilt nytt' };
    expect((await t.call('PUT', `${lists}/${id}`, changed)).statusCode).toBe(200);
    expect((await t.call('PUT', `${lists}/${id}`, changed)).statusCode).toBe(409);
    expect((await view(a, review.id)).points).toHaveLength(2);
    const gone = await t.call('DELETE', `${lists}/${id}?version=${(await own())!.version}`);
    expect(gone.statusCode).toBe(200);
    expect((await t.call('POST', tech(a), { name: 'X', points: { list: id } })).statusCode).toBe(
      404,
    );
    // Another client's review is no source.
    expect(
      (await t.call('POST', tech(b), { name: 'X', points: { review: review.id } })).statusCode,
    ).toBe(404);
  });
});
