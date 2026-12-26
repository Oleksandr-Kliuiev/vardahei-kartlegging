// A question kept in the survey but asked of nobody (2.44, «Aldri»): its condition reads no answer and does not hold.
// Its words need no translation and no proofreading while it is hidden. Types only: no zod at run time.
import type { Question } from './question.js';

export function neverAsked(q: Pick<Question, 'visible_if'>): boolean {
  const e = q.visible_if;
  if (e === undefined || typeof e !== 'object' || Array.isArray(e)) return false;
  if (JSON.stringify(e).includes('"var"')) return false;
  // What the workshop writes («==»), and its opposite; anything else is taken for a question that is asked.
  for (const [op, holds] of [
    ['==', (a: unknown, b: unknown) => a === b],
    ['!=', (a: unknown, b: unknown) => a !== b],
  ] as const) {
    const args = (e as Record<string, unknown>)[op];
    if (Array.isArray(args) && args.length === 2) return !holds(args[0], args[1]);
  }
  return false;
}
