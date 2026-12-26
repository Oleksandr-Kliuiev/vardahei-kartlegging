// «Sidan førre rapport» in words (2.41), pure: what is known is said, in one sentence that counts right.
import { describe, expect, it } from 'vitest';
import { type Became, composeSince, type Since } from '../../src/modules/insight/report-since.js';

const p = (became: Became, title: string = became): Since => ({ title, became, now: '' });
const since = (points: Since[], fresh = 0) =>
  composeSince({ saved: '2026-05-04', points, fresh, changes: null });

describe('composeSince', () => {
  it('counts what is put right, what is left and what nobody measured', () => {
    const s = since([p('att'), p('betre'), p('retta'), p('ukjent'), p('att')], 2);
    expect(s.line).toBe(
      'Av dei 5 punkta i rapporten frå 4. mai 2026: 2 er betre eller retta, 2 står att og 1 er ikkje målt på nytt. 2 punkt i denne rapporten er nye.',
    );
    expect(s.good).toBe('Sidan førre rapport er 2 av 5 punkt betre eller retta.');
    // What is put right comes first.
    expect(s.points.map((x) => x.became)).toEqual(['retta', 'betre', 'att', 'att', 'ukjent']);
  });
  it('says only the parts that there are', () => {
    expect(since([p('betre'), p('betre')]).line).toBe(
      'Av dei 2 punkta i rapporten frå 4. mai 2026: 2 er betre.',
    );
    expect(since([p('retta'), p('att')], 1).line).toBe(
      'Av dei 2 punkta i rapporten frå 4. mai 2026: 1 er retta og 1 står att. 1 punkt i denne rapporten er nytt.',
    );
    expect(since([p('att')]).line).toBe(
      'Det var eitt punkt å følgje opp i rapporten frå 4. mai 2026: står att.',
    );
    expect(since([]).line).toBe('Førre rapport er frå 4. mai 2026.');
  });
  it('says that a point was measured without a clear answer, and that one stands but is less serious', () => {
    const s = since([
      p('uvisst'),
      { ...p('att'), turn: 'betre' },
      { ...p('att'), turn: 'svakare' },
    ]);
    expect(s.line).toContain('2 står att og 1 er uvisst.');
    expect(s.points.map((x) => x.word)).toEqual([
      'Betre, men står att',
      'Svakare enn sist',
      'Uvisst',
    ]);
  });
  it('does not call it good when nothing is put right', () => {
    expect(since([p('att'), p('ukjent')]).good).toBeNull();
  });
});
