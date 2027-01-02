// Charts, templates and presentations on Postgres (2.45–2.47): a chart in the report follows the findings until the
// report is saved, the library keeps Vardahei's own templates without a client in them, a presentation is saved against
// the revision the screen had, and it goes with the client's answers on request.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DocNode, plain, walk } from '@varde/schema/report-doc';
import { malAv, type Material, utfyll } from '@varde/schema/report-mal';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { cleanPlans, tech, type TechView } from '../plans/plans-support.js';
import { cookieHeader } from '../support/auth-app.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { type ReportView } from './report-support.js';
import { type Call, caller } from './support.js';

interface Template {
  id: string;
  kind: 'rapport' | 'presentasjon';
  name: string;
  about: string;
  doc: DocNode;
  standard: boolean;
  updated_at: string | null;
}
interface Deck {
  id: string;
  title: string;
  doc: DocNode;
  rev: number;
  slides?: number;
}

let t: SeminarApp, call: Call, client: string, other: string;
beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  [client, other] = (await makeClients(t, ['Studio', 'Studionabo'])).map((c) => c.id) as [
    string,
    string,
  ];
  const { id } = await ok<{ id: string }>('POST', tech(client), {
    name: 'Synfaring',
    held_on: '2026-10-10',
  });
  for (const [priority, title, area] of [
    ['hog', 'Eitt flatt nett', 'nett'],
    ['middels', 'Ingen testa kopi', 'backup'],
  ])
    await ok('POST', tech(client, `/${id}/findings`), {
      ...{ priority, area, title, place: '' },
      ...{ detail: `Om «${title}».`, advice: `Rett «${title}».` },
    });
  const { version, rows } = await ok<TechView>('GET', tech(client, `/${id}`));
  await ok('POST', tech(client, `/${id}/done`), { version });
  for (const r of rows)
    await ok('PUT', `/api/admin/clients/${client}/findings/report`, {
      on: true,
      mark: { kind: 'tech', ref: { tech: r.id } },
    });
}, 180_000);
afterAll(async () => {
  await t.prisma.clientDeck.deleteMany({ where: { client_id: { in: [client, other] } } });
  await t.prisma.reportTemplate.deleteMany({ where: { name: { startsWith: 'Prøve' } } });
  await cleanPlans(t, [client, other]);
  await t.close();
});

const ok = async <T>(...args: Parameters<Call>): Promise<T> => {
  const r = await call(...args);
  expect(r.statusCode, `${args[0]} ${args[1]}: ${r.body}`).toBeLessThan(300);
  return r.json<T>();
};
const of = (id: string, rest = '') => `/api/admin/clients/${id}${rest}`;
const report = () => ok<ReportView>('GET', of(client, '/report'));
const material = (id = client) => ok<Material>('GET', of(id, '/decks/material'));
const save = async (work: (content: DocNode[]) => DocNode[]) => {
  const { document } = await report();
  const doc = { ...document.doc, content: work(document.doc.content!) };
  return ok<ReportView['document']>('PUT', of(client, '/report/document'), {
    from: document.hash,
    doc,
  });
};
const charts = (doc: DocNode) => [...walk(doc)].filter((n) => n.type === 'graf');
const slide = (title: string): DocNode => ({
  type: 'lysbilete',
  content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] }],
});

describe('a chart in the report (2.45)', () => {
  it('has the numbers of the server, whatever the screen says, and follows the findings', async () => {
    const graf = { type: 'graf', attrs: { kjelde: 'niva', rader: [['Juks', 99]] } };
    const saved = await save((c) => [...c.slice(0, 3), graf, ...c.slice(3)]);
    const [made] = charts(saved.doc);
    expect(made!.attrs).toMatchObject({
      form: 'ring',
      tittel: 'Funna i rapporten',
      rader: [
        ['Må følgjast opp', 1],
        ['Bør rettast', 1],
      ],
    });
    // Nothing the server would have written itself: it is somebody's own block.
    expect(saved.own).toEqual([]);

    const before = await report();
    const item = before.items.find((i) => i.title_default === 'Ingen testa kopi')!;
    await ok('PUT', of(client, `/report/items/${item.id}`), {
      ...{ field: 'level', value: 'kritisk', expect: 'bor' },
    });
    const after = await report();
    expect(charts(after.document.doc)[0]!.attrs!.rader).toEqual([['Må følgjast opp', 2]]);
    expect(after.report.mark).not.toBe(before.report.mark);
    await ok('PUT', of(client, `/report/items/${item.id}`), {
      ...{ field: 'level', value: 'bor', expect: 'kritisk' },
    });
  });

  it('is kept as it was in a report that is saved, and the news is told', async () => {
    const mark = (await report()).report.mark;
    await ok('PUT', of(client, '/report'), {
      ...{ field: 'read', value: true, expect: false, seen: mark },
    });
    await ok('POST', of(client, '/report/export'), { confirm: mark });
    const saved = await report();
    expect(saved.document.news).toBe(false);
    const item = saved.items.find((i) => i.title_default === 'Ingen testa kopi')!;
    await t.prisma.clientHighlight.update({
      where: { id: item.highlight },
      data: { level: 'kritisk' },
    });
    const now = await report();
    expect(now.document.news).toBe(true);
    expect(charts(now.document.doc)[0]!.attrs!.rader).toEqual(
      charts(saved.document.doc)[0]!.attrs!.rader,
    );
    const taken = await ok<ReportView['document']>('POST', of(client, '/report/document/refresh'));
    expect(charts(taken.doc)[0]!.attrs!.rader).toEqual([['Må følgjast opp', 2]]);
    await t.prisma.clientHighlight.update({
      where: { id: item.highlight },
      data: { level: 'bor' },
    });
  });
});

describe('what a template is filled with (2.46)', () => {
  it('is the report part by part, also a part that is switched off, and changes nothing', async () => {
    const before = await report();
    await ok('PUT', of(client, '/report'), { field: 'bra', value: false, expect: true });
    await ok('PUT', of(client, '/report'), { field: 'tiltak', value: false, expect: true });
    const m = await material();
    expect(m.ord.kunde).toMatch(/^Studio/);
    expect(m.rapport.tiltak!.map((n) => n.attrs!.key)).toContain('tiltak/h');
    expect(m.presentasjon.tiltak!.map(plain).join()).toContain('Rett «Eitt flatt nett».');
    expect(Object.keys(m.grafar).sort()).toEqual(['frist', 'niva', 'omrade']);
    const after = await report();
    expect(after.report.sections).toMatchObject({ bra: false, tiltak: false });
    for (const part of ['bra', 'tiltak'])
      await ok('PUT', of(client, '/report'), { field: part, value: true, expect: false });
    expect((await report()).document.hash).toBe(before.document.hash);
  });

  it('gives a report that is saved as an edit: parts that come and go follow the template', async () => {
    const { templates } = await ok<{ templates: Template[] }>('GET', '/api/admin/report-templates');
    const kort = templates.find((x) => x.standard && x.name === 'Kortrapport')!;
    const { doc } = utfyll(kort.doc, 'rapport', await material());
    await save(() => doc.content!);
    const now = await report();
    expect(now.report.sections).toMatchObject({ samandrag: true, tiltak: true, funn: false });
    expect(now.items.every((i) => i.included)).toBe(true);
    expect(now.document.doc.content!.at(-1)!.type).toBe('fot');
    // And back to all of it.
    const full = templates.find((x) => x.standard && x.name === 'Standardrapport')!;
    const back = utfyll(full.doc, 'rapport', await material()).doc;
    await save(() => back.content!);
    const again = await report();
    expect(again.report.sections).toMatchObject({ funn: true, grunnlag: true });
    expect(again.document.doc.content!.filter((n) => n.type === 'funn')).toHaveLength(2);
  });
});

describe('the library (2.46)', () => {
  const base = '/api/admin/report-templates';
  const mal = { type: 'doc', content: [{ type: 'flett', attrs: { kva: 'tiltak' } }] };
  it('keeps a template of our own beside those of Varde, and saves against the version seen', async () => {
    const doc = malAv((await report()).document.doc, 'rapport', { kunde: 'Studio' });
    const made = await ok<Template>('POST', base, {
      ...{ kind: 'rapport', name: ' Prøve hotell ', about: 'For hotell' },
      doc,
    });
    expect(made).toMatchObject({ name: 'Prøve hotell', standard: false });
    expect(JSON.stringify(made.doc)).not.toContain('Eitt flatt nett');
    const twin = await call('POST', base, { kind: 'rapport', name: 'Prøve hotell', doc: mal });
    expect([twin.statusCode, twin.json<{ message: string }>().message]).toEqual([
      409,
      'Det finst alt ein mal med dette namnet.',
    ]);
    const version = made.updated_at!;
    const saved = await ok<Template>('PUT', `${base}/${made.id}`, { version, name: 'Prøve to' });
    expect(saved.doc).toEqual(made.doc);
    const late = await call('PUT', `${base}/${made.id}`, { version, doc: mal });
    expect(late.statusCode).toBe(409);
    const { templates } = await ok<{ templates: Template[] }>('GET', base);
    expect(templates.find((x) => x.id === made.id)?.name).toBe('Prøve to');
    expect(templates.filter((x) => x.standard).length).toBeGreaterThan(5);
    expect((await call('DELETE', `${base}/${made.id}?version=${version}`)).statusCode).toBe(409);
    await ok('DELETE', `${base}/${made.id}?version=${saved.updated_at}`);
    const audit = await t.prisma.auditLog.findMany({
      where: { target: `report_template:${made.id}` },
    });
    expect(audit.map((a) => a.what)).toEqual([
      ...['report.template.create', 'report.template.save', 'report.template.delete'],
    ]);
  });
  it('takes only what the editor can draw, of the kind it is, from somebody signed in', async () => {
    for (const body of [
      { kind: 'rapport', name: 'Prøve', doc: { type: 'doc', content: [{ type: 'script' }] } },
      { kind: 'presentasjon', name: 'Prøve', doc: mal },
      { kind: 'bok', name: 'Prøve', doc: mal },
      { kind: 'rapport', name: '  ', doc: mal },
    ])
      expect((await call('POST', base, body)).statusCode, body.kind).toBe(400);
    expect((await call('GET', base, undefined, {})).statusCode).toBe(401);
    expect((await call('GET', of(client, '/decks'), undefined, {})).statusCode).toBe(401);
  });
});

describe('a presentation (2.47)', () => {
  const doc = (...titles: string[]) => ({ type: 'doc', content: titles.map(slide) });
  it('is made, saved slide by slide against the revision the screen had, and deleted', async () => {
    const made = await ok<Deck>('POST', of(client, '/decks'), {
      title: 'Statusmøte',
      doc: doc('Ein', 'To'),
    });
    const keys = made.doc.content!.map((s) => s.attrs!.key);
    expect(new Set(keys).size).toBe(2);
    const url = of(client, `/decks/${made.id}`);
    const saved = await ok<Deck>('PUT', url, {
      ...{ rev: 0, title: 'Møte i januar' },
      doc: { ...made.doc, content: [...made.doc.content!, slide('Tre')] },
    });
    expect(saved).toMatchObject({ rev: 1, title: 'Møte i januar' });
    expect(saved.doc.content!.slice(0, 2).map((s) => s.attrs!.key)).toEqual(keys);
    const late = await call('PUT', url, { rev: 0, title: 'For seint' });
    expect(late.statusCode).toBe(409);
    expect(late.json<{ deck: Deck }>().deck).toMatchObject({ rev: 1, title: 'Møte i januar' });

    const { decks } = await ok<{ decks: Deck[] }>('GET', of(client, '/decks'));
    expect(decks).toMatchObject([{ id: made.id, slides: 3 }]);
    expect(decks[0]!.doc.content).toHaveLength(1);
    // Of this client and no other.
    expect((await call('GET', of(other, `/decks/${made.id}`))).statusCode).toBe(404);
    expect((await call('PUT', of(other, `/decks/${made.id}`), { rev: 1 })).statusCode).toBe(404);
    expect((await call('DELETE', of(other, `/decks/${made.id}`))).statusCode).toBe(404);
    expect((await call('PUT', url, { rev: 1, doc: { type: 'doc', content: [] } })).statusCode).toBe(
      400,
    );
    await ok('DELETE', url);
    expect((await call('GET', url)).statusCode).toBe(404);
  });

  it('shows pictures of its own client, and keeps them while it does', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const sent = await t.app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: of(client, '/report/images'),
        payload: png,
        headers: {
          cookie: cookieHeader(t.cookie),
          'content-type': 'application/vnd.varde.document',
        },
      });
    const { id } = sent.json<{ id: string }>();
    const withPicture = {
      type: 'doc',
      content: [{ type: 'lysbilete', content: [{ type: 'bilete', attrs: { bilete: id } }] }],
    };
    const wrong = await call('POST', of(other, '/decks'), { title: 'Feil', doc: withPicture });
    expect(wrong.statusCode).toBe(409);
    const deck = await ok<Deck>('POST', of(client, '/decks'), { title: 'Rett', doc: withPicture });
    const unused = async () =>
      (await t.prisma.clientReportImage.findUniqueOrThrow({ where: { id } })).unused_at;
    // The report is saved without the picture: the presentation still shows it.
    await save((c) => [...c, { type: 'paragraph', content: [{ type: 'text', text: 'Meir.' }] }]);
    expect(await unused()).toBeNull();
    await ok('DELETE', of(client, `/decks/${deck.id}`));
    expect(await unused()).not.toBeNull();
  });

  it('goes with the client’s answers on request, and again after a restore', async () => {
    const deck = await ok<Deck>('POST', of(other, '/decks'), { title: 'Bort', doc: doc('Ein') });
    const forget = (dry_run: boolean, preview_id?: string) =>
      ok<{ preview_id: string; decks?: number }>('POST', '/api/admin/retention/forget', {
        scope: { scope: 'client', client: other },
        reason: 'Kunden ba om sletting (test)',
        dry_run,
        preview_id,
      });
    const preview = await forget(true);
    expect(preview.decks).toBe(1);
    expect(await forget(false, preview.preview_id)).toMatchObject({ decks: 1 });
    const count = () => t.prisma.clientDeck.count({ where: { id: deck.id } });
    expect(await count()).toBe(0);
    await t.prisma.clientDeck.create({
      data: {
        ...{ id: deck.id, client_id: other, title: 'Bort', doc: doc('Ein') },
        ...{ created_by: 'x', updated_by: 'x' },
      },
    });
    await t.app.get(DeletionLedger).apply();
    expect(await count()).toBe(0);
  });
});
