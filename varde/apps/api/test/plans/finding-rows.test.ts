// The common list of findings (2.34), pure: highlights are put on what was found, and nothing that is in the
// report is missing from the list.
import { describe, expect, it } from 'vitest';
import { type Found, findingRows, type Marked } from '../../src/modules/plans/finding-rows.js';

const found = (key: string, rest: Partial<Found> = {}): Found => ({
  key,
  kind: key.split(':')[0] as Found['kind'],
  ref: {},
  level: 'bor',
  opportunity: false,
  title: key,
  advice: 'Gjer noko.',
  why: 'Difor.',
  note: '',
  place: '',
  detail: '',
  source: { id: 'r', name: 'Runde', day: null },
  plan: null,
  ...rest,
});
const marked = (kind: string, source: string, rest: Partial<Marked> = {}): Marked => ({
  id: `h-${source}`,
  kind,
  source,
  level: 'bor',
  title: source,
  ref: { a: 1 },
  item: { included: true, title: null, action: '', comment: '' },
  ended: false,
  older: false,
  saved: null,
  ...rest,
});
const extra = (m: Marked) => ({
  source: { id: null, name: `frå ${m.source}`, day: null },
  plan: null,
  advice: 'Frå kjelda.',
  why: '',
  note: '',
  place: '',
  detail: '',
});

describe('findingRows', () => {
  it('sorts by level, then by where it was found, and keeps the order inside', () => {
    const rows = findingRows(
      [
        found('interview:q1', { level: 'kritisk' }),
        found('tech:t1', { level: 'kritisk' }),
        found('tech:t2'),
        found('finding:f1'),
        found('finding:f2', { level: 'kritisk' }),
        found('tech:t3', { level: 'kritisk' }),
      ],
      [],
      extra,
    );
    expect(rows.map((r) => r.key)).toEqual([
      'finding:f2',
      'tech:t1',
      'tech:t3',
      'interview:q1',
      'finding:f1',
      'tech:t2',
    ]);
    expect(rows.every((r) => !r.in_report && r.highlight === null)).toBe(true);
  });
  it('says what the report has: its level, its title and its measure, and whether it is ticked', () => {
    const [a, b, c] = findingRows(
      [found('tech:a'), found('tech:b'), found('tech:c')],
      [
        marked('tech', 'a', {
          level: 'kritisk',
          item: {
            included: true,
            title: 'Eigen tittel',
            action: 'Eige tiltak.',
            comment: 'Skriven.',
          },
        }),
        marked('tech', 'b', {
          title: null,
          item: { included: false, title: null, action: '', comment: '' },
        }),
        // Marked, and the report not read since: it will be in it.
        marked('tech', 'c', { item: null }),
      ],
      extra,
    );
    expect(a).toMatchObject({
      level: 'kritisk',
      title: 'Eigen tittel',
      advice: 'Eige tiltak.',
      // Somebody has written under it: the portal's own words are not what the client reads.
      why: '',
      in_report: true,
    });
    expect(b).toMatchObject({ title: 'tech:b', advice: 'Gjer noko.', in_report: false });
    expect(c).toMatchObject({ in_report: true, highlight: 'h-c' });
  });
  it('says that what was in an ended report is out of this one, with its words kept there', () => {
    const [a] = findingRows(
      [found('tech:a')],
      [
        marked('tech', 'a', {
          ended: true,
          item: { included: true, title: null, action: 'Same tiltak.', comment: 'Sagt.' },
          saved: { version: 'v', fields: 'kommentar' },
        }),
      ],
      extra,
    );
    expect(a).toMatchObject({
      in_report: false,
      ended: true,
      saved: null,
      advice: 'Same tiltak.',
      highlight: 'h-a',
    });
  });
  it('gives a highlight from elsewhere its own row, also when its source is gone', () => {
    const rows = findingRows(
      [found('finding:ny')],
      [marked('document', 'd1'), marked('finding', 'gamal', { title: null, older: true })],
      extra,
    );
    // A later round measures a survey finding again; the words of a document nobody does.
    expect(rows.map((r) => r.older ?? false)).toEqual([false, true, false]);
    expect(rows.map((r) => [r.key, r.title, r.source.name, r.ref])).toEqual([
      ['finding:ny', 'finding:ny', 'Runde', {}],
      ['finding:gamal', 'Kjelda er ikkje tilgjengeleg lenger', 'frå gamal', { a: 1 }],
      // The words of a document are marked in the document, not here.
      ['document:d1', 'd1', 'frå d1', null],
    ]);
  });
});
