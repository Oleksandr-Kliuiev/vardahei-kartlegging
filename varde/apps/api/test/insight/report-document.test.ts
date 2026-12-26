// The report as a document somebody edits (2.43), on Postgres: what is typed stands and reaches the finding behind
// it, what nobody has touched follows the findings, a saved report stays its PDF, two screens do not write over each
// other, and nothing but what the editor can draw is kept.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DocNode, find, plain } from '@varde/schema/report-doc';
import { dropFindings } from '../../src/modules/insight/report-doc-tidy.js';
import { handoverPictures } from '../../src/modules/insight/report-retention.js';
import { cleanPlans, tech, type TechView } from '../plans/plans-support.js';
import { cookieHeader } from '../support/auth-app.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { type ReportItemView, type ReportView } from './report-support.js';
import { type Call, caller } from './support.js';

type Zip = Parameters<typeof handoverPictures>[2];
let t: SeminarApp, call: Call, client: string, other: string;
beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  [client, other] = (await makeClients(t, ['Dokument', 'Nabo'])).map((c) => c.id) as [
    string,
    string,
  ];
  const { id } = await ok<{ id: string }>('POST', tech(client), {
    name: 'Synfaring',
    held_on: '2026-10-10',
  });
  for (const [priority, title, area] of [
    ['hog', 'Eitt flatt nett', 'nett'],
    ['hog', 'Ingen testa kopi', 'backup'],
    ['middels', 'Gamal skrivar', 'nett'],
  ])
    await ok('POST', tech(client, `/${id}/findings`), {
      priority,
      area,
      title,
      place: '',
      detail: `Om «${title}».`,
      advice: `Rett «${title}».`,
    });
  await ok('PUT', tech(client, `/${id}`), {
    in_order: 'Brannmuren',
    unchecked: 'Skrivaren',
    expect: { in_order: '', unchecked: '' },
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
  await cleanPlans(t, [client, other]);
  await t.close();
});

const ok = async <T>(...args: Parameters<Call>): Promise<T> => {
  const r = await call(...args);
  expect(r.statusCode, `${args[0]} ${args[1]}: ${r.body}`).toBeLessThan(300);
  return r.json<T>();
};
type Doc = ReportView['document'];
const url = (rest = '') => `/api/admin/clients/${client}/report${rest}`;
const get = () => ok<ReportView>('GET', url());
const reset = async (keys: string[]) =>
  ok<Doc>('POST', url('/document/reset'), { keys, from: (await get()).document.hash });
const save = (from: string, doc: DocNode) => call('PUT', url('/document'), { from, doc });
const item = async (title: string) =>
  (await get()).items.find((i) => i.title_default === title) as ReportItemView;
const text = (value: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const para = (value: string): DocNode => ({ type: 'paragraph', content: [text(value)] });
/** The document with one of its blocks, or a part inside one, changed. */
function edit(
  doc: DocNode,
  key: string,
  change: (n: DocNode) => DocNode,
  inside?: string,
): DocNode {
  const deep = (n: DocNode): DocNode =>
    n.attrs?.key === inside
      ? change(n)
      : { ...n, ...(n.content ? { content: n.content.map(deep) } : {}) };
  return {
    ...doc,
    content: doc.content!.map((n) => (n.attrs?.key === key ? (inside ? deep(n) : change(n)) : n)),
  };
}
const keyFor = (doc: DocNode, type: string, id: string) =>
  String(doc.content!.find((n) => n.type === type && n.attrs?.item === id)?.attrs?.key);
const says = async (key: string) => plain(find((await get()).document.doc, key));
const change = async (work: (doc: DocNode) => DocNode) => {
  const { document } = await get();
  const r = await save(document.hash, work(document.doc));
  expect(r.statusCode, r.body).toBe(200);
  return r.json<Doc & { mark: string; rev: number; taken: string[] }>();
};

describe('the document of a report (2.43)', () => {
  it('starts as the server writes it, and is saved only when somebody has changed it', async () => {
    const { document, sheet, report } = await get();
    expect(document).toMatchObject({ own: [], moved: [], gone: [], news: false });
    expect(plain(find(document.doc, 'ramme/tittel'))).toBe(sheet.title);
    expect(document.doc.content!.filter((n) => n.type === 'rad')).toHaveLength(3);
    expect(await says('bra/orden')).toBe('- Brannmuren');
    const same = await save(document.hash, document.doc);
    expect(same.json()).toMatchObject({ hash: document.hash, rev: report.rev });
    expect(
      (await t.prisma.clientReport.findUniqueOrThrow({ where: { client_id: client } })).doc,
    ).toBeNull();
  });

  it('gives a finding what is written on the sheet, and says it wherever the finding stands', async () => {
    const { id } = await item('Eitt flatt nett');
    const out = await change((d) => {
      const title = edit(
        d,
        keyFor(d, 'funn', id),
        (n) => ({ ...n, content: [text('Alt i eitt nett', 'bold')] }),
        't',
      );
      return edit(
        title,
        keyFor(d, 'funn', id),
        (n) => ({ ...n, content: [para('Fyrste avsnitt.'), para('Andre avsnitt.')] }),
        'c',
      );
    });
    expect(await item('Eitt flatt nett')).toMatchObject({
      title: 'Alt i eitt nett',
      comment: 'Fyrste avsnitt.\n\nAndre avsnitt.',
      status: 'utkast',
      from: 'eige',
    });
    // Plain words are the finding's own: nothing here is torn loose from it.
    expect(out.own).toEqual([]);
    expect(plain(find(out.doc, keyFor(out.doc, 'rad', id)))).toContain('Alt i eitt nett');
    // And a measure written under «Prioriterte tiltak».
    await change((d) =>
      edit(
        d,
        keyFor(d, 'rad', id),
        (n) => ({ ...n, content: [text('Del nettet i to.', 'bold')] }),
        'a',
      ),
    );
    expect(await item('Eitt flatt nett')).toMatchObject({ action: 'Del nettet i to.' });
  });

  it('keeps what is mine through every change of the findings, and follows them everywhere else', async () => {
    const { id } = await item('Gamal skrivar');
    const out = await change((d) => ({
      ...edit(d, 'samandrag/1', (n) => ({
        ...n,
        content: [text('Mine '), text('eigne', 'bold'), text(' ord.')],
      })),
      content: edit(d, 'samandrag/1', (n) => ({
        ...n,
        content: [text('Mine '), text('eigne', 'bold'), text(' ord.')],
      })).content!.flatMap((n) =>
        n.attrs?.key === 'tiltak/h' ? [para('Eit avsnitt til.'), n] : [n],
      ),
    }));
    expect(out.own).toEqual(['samandrag/1']);
    const boxes = await says('tal/boksar');
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: false, expect: true });
    const { document } = await get();
    expect(await says('samandrag/1')).toBe('Mine eigne ord.');
    expect(document.doc.content!.some((n) => n.attrs?.item === id)).toBe(false);
    expect(plain(document.doc)).toContain('Eit avsnitt til.');
    expect(await says('tal/boksar')).not.toBe(boxes);
    // The summary would say another number now: whoever wrote it is told.
    expect(document.moved).toEqual(['samandrag/1']);
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: true, expect: false });
    expect(plain((await get()).document.doc)).toContain('Gamal skrivar');
    const back = await reset(['samandrag/1']);
    expect(back.own).toEqual([]);
    expect(plain(back.doc)).toContain('Eit avsnitt til.');
  });

  it('takes a finding out when nothing is left of it, and puts it back with «Angre»', async () => {
    const { id } = await item('Ingen testa kopi');
    const before = (await get()).document.doc;
    await change((d) => ({ ...d, content: d.content!.filter((n) => n.attrs?.item !== id) }));
    expect(await item('Ingen testa kopi')).toMatchObject({ included: false });
    await change(() => before);
    expect(await item('Ingen testa kopi')).toMatchObject({ included: true });
    expect(plain((await get()).document.doc)).toBe(plain(before));
  });

  it('deletes the measure of a finding alone, and the finding with its measure', async () => {
    const { id } = await item('Ingen testa kopi');
    const before = (await get()).document.doc;
    const gone = (type: string) => (d: DocNode) => ({
      ...d,
      content: d.content!.filter((n) => n.type !== type || n.attrs?.item !== id),
    });
    const row = await change(gone('rad'));
    expect(row.gone).toEqual([keyFor(before, 'rad', id)]);
    expect(await item('Ingen testa kopi')).toMatchObject({ included: true });
    // What was deleted can be had again, one block or a whole part of the report.
    const back = await reset(['tiltak/']);
    expect(back.gone).toEqual([]);
    expect(plain(back.doc)).toBe(plain(before));
    const out = await change(gone('funn'));
    expect(out.taken).toEqual([id]);
    expect(out.doc.content!.some((n) => n.attrs?.item === id)).toBe(false);
    expect(await item('Ingen testa kopi')).toMatchObject({ included: false });
    await change(() => before);
    expect(plain((await get()).document.doc)).toBe(plain(before));
  });

  it('a part that is deleted with its findings leaves them chosen', async () => {
    const before = (await get()).document.doc;
    const part = (n: DocNode) => String(n.attrs?.key).startsWith('funn/');
    await change((d) => ({ ...d, content: d.content!.filter((n) => !part(n)) }));
    const { report, items } = await get();
    expect(report.sections.funn).toBe(false);
    expect(items.every((i) => i.included)).toBe(true);
    await ok('PUT', url(), { field: 'funn', value: true, expect: false });
    expect(plain((await get()).document.doc)).toBe(plain(before));
  });

  it('keeps what is written in a part, or on a finding, while it is not shown', async () => {
    const { id } = await item('Eitt flatt nett');
    const bold = (n: DocNode) => ({
      ...n,
      content: [{ type: 'paragraph', content: [text('Mi feite tilråding.', 'bold')] }],
    });
    await change((d) =>
      edit(d, 'grunnlag/1', (n) => ({ ...n, content: [text('Mitt grunnlag.')] })),
    );
    await change((d) => edit(d, keyFor(d, 'funn', id), bold, 'c'));
    await ok('PUT', url(), { field: 'grunnlag', value: false, expect: true });
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: false, expect: true });
    // Something is written elsewhere meanwhile.
    await change((d) => ({ ...d, content: [...d.content!, para('Skrive imens.')] }));
    const hidden = (await get()).document;
    expect(plain(hidden.doc)).not.toMatch(/Mitt grunnlag|Mi feite/);
    expect(hidden.own.some((k) => k.startsWith('grunnlag/'))).toBe(false);
    await ok('PUT', url(), { field: 'grunnlag', value: true, expect: false });
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: true, expect: false });
    const { doc } = (await get()).document;
    expect(plain(doc)).toContain('Mitt grunnlag.');
    expect(plain(doc)).toContain('Skrive imens.');
    const kom = find(doc, keyFor(doc, 'funn', id))!.content!.find((n) => n.attrs?.key === 'c')!;
    expect(kom.content).toEqual(bold(kom).content);
    // Reset, it is not there in hiding either.
    await reset(['grunnlag/']);
    await ok('PUT', url(), { field: 'grunnlag', value: false, expect: true });
    await ok('PUT', url(), { field: 'grunnlag', value: true, expect: false });
    expect(await says('grunnlag/1')).not.toContain('Mitt grunnlag');
  });

  it('a text put back with «Angre» is Varde’s again, and says the numbers as they are now', async () => {
    const { id } = await item('Gamal skrivar');
    const first = (await get()).document.doc;
    await change((d) => edit(d, 'samandrag/1', (n) => ({ ...n, content: [text('Skrive om.')] })));
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: false, expect: true });
    // Something else is written after it, too: what the server wrote before is still known.
    await change((d) => edit(d, 'vidare/1', (n) => ({ ...n, content: [text('Vi ringjer.')] })));
    const out = await change((d) => ({
      ...d,
      content: d.content!.map((n) =>
        n.attrs?.key === 'samandrag/1' ? find(first, 'samandrag/1')! : n,
      ),
    }));
    expect(out.own).not.toContain('samandrag/1');
    expect(plain(find(out.doc, 'samandrag/1'))).not.toBe(plain(find(first, 'samandrag/1')));
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: true, expect: false });
    expect(await says('samandrag/1')).toBe(plain(find(first, 'samandrag/1')));
    await reset(['vidare/1']);
  });

  it('a measure moved in under another time is of that time, and «Angre» makes it what it was', async () => {
    const { id } = await item('Gamal skrivar');
    const kept = await item('Gamal skrivar');
    expect(kept.due).toBe('tre');
    const before = (await get()).document.doc;
    const row = keyFor(before, 'rad', id);
    const first = before.content!.findIndex((n) => n.type === 'rad');
    const up = (d: DocNode) => {
      const me = d.content!.find((n) => n.attrs?.key === row)!;
      const rest = d.content!.filter((n) => n !== me);
      return { ...d, content: [...rest.slice(0, first), me, ...rest.slice(first)] };
    };
    const out = await change(up);
    expect(await item('Gamal skrivar')).toMatchObject({ due: 'no' });
    // It stands where it was put, first, and the heading it left empty is gone.
    expect(out.doc.content!.filter((n) => n.type === 'rad')[0]!.attrs?.item).toBe(id);
    expect(plain(out.doc)).not.toContain('Innan tre månader');
    await change(() => before);
    expect(await item('Gamal skrivar')).toMatchObject({ due: 'tre' });
    expect(plain((await get()).document.doc)).toBe(plain(before));
  });

  it('a level that is chosen, and a finding moved to another area, are taken back with «Angre»', async () => {
    const { id } = await item('Gamal skrivar');
    const before = (await get()).document.doc;
    await ok('PUT', url(`/items/${id}`), { field: 'level', value: 'kritisk', expect: 'bor' });
    const { area } = await item('Gamal skrivar');
    const { own } = (await get()).document;
    await ok('PUT', url(`/items/${id}`), { field: 'area', value: 'backup', expect: area });
    expect(plain((await get()).document.doc)).not.toBe(plain(before));
    await change(() => before);
    expect(await item('Gamal skrivar')).toMatchObject({ level: 'bor', area });
    expect((await get()).document.own).toEqual(own);
  });

  it('a heading that is deleted changes no finding under it', async () => {
    const before = (await get()).document.doc;
    const dues = async () => (await get()).items.map((i) => i.due);
    const was = await dues();
    const heads = before.content!.filter((n) => /^tiltak\/.+\/h$/.test(String(n.attrs?.key)));
    await change((d) => ({
      ...d,
      content: d.content!.filter((n) => n.attrs?.key !== heads.at(-1)!.attrs!.key),
    }));
    expect(await dues()).toEqual(was);
    await change(() => before);
  });

  it('says once that something has changed behind a text of one’s own', async () => {
    const { id } = await item('Gamal skrivar');
    await change((d) => edit(d, 'samandrag/1', (n) => ({ ...n, content: [text('Mitt.')] })));
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: false, expect: true });
    const { document } = await get();
    expect(document.moved).toEqual(['samandrag/1']);
    await ok('POST', url('/document/accept'), { keys: ['samandrag/1'], from: document.hash });
    expect((await get()).document).toMatchObject({ moved: [], hash: document.hash });
    await ok('PUT', url(`/items/${id}`), { field: 'included', value: true, expect: false });
    expect((await get()).document.moved).toEqual(['samandrag/1']);
    await reset(['samandrag/1']);
  });

  it('has a finding as Varde writes it again: the title, the comment and the measure', async () => {
    const { id } = await item('Gamal skrivar');
    const before = await item('Gamal skrivar');
    await change((d) =>
      edit(d, keyFor(d, 'funn', id), (n) => ({ ...n, content: [text('Skrivaren!', 'bold')] }), 't'),
    );
    await change((d) =>
      edit(d, keyFor(d, 'funn', id), (n) => ({ ...n, content: [para('Rot.')] }), 'c'),
    );
    await change((d) =>
      edit(d, keyFor(d, 'rad', id), (n) => ({ ...n, content: [text('Kast han.', 'bold')] }), 'a'),
    );
    await ok('POST', url(`/items/${id}/draft`), { expect: 'Rot.', whole: true });
    const { title, comment, action } = await item('Gamal skrivar');
    expect({ title, comment, action }).toEqual({
      title: before.title_default,
      comment: before.comment,
      action: before.action,
    });
    const { doc } = (await get()).document;
    expect(plain(doc)).not.toMatch(/Skrivaren!|Rot\.|Kast han/);
  });

  it('puts nothing back over what another screen has saved since', async () => {
    const { document } = await get();
    await change((d) => edit(d, 'samandrag/1', (n) => ({ ...n, content: [text('Nett skrive.')] })));
    const late = await call('POST', url('/document/reset'), { keys: ['alt'], from: document.hash });
    expect(late.statusCode).toBe(409);
    expect(await says('samandrag/1')).toBe('Nett skrive.');
    await reset(['samandrag/1']);
  });

  it('a section that is deleted is off, and comes back whole when it is switched on', async () => {
    const part = (n: DocNode) => String(n.attrs?.key).startsWith('uvisst/');
    await change((d) => ({ ...d, content: d.content!.filter((n) => !part(n)) }));
    expect((await get()).report.sections.uvisst).toBe(false);
    await ok('PUT', url(), { field: 'uvisst', value: true, expect: false });
    const { document } = await get();
    expect(document.doc.content!.filter(part)).toHaveLength(2);
  });

  it('refuses to write over another screen, and gives it what is there', async () => {
    const { document } = await get();
    const mine = edit(document.doc, 'vidare/1', () => ({
      ...para('Eg ringjer.'),
      attrs: { key: 'vidare/1' },
    }));
    expect((await save(document.hash, mine)).statusCode).toBe(200);
    const late = await save(document.hash, document.doc);
    expect(late.statusCode).toBe(409);
    const there = late.json<{ document: Doc & { rev: number } }>().document;
    expect(plain(there.doc)).toContain('Eg ringjer.');
    expect((await save(there.hash, there.doc)).statusCode).toBe(200);
  });

  it('keeps only what the editor can draw', async () => {
    const { document } = await get();
    const put = (n: unknown) =>
      save(document.hash, { type: 'doc', content: [...document.doc.content!, n as DocNode] });
    expect((await put({ type: 'script', content: [] })).statusCode).toBe(400);
    expect((await put({ type: 'bilete', attrs: { bilete: 'x' } })).statusCode).toBe(400);
    for (const type of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      expect((await put({ type })).statusCode, type).toBe(400);
    const gone = '00000000-0000-4000-8000-000000000000';
    expect((await put({ type: 'bilete', attrs: { bilete: gone } })).statusCode).toBe(409);
    expect((await call('PUT', url('/document'), { from: document.hash, doc: {} })).statusCode).toBe(
      400,
    );
    const link = (href: string) => ({
      type: 'text',
      text: 'her',
      marks: [{ type: 'lenkje', attrs: { href, onclick: 'x' } }],
    });
    const r = await put({
      type: 'paragraph',
      attrs: { style: 'x', onclick: 'x' },
      content: [link('javascript:alert(1)'), link('https://example.no')],
    });
    const last = r.json<Doc>().doc.content!.at(-1)!;
    expect(last.content).toEqual([
      { type: 'text', text: 'her' },
      {
        type: 'text',
        text: 'her',
        marks: [{ type: 'lenkje', attrs: { href: 'https://example.no' } }],
      },
    ]);
    expect(Object.keys(last.attrs!)).toEqual(['key']);
    expect((await call('PUT', url('/document'), {}, {})).statusCode).toBe(401);
  });

  it('takes a point of one’s own as a finding like the others', async () => {
    const made = await ok<{ item: string }>('POST', url('/items'), {
      title: 'Bytt leverandør av nett',
    });
    const { document, items, sheet } = await get();
    expect(items.find((i) => i.id === made.item)).toMatchObject({
      kind: 'manual',
      origin: 'eige',
      included: true,
      level: 'bor',
    });
    expect(plain(document.doc.content!.find((n) => n.attrs?.item === made.item))).toContain(
      'Vurdering frå Vardahei IT · Bør rettast',
    );
    expect(sheet.tal!.follow).toBe(4);
    expect((await call('POST', url('/items'), { title: ' ' })).statusCode).toBe(400);
  });

  it('shows a picture of this report, and of no other', async () => {
    const send = (to: string, bytes: Buffer) =>
      t.app
        .getHttpAdapter()
        .getInstance()
        .inject({
          method: 'POST',
          url: `/api/admin/clients/${to}/report/images`,
          payload: bytes,
          headers: {
            cookie: cookieHeader(t.cookie),
            'content-type': 'application/vnd.varde.document',
          },
        });
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    expect((await send(client, Buffer.from('<svg/>'))).statusCode).toBe(400);
    expect((await send(client, Buffer.concat([png, Buffer.from('Exif\0\0')]))).statusCode).toBe(
      400,
    );
    const made = await send(client, png);
    expect(made.statusCode, made.body).toBe(201);
    const { id } = made.json<{ id: string }>();
    const read = await call('GET', url(`/images/${id}`));
    expect(read.headers['content-type']).toBe('image/png');
    expect(read.rawPayload.equals(png)).toBe(true);
    expect((await call('GET', `/api/admin/clients/${other}/report/images/${id}`)).statusCode).toBe(
      404,
    );
    expect((await call('GET', url(`/images/${id}`), undefined, {})).statusCode).toBe(401);
    const out = await change((d) => ({
      ...d,
      content: [
        ...d.content!,
        { type: 'bilete', attrs: { bilete: id, breidd: 50, alt: 'Nettet' } },
      ],
    }));
    expect(out.doc.content!.at(-1)!.attrs).toMatchObject({ bilete: id, breidd: 50 });
    // Taken out, it is there for «Angre»; a week later it is gone. The one that is shown stays.
    const spare = (await send(client, png)).json<{ id: string }>().id;
    await change((d) => ({ ...d, content: [...d.content!, para('Etter biletet.')] }));
    const rows = () =>
      t.prisma.clientReportImage.findMany({
        where: { report: { client_id: client } },
        select: { id: true, unused_at: true },
      });
    expect((await rows()).filter((r) => r.unused_at).map((r) => r.id)).toEqual([spare]);
    await t.prisma.clientReportImage.update({
      where: { id: spare },
      data: { unused_at: new Date(Date.now() - 8 * 86_400_000) },
    });
    await change((d) => ({ ...d, content: d.content!.slice(0, -1) }));
    expect((await rows()).map((r) => r.id)).toEqual([id]);
  });

  it('approves the comments that stand on the sheet, and no other', async () => {
    await ok('PUT', url(), { field: 'funn', value: false, expect: true });
    const { id, comment } = await item('Eitt flatt nett');
    await ok('PUT', url(`/items/${id}`), {
      field: 'comment',
      value: 'Ingen har lese dette.',
      expect: comment,
    });
    const { report } = await get();
    await ok('PUT', url(), { field: 'read', value: true, expect: false, seen: report.mark });
    expect(await item('Eitt flatt nett')).toMatchObject({ status: 'utkast' });
    await ok('PUT', url(), { field: 'funn', value: true, expect: false });
    await ok('PUT', url(`/items/${id}`), {
      field: 'comment',
      value: comment,
      expect: 'Ingen har lese dette.',
    });
  });

  it('is approved by whoever reads it through, printed as it is, and stays that PDF until it is changed', async () => {
    const { report } = await get();
    await ok('PUT', url(), { field: 'read', value: true, expect: false, seen: report.mark });
    const read = await get();
    expect(
      read.items
        .filter((i) => i.included && i.comment.trim())
        .every((i) => i.status === 'godkjend'),
    ).toBe(true);
    const out = await ok<{ version: number; sheet: { doc: DocNode } }>('POST', url('/export'), {
      confirm: report.mark,
    });
    expect(out.version).toBe(1);
    expect(plain(out.sheet.doc)).toBe(plain(read.document.doc));
    // Asked for all that is held about them, the client gets the pictures they have in the PDF, once it is sent.
    const names: string[] = [];
    const handed = () =>
      handoverPictures(t.prisma, client, {
        add: ((name: string) => names.push(name)) as unknown as Zip['add'],
      });
    expect(await handed()).toBe(0);
    await ok('PUT', url('/sent'), { sent: true, version: 1, seen: report.mark });
    expect(await handed()).toBe(1);
    expect(names).toEqual([expect.stringMatching(/^rapportbilete\/[0-9a-f-]{36}\.png$/)]);
    // The finding is as serious as it gets: news, and no change of the PDF.
    const { id } = await item('Gamal skrivar');
    const { highlight } = await t.prisma.clientReportItem.findUniqueOrThrow({
      where: { id },
      include: { highlight: true },
    });
    await t.prisma.clientHighlight.update({
      where: { id: highlight.id },
      data: { level: 'kritisk' },
    });
    const later = await get();
    expect(later.report).toMatchObject({ version: 1, mark: report.mark });
    expect(later.report.read).not.toBeNull();
    expect(later.document).toMatchObject({ news: true, hash: read.document.hash });
    // The tick taken away is no change of it, and no reason to mix the news in.
    await ok('PUT', url(), { field: 'read', value: false, expect: true });
    const unread = await get();
    expect(unread.report).toMatchObject({ version: 1, read: null, mark: report.mark });
    expect(unread.document.hash).toBe(read.document.hash);
    expect((await call('POST', url('/export'), {})).statusCode).toBe(409);
    await ok('PUT', url(), { field: 'read', value: true, expect: false, seen: report.mark });
    // Taken up again: with the news, and to be read once more.
    const fresh = await ok<Doc>('POST', url('/document/refresh'));
    expect(fresh.news).toBe(false);
    expect(plain(fresh.doc)).not.toBe(plain(read.document.doc));
    expect((await get()).report).toMatchObject({ version: null, read: null });
    // The version is as it was given.
    const kept = await ok<{ sheet: { doc: DocNode } }>('GET', url('/versions/1'));
    expect(plain(kept.sheet.doc)).toBe(plain(read.document.doc));
  });

  it('starts the next report as the server writes it, and takes the edited one up again with «Gå tilbake»', async () => {
    await change((d) =>
      edit(d, 'ramme/tittel', (n) => ({ ...n, content: [text('Vår eigen tittel')] })),
    );
    const before = await get();
    await ok('POST', url('/new'), { number: 1 });
    const next = await get();
    expect(next.document.own).toEqual([]);
    expect(plain(find(next.document.doc, 'ramme/tittel'))).toMatch(/^IT-status for /);
    await ok('POST', url('/back'), { number: 2 });
    expect((await get()).document.hash).toBe(before.document.hash);
    const all = await reset(['alt']);
    expect(all.own).toEqual([]);
    expect(plain(all.doc)).not.toContain('Eit avsnitt til.');
  });

  it('forgets a finding that is deleted with its source, also in the report before this one', async () => {
    const { id } = await item('Ingen testa kopi');
    const secret = [{ type: 'paragraph', content: [text('Løyndom om kopien.', 'bold')] }];
    await change((d) => edit(d, keyFor(d, 'funn', id), (n) => ({ ...n, content: secret }), 'c'));
    await change((d) => edit(d, 'samandrag/1', (n) => ({ ...n, content: [text('Mine ord.')] })));
    const { number } = (await get()).report;
    const raw = async () =>
      JSON.stringify(
        await t.prisma.clientReport.findUniqueOrThrow({
          where: { client_id: client },
          select: { doc: true, former_doc: true },
        }),
      );
    await ok('POST', url('/new'), { number });
    expect(await raw()).toContain('Løyndom');
    const { highlight_id } = await t.prisma.clientReportItem.findUniqueOrThrow({ where: { id } });
    await t.prisma.$transaction((tx) =>
      dropFindings(tx, [client], () => tx.clientHighlight.delete({ where: { id: highlight_id } })),
    );
    expect(await raw()).not.toContain('Løyndom');
    expect(await raw()).toContain('Mine ord.');
    await ok('POST', url('/back'), { number: number + 1 });
    expect(await says('samandrag/1')).toBe('Mine ord.');
  });
});
