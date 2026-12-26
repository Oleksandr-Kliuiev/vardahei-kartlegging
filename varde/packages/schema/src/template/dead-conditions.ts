// Conditions that can never hold (2.44): they read a question that comes later, or an answer the question does not
// have any more. The schema lets them pass — the survey is whole, and a published version stays readable — but the
// question, the answer or the advice is then shown to nobody. The workshop says so. Types only: no zod at run time.
import type { Expression } from './expression.js';
import type { Question } from './question.js';
import type { TemplateContent } from './template.js';

export interface DeadCondition {
  /** The question the condition stands on, or `end` for a piece of advice. */
  owner: string;
  /** The answer that carries the condition, or the id of the advice. */
  part?: string;
  /** The question it reads. */
  reads: string;
  /** `later`: it comes after; `answer`: it has no such answer. */
  why: 'later' | 'answer';
  answer?: string;
}

const isNode = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const nameOf = (x: unknown): string | null =>
  isNode(x) && typeof x['var'] === 'string' ? x['var'] : null;

/** The questions an expression reads, and the answers it asks each of them for. */
function reads(e: Expression): { q: string; answers: string[] }[] {
  const out: { q: string; answers: string[] }[] = [];
  const walk = (x: unknown): void => {
    if (!isNode(x)) return;
    for (const [op, arg] of Object.entries(x)) {
      if (op === 'var') {
        if (typeof arg === 'string') out.push({ q: arg.split('.')[0]!, answers: [] });
        continue;
      }
      const args: unknown[] = Array.isArray(arg) ? arg : [arg];
      // The predicate of some/count names the element, not a question.
      if (op === 'some' || op === 'count') {
        walk(args[0]);
        continue;
      }
      const [a, b] = args;
      const name = nameOf(a) ?? nameOf(b);
      const said = nameOf(a) !== null ? b : a;
      // «Answered» is written as «not empty»: that asks for no answer.
      if (name !== null && (op === '==' || op === '!=' || op === 'in') && said !== '') {
        const answers = Array.isArray(said) ? said : [said];
        out.push({
          q: name.split('.')[0]!,
          answers: answers.filter((v): v is string => typeof v === 'string'),
        });
        continue;
      }
      args.forEach(walk);
    }
  };
  walk(e);
  return out;
}

export function deadConditions(c: TemplateContent): DeadCondition[] {
  // The order people meet the questions in: the common part, then the leader part.
  const order = [
    ...c.questions.filter((q) => q.part !== 'leader'),
    ...c.questions.filter((q) => q.part === 'leader'),
  ];
  const at = new Map(order.map((q, i) => [q.id, i]));
  const byId = new Map(order.map((q) => [q.id, q]));
  const out: DeadCondition[] = [];
  const check = (e: Expression | undefined, before: number, owner: string, part?: string) => {
    if (e === undefined) return;
    for (const r of reads(e)) {
      const q: Question | undefined = byId.get(r.q);
      if (!q) continue; // The validator says that the question is gone.
      const base = { owner, reads: r.q, ...(part === undefined ? {} : { part }) };
      if (at.get(r.q)! >= before) out.push({ ...base, why: 'later' });
      else if (q.type === 'single' || q.type === 'multi')
        for (const answer of r.answers)
          if (!q.options.some((o) => o.id === answer)) out.push({ ...base, why: 'answer', answer });
    }
  };
  order.forEach((q, i) => {
    check(q.visible_if, i, q.id);
    if (q.type === 'single' || q.type === 'multi')
      for (const o of q.options) check(o.visible_if, i, q.id, o.id);
  });
  for (const t of c.tips) check(t.when, order.length, 'end', t.id);
  return out;
}
