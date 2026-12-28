// Release rule 8 (2.44, ADR-021): a figure over several questions never gives away a question that is
// hidden beside it. Random surveys with a question asked of a few and answers skipped, released by
// the real privacy.release() and read live; the attacker subtracts every shown question from every
// shown sum of its group.
import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import type { TemplateContent } from '@varde/schema/template/template';
import { scoreDefinitions } from '../../src/modules/surveys/editor-metrics.js';
import {
  PrivacyService,
  type ResponseRow,
  type ResponseSource,
  type ViewCell,
  zoneBounds,
} from '../../src/modules/privacy/privacy.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { LinkedMemorySnapshotStore } from '../support/memory-snapshot-store.js';
import { K, rng } from '../support/subtraction-attack.js';

const QUESTIONS = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
const content = {
  questions: QUESTIONS.map((id) => ({
    id,
    type: 'single',
    part: 'common',
    options: [0, 1, 2, 3].map((score) => ({ id: `s${score}`, score })),
  })),
} as unknown as TemplateContent;
const DEFS = scoreDefinitions('auto.v1.', content);
const ACTOR = { type: 'auto', who: 'system' } as const;

const person = (client: string, role: string, scores: readonly (number | undefined)[]) =>
  ({
    round_client: `r:${client}`,
    client,
    part: 'common',
    role,
    answers: Object.fromEntries(
      scores.flatMap((s, i) => (s === undefined ? [] : [[QUESTIONS[i]!, `s${s}`]])),
    ),
    submitted_day: '2026-12-24',
  }) satisfies ResponseRow;

function privacyOf(rows: readonly ResponseRow[]) {
  const source: ResponseSource = {
    roundMode: () => Promise.resolve('none'),
    read: (q) =>
      Promise.resolve(rows.filter((r) => q.client === undefined || r.client === q.client)),
    count: () => Promise.resolve(rows.length),
  };
  const prisma = {
    auditLog: { create: () => Promise.resolve({}) },
    round: { findUnique: () => Promise.resolve({ id: 'r', status: 'open' }) },
  };
  return new PrivacyService(prisma as unknown as PrismaService, source, {
    k: K,
    exact_counts: ['responses_total'],
  });
}

/** The client's cells: released, and as the live view of an open round shows them. */
async function shown(rows: readonly ResponseRow[], client = 'a') {
  const privacy = privacyOf(rows);
  const cells = await privacy.computeCells('r', 'round_client', DEFS, client);
  const zones = zoneBounds(DEFS);
  const store = new LinkedMemorySnapshotStore();
  const { released } = await privacy.release('r', 'round_client', cells, store, ACTOR, { zones });
  return {
    released: released as unknown as ViewCell[],
    live: await privacy.adminClientCells('r', client, DEFS),
    blind: (
      await privacy.release('r', 'round_client', cells, new LinkedMemorySnapshotStore(), ACTOR)
    ).released as unknown as ViewCell[],
  };
}
const at = (cells: readonly ViewCell[], key: string, group = 'all') => {
  const cell = cells.find((c) => c.metric_key === `auto.v1.${key}` && c.group === group);
  return cell === undefined || cell.suppressed ? undefined : cell;
};

/** Every shown sum less the questions shown in its group: what is left must be nothing. */
function rests(cells: readonly ViewCell[]): string[] {
  return ['mean_score', 'critical_share'].flatMap((kind) =>
    [...new Set(cells.map((c) => c.group))].flatMap((group) => {
      const all = at(cells, `${kind}.all`, group);
      if (!all) return [];
      const parts = QUESTIONS.flatMap((q) => at(cells, `${kind}.${q}`, group) ?? []);
      const rest = all.denominator - parts.reduce((s, c) => s + c.denominator, 0);
      const sum = all.numerator - parts.reduce((s, c) => s + c.numerator, 0);
      return rest === 0 && sum === 0 ? [] : [`${kind} ${group}: ${sum} of ${rest}`];
    }),
  );
}

describe('figures over several questions (rule 8)', () => {
  // Five answered; only one of them was asked Q3, and answered with the highest risk.
  const rows = [
    person('a', 'ansatt', [0, 0, 3]),
    ...Array.from({ length: 4 }, () => person('a', 'ansatt', [0, 0])),
  ];

  it('a question one person answered is not found from the mean, the share or the zone', async () => {
    const { released, live } = await shown(rows);
    for (const cells of [released, live]) {
      expect(at(cells, 'mean_score.Q3')).toBeUndefined();
      expect(at(cells, 'mean_score.all')).toMatchObject({ n: 5, numerator: 0, denominator: 10 });
      expect(at(cells, 'critical_share.all')).toMatchObject({ numerator: 0, denominator: 10 });
      expect(at(cells, 'zone.all')).toMatchObject({ n: 5, numerator: 0 });
      // One person in yellow among answers of no risk would be the one who was asked Q3.
      for (const level of ['gron', 'gul', 'oransje', 'raud'])
        expect(at(cells, `persons_per_zone.${level}`)).toBeUndefined();
      expect(rests(cells)).toEqual([]);
    }
  });

  it('without the limits of the zone, a zone that would have to be counted anew is hidden', async () => {
    const { blind } = await shown(rows);
    expect(at(blind, 'mean_score.all')).toMatchObject({ denominator: 10 });
    expect(at(blind, 'zone.all')).toBeUndefined();
  });

  it('a survey everybody answered in full keeps every figure as it was', async () => {
    const full = Array.from({ length: 6 }, (_, i) =>
      person('a', i < 3 ? 'ansatt' : 'leiar', [i % 4, 3, 1, 0]),
    );
    const cells = await privacyOf(full).computeCells('r', 'round_client', DEFS, 'a');
    const { released, live } = await shown(full);
    for (const view of [released, live])
      for (const c of cells)
        expect(at(view, c.metric_key.slice('auto.v1.'.length), c.group)).toMatchObject({
          n: c.n,
          numerator: c.numerator,
          denominator: c.denominator,
        });
  });

  it('a hidden role is not found from the persons per zone of the others', async () => {
    const mixed = [
      person('a', 'leiar', [0, 0, 3]),
      ...Array.from({ length: 3 }, () => person('a', 'leiar', [0, 0])),
      ...Array.from({ length: 4 }, () => person('a', 'ansatt', [0, 0, 0])),
    ];
    const { released, live } = await shown(mixed);
    for (const cells of [released, live]) {
      expect(at(cells, 'persons_per_zone.gron')).toMatchObject({ n: 8 });
      expect(at(cells, 'persons_per_zone.gron', 'role:leiar')).toBeUndefined();
      expect(at(cells, 'persons_per_zone.gron', 'role:ansatt')).toBeUndefined();
      expect(at(cells, 'mean_score.all', 'role:leiar')).toMatchObject({ denominator: 8 });
    }
  });

  it('hides as many roles as it takes, and no more', async () => {
    const mixed = [
      person('a', 'leiar', [0, 0, 3]),
      ...Array.from({ length: 3 }, () => person('a', 'leiar', [0, 0])),
      ...Array.from({ length: 5 }, () => person('a', 'sal', [0, 0, 0])),
      ...Array.from({ length: 9 }, () => person('a', 'kontor', [0, 0, 0])),
    ];
    const { released } = await shown(mixed);
    const gron = (group: string) => at(released, 'persons_per_zone.gron', group);
    expect(gron('role:leiar')).toBeUndefined();
    expect(gron('role:sal')).toBeUndefined();
    expect(gron('role:kontor')).toMatchObject({ n: 9 });
  });

  it('beside other clients a client keeps the figure of its own report, unless it gives a few answers away', async () => {
    const all = async (rows: readonly ResponseRow[]) => {
      const privacy = privacyOf(rows);
      const { cells, cross } = await privacy.allClientsCells('r', DEFS);
      const { released } = await privacy.release(
        'r',
        'all_clients',
        cells,
        new LinkedMemorySnapshotStore(),
        ACTOR,
        { zones: zoneBounds(DEFS), cross },
      );
      return released as unknown as ViewCell[];
    };
    const many = (client: string, n: number, scores: (number | undefined)[]) =>
      Array.from({ length: n }, () => person(client, 'r0', scores));
    // Two people at «c» hide «d», the smallest beside them; two at «b» skip `skipped` questions, and there «b» is it.
    const skipping = (skipped: number) => [
      ...many('a', 9, [1, 1, 1, 1]),
      ...many('b', 4, [2, 2, 2, 2]),
      ...many('b', 2, [2, ...[0, 1, 2].map((i) => (i < skipped ? undefined : 2))]),
      ...many('c', 2, [3, 3, 3, 3]),
      ...many('d', 5, [0, 0, 0, 0]),
    ];
    // Three such questions give away six answers of two people: accepted, «b» reads as in its own report.
    const kept = await all(skipping(3));
    expect(at(kept, 'mean_score.Q2', 'client:b')).toBeUndefined();
    expect(at(kept, 'mean_score.all', 'client:b')).toMatchObject({ n: 6, denominator: 18 });
    // One gives away two: it is left out.
    const left = await all(skipping(1));
    expect(at(left, 'mean_score.Q2', 'client:b')).toBeUndefined();
    expect(at(left, 'mean_score.all', 'client:b')).toMatchObject({ n: 6, denominator: 18 });
    expect(at(left, 'mean_score.Q3', 'client:b')).toMatchObject({ n: 6 });
    // Here one person of «c» alone was asked Q4: with it, the figure of «b» would give that answer away.
    const one = await all([
      ...many('a', 9, [1, 1, 1, 1]),
      ...many('b', 4, [2, 2, 2, 2]),
      ...many('c', 4, [3, 3, 3]),
      ...many('c', 1, [3, 3, 3, 0]),
    ]);
    expect(at(one, 'mean_score.Q4', 'client:b')).toBeUndefined();
    expect(at(one, 'mean_score.all', 'client:b')).toMatchObject({ n: 4, denominator: 12 });
    expect(at(one, 'mean_score.all', 'client:c')).toMatchObject({ n: 5, denominator: 15 });
    expect(at(one, 'mean_score.all', 'client:a')).toMatchObject({ denominator: 36 });
  });

  it('a carried question keeps its carried value in the sum: the difference stays unknown', async () => {
    const first = [
      ...Array.from({ length: 3 }, () => person('a', 'ansatt', [0, 0, 0])),
      ...Array.from({ length: 3 }, () => person('a', 'ansatt', [0, 0])),
    ];
    const later = [
      ...first,
      person('a', 'ansatt', [0, 0, 3]),
      ...Array.from({ length: 2 }, () => person('a', 'ansatt', [0, 0])),
    ];
    const store = new LinkedMemorySnapshotStore();
    const zones = zoneBounds(DEFS);
    let cells: ViewCell[] = [];
    for (const input of [first, later]) {
      const privacy = privacyOf(input);
      const computed = await privacy.computeCells('r', 'round_client', DEFS, 'a');
      const out = await privacy.release('r', 'round_client', computed, store, ACTOR, { zones });
      cells = out.released as unknown as ViewCell[];
    }
    expect(at(cells, 'mean_score.Q3')).toMatchObject({ n: 3, numerator: 0, stale: true });
    expect(at(cells, 'mean_score.all')).toMatchObject({ n: 9, numerator: 0, denominator: 21 });
    expect(at(cells, 'persons_per_zone.gron')).toBeUndefined();
    expect(rests(cells)).toEqual([]);
  });

  it('random surveys: no sum has anything left when the shown questions are taken from it', async () => {
    const rand = rng(2441);
    let guarded = 0;
    for (let t = 0; t < 300; t += 1) {
      const rare = rand() * 0.6;
      const input = Array.from({ length: 1 + Math.floor(rand() * 14) }, () =>
        person(
          'a',
          `r${Math.floor(rand() * 3)}`,
          QUESTIONS.map((_, i) =>
            rand() < (i === 2 ? rare : 0.95) ? Math.floor(rand() * 4) : undefined,
          ),
        ),
      );
      const { released, live } = await shown(input);
      const raw = await privacyOf(input).computeCells('r', 'round_client', DEFS, 'a');
      for (const cells of [released, live]) {
        expect(rests(cells)).toEqual([]);
        const all = at(cells, 'mean_score.all');
        const before = raw.find((c) => c.metric_key === 'auto.v1.mean_score.all');
        if (all && before && all.denominator < before.denominator) guarded += 1;
      }
    }
    // The case is common: without the rule each of these gave a hidden question away.
    expect(guarded).toBeGreaterThan(50);
  }, 30_000);
});
