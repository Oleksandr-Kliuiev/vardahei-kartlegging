// Charts on the page (2.45): every form is drawn from any numbers without a hole in the drawing, a chart goes along in a
// cut and a paste as it was, and the sheet where the numbers are typed takes what people and Excel write.
import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { DOMParser, DOMSerializer, Node } from '@tiptap/pm/model';
import { GRAF_FORMER, type Graf, grafAttrs, grafAv, type GrafRad } from '@varde/schema/report-graf';
import { limInn, lesTal, tilGraf, tomTabell } from '../src/graf-tabell.js';
import { lines, topp } from '../src/graf-teikn.js';
import { teikn } from '../src/rapport-dokument.js';
import { utvidingar } from '../src/rapport-skjema.js';

const LONG = 'Veit du kven du skal varsle om du trur du har vorte lurt av ein falsk e-post?';
const graf = (over: Partial<Graf>): Graf =>
  grafAv({
    tittel: 'Tittel',
    serier: ['Tal'],
    rader: [
      ['Ein', 3],
      ['To', 5],
    ],
    ...over,
  });
const draw = (g: Graf) => {
  const box = document.createElement('div');
  box.append(teikn('', { type: 'doc', content: [{ type: 'graf', attrs: grafAttrs(g) }] }));
  return box;
};

describe('the drawing', () => {
  const rows: Record<string, Partial<Graf>> = {
    two: {},
    one: { rader: [['Ein', 7]] },
    zero: {
      rader: [
        ['Ein', 0],
        ['To', 4],
      ],
    },
    hole: {
      rader: [
        ['Ein', null],
        ['To', 4],
      ],
    },
    below: {
      rader: [
        ['Ein', -3],
        ['To', 4],
      ],
    },
    long: {
      rader: [
        [LONG, 12],
        ['Superlangtordutanmellomromsomikkjefårplass', 1234567.89],
      ],
    },
    many: { rader: Array.from({ length: 24 }, (_, i): GrafRad => [`Rad ${i}`, i * 7]) },
    series: {
      serier: ['A', 'B', 'C'],
      rader: [
        ['Ein', 1, 2, 3],
        ['To', null, 0, 9],
      ],
    },
    scale: {
      maks: 100,
      eining: '%',
      rader: [
        ['Ein', 140],
        ['To', 40],
      ],
    },
  };
  it.each(GRAF_FORMER)(
    '%s has no hole in it, no style attribute and its numbers in words',
    (form) => {
      for (const [name, over] of Object.entries(rows)) {
        const box = draw(graf({ ...over, form }));
        expect(box.innerHTML, `${form} ${name}`).not.toMatch(/NaN|Infinity|undefined|style=/);
        const svgs = box.querySelectorAll('svg');
        expect(svgs).toHaveLength(2);
        for (const svg of svgs) {
          expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
          expect(svg.getAttribute('aria-label')).toContain('Tittel');
          const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
          expect(w! > 0 && h! > 10 && h! < 2400, `${form} ${name}: ${w}×${h}`).toBe(true);
        }
      }
    },
  );
  it('says that there is nothing to show, and why', () => {
    expect(draw(graf({ rader: [] })).textContent).toBe('TittelGrafen har ingen tal enno.');
    const box = draw(graf({ kjelde: 'tema', rader: [], tittel: '' }));
    expect(box.textContent).toBe('Varde har ingen tal til denne grafen enno.');
  });
  it('shows what stands on the page as text, never as markup', () => {
    const box = draw(graf({ rader: [['<img src=x onerror=alert(1)>', 1]] }));
    expect(box.querySelector('img')).toBeNull();
    expect(box.textContent).toContain('<img src=x');
  });
  it('wraps a name by words, and says that there was more', () => {
    expect(lines('Backup og beredskap', 70, 2)).toEqual(['Backup og', 'beredskap']);
    expect(lines(LONG, 120, 2).at(-1)).toMatch(/…$/);
    expect([0, 3, 33, 100, 101, 1250].map(topp)).toEqual([1, 3, 40, 100, 200, 2000]);
  });
});

describe('a chart in the document', () => {
  const schema = getSchema(utvidingar('', 'rapport'));
  it('is the same after a cut and a paste', () => {
    const attrs = {
      ...grafAttrs(
        graf({ form: 'stabla', kjelde: 'kontroll', serier: ['A', 'B'], rader: [['x', 1, 2]] }),
      ),
      ...{ breidd: 50, just: 'midt', merknad: '' },
    };
    const doc = Node.fromJSON(schema, { type: 'doc', content: [{ type: 'graf', attrs }] });
    const html = document.createElement('div');
    html.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
    const back = DOMParser.fromSchema(schema).parse(html);
    expect(back.firstChild!.attrs).toMatchObject(attrs);
  });
  it('is shown with the numbers of an example in a template, and kept without them', () => {
    const eksempel = { niva: { ...graf({ form: 'ring', tittel: 'Funna' }), kjelde: undefined } };
    const mal = getSchema(utvidingar('', 'rapport', eksempel));
    const doc = Node.fromJSON(mal, {
      type: 'doc',
      content: [
        { type: 'graf', attrs: { kjelde: 'niva' } },
        { type: 'flett', attrs: { kva: 'funn' } },
      ],
    });
    const box = document.createElement('div');
    box.append(DOMSerializer.fromSchema(mal).serializeFragment(doc.content));
    expect(box.querySelectorAll('svg')).toHaveLength(2);
    expect(box.querySelector('.d-flett')!.textContent).toContain('Funn og kommentarar');
    expect(doc.firstChild!.attrs['rader']).toBeNull();
    expect(box.querySelector('figure')!.dataset['graf']).not.toContain('Ein');
  });
});

describe('the numbers as they are typed', () => {
  it('reads a number the way it is written in Norwegian and by a spreadsheet', () => {
    expect(['1 234,5', '40 %', '−3', '1,234.5', '0.25', ' ', '12\u00a0000'].map(lesTal)).toEqual([
      1234.5,
      40,
      -3,
      1234.5,
      0.25,
      null,
      12000,
    ]);
    expect(['ca. 5', '12a'].map(lesTal)).toEqual([undefined, undefined]);
  });
  it('takes a piece of Excel with its names, also when the names are years', () => {
    const t = limInn(tomTabell(), 0, 0, '\t2025\t2026\r\nMFA\t40\t95\r\nBackup\t20\t60\r\n')!;
    expect(tilGraf(t)).toEqual({
      serier: ['2025', '2026'],
      rader: [
        ['MFA', 40, 95],
        ['Backup', 20, 60],
      ],
    });
  });
  it('puts a column of numbers in where it is pasted, and leaves one cell to the field', () => {
    const t = limInn(
      {
        serier: [''],
        rader: [
          ['A', ''],
          ['B', ''],
        ],
      },
      0,
      1,
      '4\n5\n6',
    )!;
    expect(t.rader).toEqual([
      ['A', '4'],
      ['B', '5'],
      ['', '6'],
    ]);
    expect(limInn(tomTabell(), 0, 0, 'Berre eitt ord')).toBeNull();
  });
});
