import { expect } from 'vitest';

interface Cell {
  population?: string;
  client?: string | null | undefined;
  metric_key: string;
  metric_version?: number;
  group: string;
  n: number;
  numerator: number;
  denominator?: number;
  suppressed?: boolean;
}

const blockKey = (c: Cell) =>
  `${c.population ?? ''}|${c.client ?? ''}|${c.metric_key}@${c.metric_version ?? 1}`;
const unitKey = (c: Cell) => `${blockKey(c)}|${c.group}`;

/** Independently inspect what a reader can subtract, including suppressed cells in the
 * remainder. Delta cells exist only when both published operands are visible. */
export function assertReleaseSafety(now: readonly Cell[], before?: readonly Cell[], k = 3): number {
  const earlier = new Map(before?.map((c) => [unitKey(c), c]));
  const blocks = new Map<string, Cell[]>();
  for (const c of now) blocks.set(blockKey(c), [...(blocks.get(blockKey(c)) ?? []), c]);
  let checked = 0;
  for (const [key, cells] of blocks) {
    // ADR-021 rule 6 exempts the exact round_client counter and its subtraction relation.
    if (cells[0]?.population === 'round_client' && cells[0].metric_key === 'responses_total')
      continue;
    const visible = cells.filter(
      (c) => !c.suppressed && (!before || earlier.get(unitKey(c))?.suppressed === false),
    );
    const delta = (c: Cell) => c.n - (before ? earlier.get(unitKey(c))!.n : 0);
    for (const c of visible) {
      const n = delta(c);
      expect(before ? n === 0 || Math.abs(n) >= k : n >= k, `${key}/${c.group}: ${n}`).toBe(true);
      checked += 1;
    }
    const total = visible.find((c) => c.group === 'all');
    if (!total) continue;
    const prefixes = new Set(
      cells.filter((c) => c.group !== 'all').map((c) => c.group.split(':')[0]),
    );
    for (const prefix of prefixes) {
      const remainder =
        delta(total) -
        visible
          .filter((c) => c.group.startsWith(`${prefix}:`))
          .reduce((sum, c) => sum + delta(c), 0);
      expect(
        before ? remainder === 0 || Math.abs(remainder) >= k : remainder === 0 || remainder >= k,
        `${key}/${prefix}/${before ? 'diff' : 'release'}: ${remainder}`,
      ).toBe(true);
      checked += 1;
    }
  }
  return checked;
}

const familyOf = (key: string) => key.replace(/\.[^.]+\.[^.]+$/, '');
const questionCells = (now: readonly Cell[], kind: string, c: Cell) =>
  now.filter(
    (x) =>
      x.population === c.population &&
      x.client === c.client &&
      x.group === c.group &&
      x.metric_key.startsWith(`${familyOf(c.metric_key)}.${kind}.`) &&
      !x.metric_key.endsWith('.all'),
  );

/** Is a question hidden from a group of the same partition that is itself large enough? */
function hiddenQuestionBeside(now: readonly Cell[], raw: ReadonlyMap<string, Cell>, c: Cell) {
  const prefix = c.group.split(':')[0]!;
  return now
    .filter((x) => blockKey(x) === blockKey(c) && x.suppressed && x.group.startsWith(prefix))
    .some((x) =>
      questionCells(now, 'mean_score', x).some((q) => q.suppressed && raw.get(unitKey(q))!.n > 0),
    );
}

/** Rule 8, counted apart from the code under test: a figure over several questions is the sum of the questions less
 * those hidden from the group — the ones with fewer than k answers, or all of them. The client's own channel leaves
 * out all of them; all_clients may keep the others only when they give away k answers or more. Returns whether any
 * question was left out. */
export function assertSharedScore(
  c: Cell,
  now: readonly Cell[],
  raw: readonly Cell[],
  k = 3,
): boolean {
  const offered = new Map(raw.map((x) => [unitKey(x), x]));
  const kind = c.metric_key.includes('.critical_share.') ? 'critical_share' : 'mean_score';
  const cells = questionCells(now, kind, c).map((x) => ({ x, raw: offered.get(unitKey(x))! }));
  const hidden = cells.filter((q) => q.x.suppressed && q.raw.n > 0);
  const small = hidden.filter((q) => q.raw.n < k);
  const sum = (without: typeof cells) =>
    cells
      .filter((q) => !without.includes(q))
      .reduce((s, q) => [s[0]! + q.raw.numerator, s[1]! + (q.raw.denominator ?? 0)], [0, 0]);
  const is = ([a, b]: number[]) =>
    c.metric_key.includes('.zone.')
      ? c.numerator === [0.5, 1.5, 2.5].filter((limit) => a! / b! > limit).length
      : c.numerator === a && c.denominator === b;
  if (is(sum(hidden))) return hidden.length > 0;
  expect(c.population, `${unitKey(c)}: a hidden question is counted`).toBe('all_clients');
  expect(is(sum(small)), `${unitKey(c)}: ${c.numerator} of ${c.denominator}`).toBe(true);
  const prefix = c.group.split(':')[0]!;
  const given = hidden
    .filter((q) => !small.includes(q))
    .map((q) => {
      const same = now.filter((x) => blockKey(x) === blockKey(q.x));
      const total = same.find((x) => x.group === 'all')!;
      const shown = same.filter((x) => !x.suppressed && x.group.startsWith(`${prefix}:`));
      return total.suppressed ? k : total.n - q.raw.n - shown.reduce((s, x) => s + x.n, 0);
    })
    .reduce((s, n) => s + n, 0);
  expect(given, `${unitKey(c)}: gives away ${given} answers`).toBeGreaterThanOrEqual(k);
  return small.length > 0;
}

/** First release: every hidden cell must be justified, so hiding an entire partition cannot
 * make parity/completeness pass vacuously. Restoring a complementary cell must expose < k. */
export function assertSuppressionJustified(
  now: readonly Cell[],
  raw: readonly Cell[],
  k = 3,
): void {
  const offered = new Map(raw.map((c) => [unitKey(c), c]));
  for (const c of now.filter((c) => c.suppressed)) {
    const source = offered.get(unitKey(c));
    expect(source, unitKey(c)).toBeDefined();
    if (source!.n < k) continue;
    // Rule 8 (2.44): a figure of every person's answers together is hidden with a question of its partition.
    if (c.metric_key.includes('.persons_per_zone.') && hiddenQuestionBeside(now, offered, c))
      continue;
    const block = now.filter((x) => blockKey(x) === blockKey(c));
    const total = block.find((x) => x.group === 'all');
    expect(total, unitKey(c)).toBeDefined();
    const rawTotal = offered.get(unitKey(total!))!;
    if (rawTotal.n < k) continue;
    expect(total!.suppressed, unitKey(c)).toBe(false);
    const prefix = c.group.split(':')[0];
    const restored =
      rawTotal.n -
      source!.n -
      block
        .filter((x) => !x.suppressed && x.group.startsWith(`${prefix}:`))
        .reduce((n, x) => n + x.n, 0);
    expect(restored > 0 && restored < k, `unjustified suppression ${unitKey(c)}: ${restored}`).toBe(
      true,
    );
  }
}
