// «Dette har endra seg» on the client's sheet: only what was measured twice, in the words the client gets, and the
// bad news as plainly as the good.
import { describe, expect, it } from 'vitest';
import { type ChangeInput, composeChanges } from '../../src/modules/plans/plan-change.js';
import { type Point, turned } from '../../src/modules/plans/tech-checks.js';

type Survey = ChangeInput['surveys'][number];
const survey = (over: Partial<Survey> = {}): Survey => ({
  id: 'r2',
  name: 'Tryggleik haust',
  closed: '2026-11-02',
  template: 'tryggleik',
  respondents: 14,
  zone: { mean: 0.78, zone: 1, critical: 0.23 },
  change: {
    before: 0.96,
    now: 0.78,
    round: 'Tryggleik vår',
    before_zone: 1,
    before_critical: 0.31,
  },
  themes: [],
  findings: [],
  hidden_groups: [],
  ...over,
});
const base: ChangeInput = {
  surveys: [],
  sprak: { ordsett: 'handling', kunde: 'poeng' },
  checks: null,
  turned: { fixed: [], lost: [] },
};
const line = (text: string) => ({ group: 'Nettverk', text });

describe('composeChanges', () => {
  it('says nothing when nothing was measured twice: a client is not told that something is missing', () => {
    expect(composeChanges(base)).toBeNull();
    expect(
      composeChanges({
        ...base,
        surveys: [survey({ change: null })],
        checks: { count: 0, before: 0, now: 0 },
      }),
    ).toBeNull();
  });

  it('puts the survey and the control points side by side, before and now', () => {
    const c = composeChanges({
      ...base,
      surveys: [survey()],
      checks: { count: 14, before: 5, now: 11 },
      turned: { fixed: [line('Gjestenettet er skilt')], lost: [] },
    })!;
    expect(c.title).toBe('Dette er blitt betre');
    expect(c.rows.map((r) => [r.before, r.before_when, r.now, r.now_when, r.word])).toEqual([
      ['5 av 14 i orden', 'Første gong', '11 av 14 i orden', 'Sist', 'Betre'],
      ['68 av 100 poeng', 'Tryggleik vår', '74 av 100 poeng', 'Tryggleik haust', 'Betre'],
    ]);
    expect(c.fixed).toEqual({ points: ['Gjestenettet er skilt'], more: 0 });
    expect(c.note).toContain('ikkje nødvendigvis dei same personane');
  });

  it('is no good news when one thing slid, and says which', () => {
    const c = composeChanges({
      ...base,
      surveys: [survey({ change: { ...survey().change!, before: 0.6 } })],
      checks: { count: 14, before: 5, now: 11 },
      turned: { fixed: [], lost: [line('Diskane er krypterte')] },
    })!;
    expect(c.title).toBe('Dette har endra seg');
    expect(c.rows.map((r) => r.word)).toEqual(['Betre', 'Svakare']);
    expect(c.lost.points).toEqual(['Diskane er krypterte']);
    // All measured things rose, yet a point was lost: still not «betre» as a whole.
    expect(
      composeChanges({
        ...base,
        checks: { count: 3, before: 1, now: 2 },
        turned: c && { fixed: [], lost: [line('x')] },
      })!.title,
    ).toBe('Dette har endra seg');
  });

  it('gives a client without points the words and the share with high risk, and judges by that share', () => {
    const c = composeChanges({
      ...base,
      surveys: [survey()],
      sprak: { ordsett: 'handling', kunde: 'ord' },
    })!;
    expect(c.rows[0]).toMatchObject({
      before: 'Bør rettast · 31 % av svara har høg risiko',
      now: 'Bør rettast · 23 % av svara har høg risiko',
      word: 'Betre',
    });
    expect(JSON.stringify(c)).not.toContain('poeng');
  });

  it('names twelve points and counts the rest', () => {
    const fixed = Array.from({ length: 15 }, (_, i) => line(`Punkt ${i + 1}`));
    const c = composeChanges({
      ...base,
      checks: { count: 15, before: 0, now: 15 },
      turned: { fixed, lost: [] },
    })!;
    expect(c.fixed.points).toHaveLength(12);
    expect(c.fixed.more).toBe(3);
  });
});

describe('turned', () => {
  const p = (id: string, state: Point['state'], text = id): Point => ({
    id,
    group: 'G',
    text,
    state,
  });
  it('compares the first answer with the last; not checked and not relevant are no answers', () => {
    const t = turned([
      [p('a', 'avvik'), p('b', 'ok'), p('c', null), p('d', 'avvik'), p('e', 'avvik')],
      [p('a', 'avvik'), p('b', 'ok'), p('c', 'ok'), p('d', 'ikkje_aktuelt'), p('e', 'ok')],
      [p('a', 'ok'), p('b', 'avvik'), p('c', 'ok'), p('d', null), p('e', 'avvik')],
    ]);
    expect(t.fixed.map((x) => x.text)).toEqual(['a']);
    expect(t.lost.map((x) => x.text)).toEqual(['b']);
  });
});
