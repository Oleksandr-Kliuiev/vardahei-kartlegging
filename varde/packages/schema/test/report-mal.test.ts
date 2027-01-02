// Charts and templates of reports and presentations (2.45, 2.46): the numbers of a chart as they are kept, a template
// filled for a client, and a document of a client made into a template with nothing of the client left in it.
import { describe, expect, it } from 'vitest';
import { canonical, type DocNode, plain } from '../src/report-doc.js';
import {
  fargeAv,
  fyllGraf,
  GRAF_ORD,
  type Grafar,
  grafAttrs,
  grafAv,
  grafTekst,
  grafTom,
  talTekst,
} from '../src/report-graf.js';
import { delarAv, friskOpp, malAv, type Material, utfyll } from '../src/report-mal.js';

const text = (t: string): DocNode => ({ type: 'text', text: t });
const p = (t: string, key?: string): DocNode => ({
  type: 'paragraph',
  ...(key ? { attrs: { key } } : {}),
  content: [text(t)],
});
const h = (t: string, key?: string, level = 2): DocNode => ({
  type: 'heading',
  attrs: { level, ...(key ? { key } : {}) },
  content: [text(t)],
});
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });
const flett = (kva: string, maks?: number): DocNode => ({
  type: 'flett',
  attrs: { kva, ...(maks ? { maks } : {}) },
});
const graf = (attrs: Record<string, unknown>): DocNode => ({ type: 'graf', attrs });
const slide = (...content: DocNode[]): DocNode => ({ type: 'lysbilete', attrs: {}, content });

const grafar: Grafar = {
  niva: {
    form: 'ring',
    tittel: 'Funna i rapporten',
    merknad: '',
    eining: '',
    maks: null,
    serier: ['Funn'],
    fargar: ['raud', 'gul'],
    rader: [
      ['Må følgjast opp', 2],
      ['Bør rettast', 3],
    ],
  },
};
const m: Material = {
  ord: { kunde: 'Fjordbruk AS', månad: 'Januar 2027' },
  grafar,
  rapport: {
    hovud: [h('IT-status for Fjordbruk AS', 'ramme/tittel', 1)],
    tiltak: [h('Prioriterte tiltak', 'tiltak/h'), p('Slå på MFA', 'tiltak/no/1')],
    fot: [p('Vardahei IT', 'ramme/fot')],
  },
  presentasjon: { funn: [p('Eitt'), p('To'), p('Tre')] },
};

describe('a chart as the document keeps it', () => {
  it('keeps what it knows and nothing else, with a number or nothing in every cell', () => {
    const g = grafAv({
      form: 'kake',
      kjelde: 'https://evil.test',
      tittel: '  Tal\n\u0000frå oss ',
      serier: ['A', 'B'],
      fargar: ['raud', 'rosa'],
      rader: [['Ein', 1.005, '2'], ['To', Infinity], 'tull'],
      onclick: 'x',
    });
    expect(g).toEqual({
      form: 'soyle',
      kjelde: null,
      tittel: 'Tal frå oss',
      merknad: '',
      eining: '',
      maks: null,
      serier: ['A', 'B'],
      fargar: ['raud', 'blaa'],
      rader: [
        ['Ein', 1, null],
        ['To', null, null],
        ['', null, null],
      ],
    });
  });
  it('has the same fingerprint whatever order a database keeps its fields in', () => {
    const a = graf({ form: 'ring', ...grafAttrs(grafAv({ ...grafar.niva })) });
    const b = graf(Object.fromEntries(Object.entries(a.attrs!).reverse()));
    expect(canonical(a)).toBe(canonical(b));
  });
  it('says its numbers in words, as they are written in Norwegian', () => {
    expect(talTekst(-12345.5)).toBe('−12\u00a0345,5');
    expect(talTekst(1234)).toBe('1234');
    expect(grafTekst({ tittel: 'Del', eining: '%', serier: ['x'], rader: [['Ja', 40]] })).toBe(
      'Del\nJa: 40\u00a0%',
    );
    expect(plain(graf({ ...grafar.niva }))).toContain('Må følgjast opp: 2');
  });
  it('is empty without a number, and a ring also when all of it is zero', () => {
    expect(grafTom(grafAv({ rader: [['Ein', null]] }))).toBe(true);
    expect(grafTom(grafAv({ rader: [['Ein', 0]] }))).toBe(false);
    expect(grafTom(grafAv({ form: 'ring', rader: [['Ein', 0]] }))).toBe(true);
  });
  it('gives a series its colour whatever else is there, and the parts of a ring one each', () => {
    const two = grafAv({ serier: ['A', 'B'], fargar: ['raud', 'gul'], rader: [['x', 1, 2]] });
    expect([fargeAv(two, 5, 0), fargeAv(two, 0, 1)]).toEqual(['raud', 'gul']);
    const ring = grafAv({
      form: 'ring',
      serier: ['n'],
      rader: [
        ['a', 1],
        ['b', 2],
      ],
    });
    expect([fargeAv(ring, 0), fargeAv(ring, 1)]).toEqual(['blaa', 'oransje']);
  });
});

describe('a chart with its numbers from the portal', () => {
  it('has the numbers of today, the form that suits them and the title somebody has written', () => {
    const attrs = { key: 'e/1', breidd: 50, kjelde: 'niva', form: 'kolonne', tittel: 'Min tittel' };
    const g = fyllGraf({ ...attrs, rader: [['Gamalt', 99]] }, grafar);
    expect(g).toMatchObject({ key: 'e/1', breidd: 50, form: 'kolonne', tittel: 'Min tittel' });
    expect(g.rader).toEqual(grafar.niva!.rader);
    // A line says nothing of parts of a whole.
    expect(fyllGraf({ kjelde: 'niva', form: 'linje' }, grafar).form).toBe('ring');
  });
  it('explains the scale it has now, and keeps a title that is taken away', () => {
    const shares = { niva: { ...grafar.niva!, merknad: GRAF_ORD.risiko } };
    const was = { kjelde: 'niva', tittel: '', merknad: GRAF_ORD.poeng };
    expect(fyllGraf(was, shares)).toMatchObject({ tittel: '', merknad: GRAF_ORD.risiko });
    expect(fyllGraf({ ...was, merknad: 'Mitt' }, shares).merknad).toBe('Mitt');
  });
  it('is left empty by a source with nothing to say, and one of our own is not touched', () => {
    const gone = fyllGraf({ kjelde: 'tema', rader: [['x', 1]], serier: ['y'] }, grafar);
    expect(grafTom(grafAv(gone))).toBe(true);
    const own = { rader: [['x', 1]] };
    expect(fyllGraf(own, grafar)).toBe(own);
  });
});

describe('a template filled for a client', () => {
  it('puts the parts of the report in with their keys, so they go on following the findings', () => {
    const mal = doc(flett('hovud'), p('Hei {{kunde}}, {{ Månad }}, {{ukjend}}'), flett('tiltak'));
    const { doc: out, manglar } = utfyll(mal, 'rapport', m);
    expect(out.content!.map((n) => n.attrs?.key)).toEqual([
      'ramme/tittel',
      undefined,
      'tiltak/h',
      'tiltak/no/1',
    ]);
    expect(plain(out.content![1])).toBe('Hei Fjordbruk AS, Januar 2027, {{ukjend}}');
    expect(manglar).toEqual([]);
  });
  it('leaves out what the client has nothing of, with the column, the heading and the slide it had', () => {
    const report = doc(
      h('Utviklinga'),
      graf({ kjelde: 'utvikling' }),
      h('Funna'),
      {
        type: 'kolonnar',
        content: [
          { type: 'kolonne', content: [graf({ kjelde: 'niva' })] },
          { type: 'kolonne', content: [graf({ kjelde: 'frist' })] },
        ],
      },
      flett('fot'),
    );
    const out = utfyll(report, 'rapport', m);
    expect(out.doc.content!.map((n) => n.type)).toEqual(['heading', 'graf', 'paragraph']);
    expect(plain(out.doc.content![0])).toBe('Funna');
    expect(out.manglar.sort()).toEqual(['graf:frist', 'graf:utvikling']);

    const deck = doc(
      slide(h('Utviklinga'), graf({ kjelde: 'utvikling' })),
      slide(h('Funn'), flett('funn', 2)),
      slide(h('Blanda'), flett('tiltak'), graf({ kjelde: 'niva' })),
      slide(h('Eige'), p('Tekst')),
    );
    const slides = utfyll(deck, 'presentasjon', m).doc.content!;
    expect(slides.map((s) => plain(s.content![0]))).toEqual(['Funn', 'Blanda', 'Eige']);
    expect(slides[0]!.content!.slice(1).map((n) => [plain(n), n.attrs?.key])).toEqual([
      ['Eitt', 'm/funn/2/0'],
      ['To', 'm/funn/2/1'],
    ]);
  });
});

describe('slides fetched again', () => {
  it('renews what came from the report and the portal, and nothing somebody has written', () => {
    const mal = doc(slide(h('Funn'), flett('funn', 2), p('Eigen tekst'), graf({ kjelde: 'niva' })));
    const first = utfyll(mal, 'presentasjon', m).doc;
    const later: Material = {
      ...m,
      grafar: { niva: { ...grafar.niva!, rader: [['Bør rettast', 1]] } },
      presentasjon: { funn: [p('Nytt')] },
    };
    const inside = friskOpp(first, later).content![0]!.content!;
    expect(inside.slice(0, 3).map(plain)).toEqual(['Funn', 'Nytt', 'Eigen tekst']);
    expect(inside[3]!.attrs!.rader).toEqual([['Bør rettast', 1]]);
    // Nothing there any more: what stood there stands.
    const none = friskOpp(first, { ...later, grafar: {}, presentasjon: {} });
    expect(canonical(none)).toBe(canonical(first));
  });
});

describe('a template made of a document', () => {
  it('has places for what Varde writes, and no name, number or picture of the client', () => {
    const report = doc(
      ...m.rapport.hovud!,
      p('Kjære Fjordbruk AS', 'e/1'),
      ...m.rapport.tiltak!,
      graf({ key: 'e/2', ...fyllGraf({ kjelde: 'niva' }, grafar) }),
      graf({ key: 'e/3', tittel: 'Saker hos Fjordbruk AS', serier: ['n'], rader: [['Jan', 12]] }),
      { type: 'bilete', attrs: { key: 'e/4', bilete: 'x' } },
      ...m.rapport.fot!,
    );
    const mal = malAv(report, 'rapport', { kunde: 'Fjordbruk AS' });
    expect(mal.content!.map((n) => n.attrs?.kva ?? n.type)).toEqual([
      'hovud',
      'paragraph',
      'tiltak',
      'graf',
      'graf',
      'fot',
    ]);
    const all = JSON.stringify(mal);
    expect(all).not.toContain('Fjordbruk');
    expect(all).not.toContain('12');
    expect(all).not.toContain('"key"');
    expect(plain(mal.content![1])).toBe('Kjære {{kunde}}');
    // The title is Varde's own: the next client gets the one that suits it.
    expect(mal.content![3]!.attrs).toMatchObject({ form: 'ring', kjelde: 'niva' });
    expect(mal.content![3]!.attrs).not.toHaveProperty('tittel');
    // And back again for the same client: the same report.
    expect(utfyll(mal, 'rapport', m).doc.content!.map((n) => n.type)).toEqual([
      ...['heading', 'paragraph', 'heading', 'paragraph', 'graf', 'graf', 'paragraph'],
    ]);
  });
  it('makes slides into places that ask for as much as they did', () => {
    const mal = doc(slide(h('Funn'), flett('funn', 2)), slide(h('Meir'), flett('funn', 3)));
    const back = malAv(utfyll(mal, 'presentasjon', m).doc, 'presentasjon', {});
    expect(canonical(back)).toBe(canonical(mal));
  });
  it('knows the parts of a report by their keys', () => {
    const parts = delarAv(doc(...m.rapport.hovud!, p('Eige', 'e/9'), ...m.rapport.tiltak!));
    expect(Object.keys(parts)).toEqual(['hovud', 'tiltak']);
    expect(parts.tiltak).toHaveLength(2);
  });
});
