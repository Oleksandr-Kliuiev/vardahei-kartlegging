// Release rule 8 (2.44, ADR-021): figures counted over SEVERAL questions of a survey. The mean, the
// share with high risk and the zone of all questions are sums over the questions, so next to the
// questions of a group they give away a question hidden there: the sum less the shown ones is its
// answers, down to one person's (a question asked of a few, or skipped by most). A question hidden
// from a group is therefore left out of the group's figures:
//   - always when the group gave it fewer than k answers;
//   - in the client's own channel (round_client) also when it is hidden for the sake of another
//     group: the client never gets what a small group answered, not even to several questions;
//   - in all_clients, where a small client hides a question of a bigger one, only when the answers
//     it would give away are fewer than k. Otherwise the client keeps the figure of its own report.
// A carried question counts with its carried value. `persons_per_zone` is counted per person over
// all questions and cannot be taken apart: a group with a question left out does not show it, nor
// do as many more as it takes to keep the hidden ones from being found by subtraction.
import { zone } from '@varde/rules/findings';
import type { MetricDefinition } from '@varde/schema/metrics/metric-definition';

interface Numbers {
  n: number;
  numerator: number;
  denominator: number;
}
interface Cell extends Partial<Numbers> {
  client?: string | undefined;
  metric_key: string;
  metric_version: number;
  group: string;
  suppressed: boolean;
  stale?: boolean | undefined;
}

/** `<zone key>@<version>` → the limits of a zone. Without them a zone that would have to be counted
 * anew is hidden. */
export type ZoneBounds = ReadonlyMap<string, readonly number[]>;

export const zoneBounds = (defs: readonly MetricDefinition[]): ZoneBounds =>
  new Map(
    defs.flatMap((d) =>
      d.kind === 'zone' && d.thresholds
        ? [[`${d.key}@${d.version}`, d.thresholds.aggregate.bounds] as const]
        : [],
    ),
  );

const SCORE = /^(.+)\.(mean_score|critical_share|zone|persons_per_zone)\.([^.]+)$/;
const ALL = 'all';
const prefixOf = (group: string) => group.split(':')[0]!;

export interface SharedScoreRules<T> {
  k: number;
  bounds: ZoneBounds;
  /** The client's own channel: nothing hidden is counted. */
  strict: boolean;
  /** What was counted for a cell, also a hidden one; undefined when it is not known. */
  counted: (cell: T) => Numbers | undefined;
  hide: (cell: T) => T;
}

const sameBlock = (a: Cell, b: Cell) =>
  a.client === b.client && a.metric_version === b.metric_version && a.group === b.group;

/** The levels of one figure share their people: one level stands for them all, a cell per group. */
function blocksOf<T extends Cell>(cells: readonly { cell: T; family: string }[]) {
  const blocks = new Map<string, { family: string; level: string; groups: T[] }>();
  for (const { cell, family } of cells) {
    const id = [cell.client ?? '', family, cell.metric_version].join('|');
    const at = blocks.get(id) ?? { family, level: cell.metric_key, groups: [] };
    if (at.level === cell.metric_key) at.groups.push(cell);
    blocks.set(id, at);
  }
  return [...blocks.values()];
}

/** The groups whose persons per zone are hidden: those with a question left out, and as many more as it takes for
 * the hidden ones TOGETHER — what is left when the shown ones are taken from the total — to have none. */
function hiddenPersons<T extends Cell>(
  groups: readonly T[],
  questions: (group: T) => readonly T[],
  answers: (question: T) => number | undefined,
  leftOut: (questions: readonly T[]) => ReadonlySet<T>,
  k: number,
): T[] {
  const unsure = (g: T) =>
    !g.suppressed &&
    g.stale !== true &&
    (leftOut(questions(g)).size > 0 || questions(g).some((q) => q.stale));
  const total = groups.find((g) => g.group === ALL);
  if (!total || unsure(total)) return total ? [...groups] : groups.filter(unsure);
  return [...new Set(groups.map((g) => prefixOf(g.group)))].flatMap((prefix) => {
    const parts = groups.filter((g) => g !== total && prefixOf(g.group) === prefix);
    const out = new Set(parts.filter(unsure));
    if (out.size === 0) return [];
    // Values of two releases beside one another have no common total to count from.
    if (total.stale || parts.some((g) => g.stale)) return parts;
    const few = () =>
      questions(total).some((q) => {
        const all = answers(q);
        if (all === undefined) return true;
        const shown = parts.filter((g) => !g.suppressed && !out.has(g));
        const rest = shown.reduce((left, g) => {
          const same = questions(g).find((x) => x.metric_key === q.metric_key);
          return left - ((same && answers(same)) ?? 0);
        }, all);
        return rest > 0 && rest < k;
      });
    while (few()) {
      const next = parts
        .filter((g) => !g.suppressed && !out.has(g))
        .sort((a, b) => (a.n ?? 0) - (b.n ?? 0))[0];
      if (!next) break;
      out.add(next);
    }
    return [...out];
  });
}

export function sharedScores<T extends Cell>(cells: readonly T[], rules: SharedScoreRules<T>): T[] {
  const { k, bounds, strict, counted, hide } = rules;
  const named = cells.map((cell) => ({ cell, name: SCORE.exec(cell.metric_key) }));
  if (!named.some((x) => x.name)) return [...cells];

  /** The cells of single questions: by figure and group, and of one question in every group. */
  const inGroup = new Map<string, T[]>();
  const acrossGroups = new Map<string, T[]>();
  const add = (m: Map<string, T[]>, key: string, c: T) => m.set(key, [...(m.get(key) ?? []), c]);
  const groupId = (c: T, family: string, kind: string) =>
    [c.client ?? '', family, kind, c.metric_version, c.group].join('|');
  const questionId = (c: T) => [c.client ?? '', c.metric_key, c.metric_version].join('|');
  for (const { cell, name } of named) {
    if (!name || name[2] === 'persons_per_zone' || name[3] === ALL) continue;
    add(inGroup, groupId(cell, name[1]!, name[2]!), cell);
    add(acrossGroups, questionId(cell), cell);
  }

  /** Answers to a question in the other hidden groups of the partition: what its number here would give away
   * beside the total. Infinity: the total is hidden too, so nothing. */
  const besides = (c: T): number => {
    const all = acrossGroups.get(questionId(c)) ?? [];
    const total = all.find((x) => x.group === ALL);
    if (!total || total.suppressed) return Infinity;
    const shown = all.filter((x) => !x.suppressed && prefixOf(x.group) === prefixOf(c.group));
    return (total.n ?? 0) - shown.reduce((s, x) => s + (x.n ?? 0), 0) - (counted(c)?.n ?? 0);
  };
  /** The hidden questions left out of a group's figures. */
  const leftOut = (own: readonly T[]): Set<T> => {
    const hidden = own.filter((c) => c.suppressed && counted(c)?.n !== 0);
    const small = hidden.filter((c) => strict || c.group === ALL || (counted(c)?.n ?? 0) < k);
    const others = hidden.filter((c) => !small.includes(c));
    const given = others.reduce((s, c) => s + besides(c), 0);
    return new Set(given < k ? hidden : small);
  };

  const persons = named.filter((x) => x.name?.[2] === 'persons_per_zone');
  const closed = new Set<T>();
  for (const block of blocksOf(persons.map(({ cell, name }) => ({ cell, family: name![1]! })))) {
    const own = (g: T) => inGroup.get(groupId(g, block.family, 'mean_score')) ?? [];
    for (const g of hiddenPersons(block.groups, own, (q) => counted(q)?.n, leftOut, k))
      for (const { cell } of persons)
        if (sameBlock(cell, g) && cell.metric_key.startsWith(`${block.family}.`)) closed.add(cell);
  }

  return named.map(({ cell, name }) => {
    if (!name || cell.suppressed) return cell;
    const [, family = '', kind = '', last] = name;
    if (kind === 'persons_per_zone') return closed.has(cell) ? hide(cell) : cell;
    // A carried value belongs to the release it comes from.
    if (last !== ALL || cell.stale) return cell;
    const mean = inGroup.get(groupId(cell, family, kind === 'zone' ? 'mean_score' : kind));
    const own = mean ?? inGroup.get(groupId(cell, family, kind)) ?? [];
    const out = leftOut(own);
    if (out.size === 0 && !own.some((c) => c.stale)) return cell;
    const parts = own
      .filter((c) => !out.has(c))
      .map((c) => (c.suppressed ? counted(c) : c))
      .map((c) => ({ numerator: c?.numerator ?? 0, denominator: c?.denominator ?? 0 }));
    const sum = (field: 'numerator' | 'denominator') => parts.reduce((s, c) => s + c[field], 0);
    const denominator = sum('denominator');
    if (denominator === 0) return hide(cell);
    if (kind !== 'zone') return { ...cell, numerator: sum('numerator'), denominator };
    const limits = bounds.get(`${family}.zone@${cell.metric_version}`);
    return mean && limits
      ? { ...cell, numerator: zone(sum('numerator') / denominator, limits) }
      : hide(cell);
  });
}
