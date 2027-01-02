// What the charts of the portal show (2.45), what is said on a slide (2.47), and the templates that come with Varde
// (2.46): each is filled for a client with everything and for one with nothing.
import { describe, expect, it } from 'vitest';
import { canonical, type DocNode, plain, walk } from '@varde/schema/report-doc';
import { grafAv, grafTom } from '@varde/schema/report-graf';
import { type Material, utfyll } from '@varde/schema/report-mal';
import { composeCharts } from '../../src/modules/insight/report-charts.js';
import { cleanDoc } from '../../src/modules/insight/report-doc-clean.js';
import { docOf } from '../../src/modules/insight/report-doc-compose.js';
import { short, slideParts, wordsOf } from '../../src/modules/insight/report-material.js';
import {
  composeSheet,
  type SheetInput,
  type SheetItem,
} from '../../src/modules/insight/report-sheet.js';
import { STANDARD } from '../../src/modules/insight/report-templates.js';
import { delarAv } from '@varde/schema/report-mal';

const item = (id: string, over: Partial<SheetItem>): SheetItem => ({
  id,
  origin: 'dok',
  level: 'bor',
  area: 'nett',
  due: 'tre',
  title: `Funn ${id}`,
  action: `Gjer ${id}`,
  comment: `Om ${id}. Det er viktig.`,
  status: 'utkast',
  active: true,
  round: null,
  talk: null,
  ...over,
});
const review = {
  id: 'r',
  held_on: '2026-11-02',
  points: [
    { id: 'a', group: 'Nettverk', text: 'Gjestenett', state: 'avvik' as const },
    { id: 'b', group: 'Nettverk', text: 'Brannmur', state: 'ok' as const },
    { id: 'c', group: 'Backup', text: 'Test', state: null },
  ],
  in_order: 'Brannmuren er ny',
  unchecked: 'Skrivaren',
};
const input = (items: SheetItem[], over: Partial<SheetInput> = {}): SheetInput => ({
  client: 'Fjordbruk AS',
  now: new Date('2027-01-02T10:00:00Z'),
  sections: {
    ...{ samandrag: true, tal: true, endring: true, tiltak: true, funn: true },
    ...{ bra: true, uvisst: true, vidare: true, grunnlag: true },
  },
  items,
  latest: null,
  rounds: new Map(),
  k: 3,
  sprak: { ordsett: 'handling', kunde: 'poeng' },
  next: { planned: true, meeting: null },
  ...over,
});
const items = [
  item('1', { level: 'kritisk', due: 'no', review }),
  item('2', {}),
  item('3', { area: 'backup', due: null }),
  item('4', { level: 'ok', due: null, action: '', title: 'Alle har MFA' }),
];
const themes = [
  { label: 'Passord', mean: 0.6, critical: 0.1 },
  { label: 'Phishing', mean: 2.1, critical: 0.62 },
  { label: 'For få svar', mean: null, critical: null },
];
const trend = [
  { name: 'Vår', closed: '2026-04-20', mean: 1.5, critical: 0.4 },
  { name: 'Haust', closed: '2026-11-14', mean: 0.9, critical: 0.2 },
];
const plan = { done: 2, open: 3, dropped: 4 };
const charts = (sprak: SheetInput['sprak'] = { ordsett: 'handling', kunde: 'poeng' }) =>
  composeCharts({ sheet: composeSheet(input(items, { sprak })), themes, trend, plan });

describe('the charts of the portal', () => {
  it('count the findings, the measures, the control points and the plan as the report does', () => {
    const c = charts();
    expect(c.niva!.rader).toEqual([
      ['Må følgjast opp', 1],
      ['Bør rettast', 2],
      ['I orden', 1],
    ]);
    expect(c.niva!.fargar).toEqual(['raud', 'gul', 'gron']);
    expect(c.omrade!.rader).toEqual([
      ['Nettverk', 1, 1],
      ['Backup og beredskap', 0, 1],
    ]);
    expect(c.frist!.rader).toEqual([
      ['Så snart som mogleg', 1],
      ['Innan tre månader', 1],
      ['Innan seks månader', 0],
      ['Utan frist', 1],
    ]);
    expect(c.kontroll!.rader).toEqual([
      ['Nettverk', 1, 1, 0],
      ['Backup', 0, 0, 1],
    ]);
    // What is taken out of the plan is no part of it.
    expect(c.plan!.rader).toEqual([
      ['Gjennomført', 2],
      ['Ikkje starta', 3],
    ]);
  });
  it('give points or shares as the client gets them, the weakest first, and nothing that is hidden', () => {
    const points = charts();
    expect(points.tema!.rader).toEqual([
      ['Phishing', 30],
      ['Passord', 80],
    ]);
    expect(points.utvikling!.rader).toEqual([
      ['april 2026', 50],
      ['nov. 2026', 70],
    ]);
    expect(points.samla!.rader).toEqual([['nov. 2026', 70]]);
    const words = charts({ ordsett: 'farge', kunde: 'ord' });
    expect(words.tema).toMatchObject({
      eining: '%',
      rader: [
        ['Phishing', 62],
        ['Passord', 10],
      ],
    });
    expect(words.niva!.rader[0]![0]).toBe('Raud');
    expect(JSON.stringify(words)).not.toContain('poeng');
  });
  it('are not there for a client with nothing', () => {
    const none = { sheet: composeSheet(input([])), themes: [], trend: [], plan: {} };
    expect(composeCharts(none)).toEqual({});
    const once = composeCharts({ ...none, trend: trend.slice(1) });
    expect(Object.keys(once)).toEqual(['samla']);
  });
});

const material = (given: SheetItem[], full: boolean): Material => {
  const sheet = composeSheet(input(given));
  const doc = docOf(sheet);
  return {
    ord: wordsOf('Fjordbruk AS', new Date('2027-01-02T10:00:00Z')),
    grafar: full ? charts() : {},
    rapport: delarAv(doc),
    presentasjon: slideParts(sheet, doc),
  };
};

describe('the report said on a slide', () => {
  it('says the most serious first, in a sentence or two, and has no keys of the report', () => {
    const { presentasjon: s } = material(items, true);
    expect(s.funn!.map((n) => [n.attrs!.nivaa, plain(n.content![0])])).toEqual([
      ['kritisk', 'Funn 1'],
      ['bor', 'Funn 2'],
      ['bor', 'Funn 3'],
    ]);
    expect(s.bra!.map((n) => plain(n.content![0]))).toEqual(['Alle har MFA', 'Brannmuren er ny']);
    expect(JSON.stringify(s)).not.toMatch(/"(key|item)"/);
  });
  it('shortens at a sentence, else at a word', () => {
    expect(short('Kort tekst.')).toBe('Kort tekst.');
    expect(short('Ein setning. Ein til som er lang.', 20)).toBe('Ein setning.');
    expect(short('Mange ord utan punktum i det heile', 16)).toBe('Mange ord utan …');
  });
  it('has words for the client and the month', () => {
    expect(wordsOf('Fjordbruk AS', new Date('2026-12-31T23:30:00Z'))).toMatchObject({
      kunde: 'Fjordbruk AS',
      månad: 'Januar 2027',
      dato: '1. januar 2027',
      år: '2027',
    });
  });
});

describe('the templates that come with Varde', () => {
  it.each(STANDARD.map((t) => [`${t.kind} ${t.name}`, t] as const))(
    '%s is a document the editor can hold, for a client with everything and with nothing',
    (_, t) => {
      const slides = t.kind === 'presentasjon';
      const clean = cleanDoc(t.doc, { mal: true, slides });
      expect(canonical(cleanDoc(clean, { mal: true, slides }))).toBe(canonical(clean));
      expect([...walk(clean)].length).toBe([...walk(t.doc)].length);
      for (const full of [true, false]) {
        const { doc } = utfyll(t.doc, t.kind, material(full ? items : [], full));
        expect(() => cleanDoc(doc, { slides })).not.toThrow();
        const all = [...walk(doc)];
        expect(all.some((n: DocNode) => n.type === 'flett')).toBe(false);
        expect(JSON.stringify(doc)).not.toContain('{{');
        for (const n of all) if (n.type === 'graf') expect(grafTom(grafAv(n.attrs))).toBe(false);
        // A title and nothing else is a slide that says nothing.
        for (const s of slides ? doc.content! : [])
          if (!s.attrs?.oppsett) expect(s.content!.length).toBeGreaterThan(1);
      }
    },
  );
  it('have a name each', () => {
    expect(new Set(STANDARD.map((t) => t.key)).size).toBe(STANDARD.length);
    expect(new Set(STANDARD.map((t) => `${t.kind}/${t.name}`)).size).toBe(STANDARD.length);
  });
});

describe('what a document may hold', () => {
  const slide = { type: 'lysbilete', attrs: { oppsett: 'x', notat: 'n' }, content: [] };
  it('keeps slides at the top of a presentation, and places in templates', () => {
    const deck = { type: 'doc', content: [slide] };
    expect(cleanDoc(deck, { slides: true })).toEqual({
      type: 'doc',
      content: [{ type: 'lysbilete', attrs: { notat: 'n' } }],
    });
    expect(() => cleanDoc(deck)).toThrow();
    expect(() => cleanDoc({ type: 'doc', content: [] }, { slides: true })).toThrow();
    expect(() =>
      cleanDoc({ type: 'doc', content: [{ type: 'paragraph' }] }, { slides: true }),
    ).toThrow();
    const nested = { type: 'doc', content: [{ ...slide, content: [slide] }] };
    expect(() => cleanDoc(nested, { slides: true })).toThrow();
    const place = { type: 'doc', content: [{ type: 'flett', attrs: { kva: 'funn', maks: 99 } }] };
    expect(() => cleanDoc(place)).toThrow();
    expect(cleanDoc(place, { mal: true }).content).toEqual([
      { type: 'flett', attrs: { kva: 'funn' } },
    ]);
  });
  it('keeps of a chart its numbers and words only', () => {
    const graf = {
      type: 'graf',
      attrs: { key: 'e/1', breidd: 33, form: 'ring', x: 1, rader: [['a', 1]] },
    };
    expect(cleanDoc({ type: 'doc', content: [graf] }).content).toEqual([
      { type: 'graf', attrs: { key: 'e/1', form: 'ring', rader: [['a', 1]] } },
    ]);
  });
});
