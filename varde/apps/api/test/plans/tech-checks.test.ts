// Lists of control points (2.30): text in, points out, and what stays the same when people rewrite them.
import { describe, expect, it } from 'vitest';
import {
  byGroup,
  change,
  type CheckState,
  countPoints,
  lastSeen,
  listText,
  mergeList,
  parseList,
  type Point,
  readPoints,
  SUGGESTED,
} from '../../src/modules/plans/tech-checks.js';

const points = (text: string, answers: (CheckState | null)[] = []): Point[] =>
  mergeList([], parseList(text)).points.map((p, i) => ({ ...p, state: answers[i] ?? null }));

describe('a list as text', () => {
  it('reads groups and points, and writes them back the same', () => {
    const text = '# Nett\nGjestenettet er skilt\n\n# Kasse\nKassa har eige nett';
    expect(listText(parseList(text))).toBe(text);
    expect(listText(parseList(SUGGESTED))).toBe(SUGGESTED);
    expect(parseList('Utan gruppe')).toEqual([{ group: 'Kontrollpunkt', text: 'Utan gruppe' }]);
    expect(listText(parseList('Utan gruppe'))).toBe('Utan gruppe');
    expect(parseList('')).toEqual([]);
  });
  it('gathers a group written in two places, so the text reads back as it is stored', () => {
    const stored = listText(parseList('# A\nein\n# B\nto\n# A\ntre'));
    expect(stored).toBe('# A\nein\ntre\n\n# B\nto');
    expect(listText(parseList(stored))).toBe(stored);
  });
});

describe('a list that is rewritten', () => {
  const now = points(
    '# Nett\nGjestenettet er skilt frå kontoret\nAlle svitsjar og aksesspunkt har passord\nBackup er testa',
    ['ok', 'avvik', 'ok'],
  );
  const rewrite = (text: string) => mergeList(now, parseList(text));
  it('keeps the answer of a point that moved, and never gives one to other words', () => {
    const next = rewrite(
      '# Trådlaust\nGjestenettet er skilt frå kontoret.\n# Kopi\nBackup er kryptert\nSkrivaren er oppdatert',
    );
    expect(next.points.map((p) => [p.group, p.state])).toEqual([
      ['Trådlaust', 'ok'],
      ['Kopi', null],
      ['Kopi', null],
    ]);
    expect(next.points[0]!.id).toBe(now[0]!.id);
    // It says which may be the old one in new words; a human decides.
    expect(next.reworded).toEqual([
      { id: next.points[1]!.id, text: 'Backup er kryptert', was: 'Backup er testa', state: 'ok' },
    ]);
    expect(rewrite('')).toEqual({ points: [], reworded: [] });
  });
  it('asks of the one that is most like it, whatever the order of the lines', () => {
    const { points: next, reworded } = rewrite(
      '# Nett\nAlle ruterar har passord\nAlle svitsjar og alle aksesspunkt har eigne passord',
    );
    expect(next.map((p) => p.state)).toEqual([null, null]);
    expect(reworded.map((w) => [w.was, w.text])).toContainEqual([
      'Alle svitsjar og aksesspunkt har passord',
      'Alle svitsjar og alle aksesspunkt har eigne passord',
    ]);
  });
  it('drops nothing that is a point of its own', () => {
    expect(
      parseList('1. etasje har eige nett\n2. etasje har eige nett').map((p) => p.text),
    ).toEqual(['1. etasje har eige nett', '2. etasje har eige nett']);
    expect(
      parseList('1. Alle har MFA\n2) alle har lås\n• Døra er låst').map((p) => p.text),
    ).toEqual(['Alle har MFA', 'alle har lås', 'Døra er låst']);
    const twice = points('# Hovudbygg\nDøra er låst\n# Anneks\nDøra er låst', ['ok', 'avvik']);
    expect(twice).toHaveLength(2);
    expect(mergeList(twice, parseList(listText(twice))).points).toEqual(twice);
    // Over two reviews each keeps to its own building.
    const later = points('# Hovudbygg\nDøra er låst\n# Anneks\nDøra er låst', ['ok', 'ok']);
    expect(change([twice, later])).toEqual({ count: 2, before: 1, now: 2 });
  });
});

describe('over several reviews', () => {
  it('a longer list is no step back: only points answered twice are compared', () => {
    const first = points('A er bra\nB er bra', ['avvik', 'ok']);
    const second = points('A er bra\nC er bra\nD er bra\nE er bra', ['ok', 'avvik', 'avvik', null]);
    expect(change([first, second])).toEqual({ count: 1, before: 0, now: 1 });
    expect(countPoints(lastSeen([first, second]))).toEqual({
      ok: 2,
      avvik: 2,
      ukjent: 1,
      total: 5,
    });
    expect(change([first])).toEqual({ count: 0, before: 0, now: 0 });
  });
  it('an answer from an earlier time holds until somebody looks again', () => {
    const first = points('A er bra', ['avvik']);
    expect(lastSeen([first, points('A er bra')])[0]!.state).toBe('avvik');
    // One that was never answered and is on no list now, is nobody's open question.
    expect(lastSeen([points('Gløymt punkt'), points('A er bra', ['ok'])])).toHaveLength(1);
  });
  it('what does not apply is not counted, by group either', () => {
    const list = points('# X\nein\nto\n# Y\ntre', ['ok', 'ikkje_aktuelt', 'ikkje_aktuelt']);
    expect(byGroup(list)).toEqual([{ group: 'X', ok: 1, avvik: 0, ukjent: 0, total: 1 }]);
  });
});

it('reads what is stored and nothing else', () => {
  expect(readPoints({ mfa: 'ok' })).toEqual([]);
  expect(readPoints([{ id: 'x', text: 'A', state: 'kanskje' }, null, { text: 'utan id' }])).toEqual(
    [{ id: 'x', group: 'Kontrollpunkt', text: 'A', state: null }],
  );
});
