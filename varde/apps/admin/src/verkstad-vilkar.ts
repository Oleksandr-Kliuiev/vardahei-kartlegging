// Conditions in the workshop (2.15, whole since 2.44): what people answered, read as rules and as a Nynorsk sentence.
// Every type of question can be asked about: which answer, how many answers, a number on a scale, answered or not.
// Rules are joined by «alle må gjelde» or «eitt er nok», and one level of groups mixes the two. What is left — a
// nesting nobody needs a form for — is shown in words and can be written anew. Only earlier questions can be chosen,
// so the rules the workshop writes never refer forward and never make a cycle.
import type { Expression } from '../../../packages/schema/src/template/expression.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { ordered } from './verkstad-stader.js';
import { uten } from './uten.js';

export type Logic = 'og' | 'eller';
export type Op =
  | 'er'
  | 'er_ikkje'
  | 'er_ein_av'
  | 'er_ingen_av'
  | 'inneheld'
  | 'inneheld_ikkje'
  | 'minst_val'
  | 'hogst_val'
  | 'minst'
  | 'hogst'
  | 'tal'
  | 'ikkje_minst'
  | 'ikkje_hogst'
  | 'svart'
  | 'ikkje_svart';
export interface Rule {
  q: string;
  /** The row of a scale. */
  row?: string;
  op: Op;
  /** Answer ids: one, or several for `er_ein_av` and `er_ingen_av`; a number for the counting ones. */
  v: string[];
  /** Counted answers leave these out («Ingen av desse» is no choice made). */
  utan?: string[];
}
export interface Group {
  logic: Logic;
  rules: Rule[];
}
export interface Condition {
  logic: Logic;
  rules: (Rule | Group)[];
}
export const isGroup = (r: Rule | Group): r is Group => 'rules' in r;

/** Always and never, without reading an answer: advice for everybody, and a question kept but shown to nobody. */
export const ALWAYS: Expression = { '==': ['alltid', 'alltid'] };
export const NEVER: Expression = { '==': ['vis', 'aldri'] };
/** Does it read no answer at all? Then it is one of the two above, however it was written. */
export const fixed = (e: Expression | undefined): 'alltid' | 'aldri' | null => {
  if (e === undefined) return 'alltid';
  if (JSON.stringify(e).includes('"var"')) return null;
  if (typeof e !== 'object' || Array.isArray(e)) return 'aldri';
  const args = e['=='];
  return Array.isArray(args) && args.length === 2 && args[0] === args[1] ? 'alltid' : 'aldri';
};

type Kind = Question['type'];
const ANSWERED: readonly (readonly [Op, string])[] = [
  ['svart', 'er svart på'],
  ['ikkje_svart', 'er ikkje svart på'],
];
const NUMBER: readonly (readonly [Op, string])[] = [
  ['minst', 'er minst'],
  ['hogst', 'er høgst'],
  ['tal', 'er nøyaktig'],
  ...ANSWERED,
];
export const OPS: Record<Kind, readonly (readonly [Op, string])[]> = {
  single: [
    ['er', 'er'],
    ['er_ikkje', 'er ikkje'],
    ['er_ein_av', 'er ein av'],
    ['er_ingen_av', 'er ingen av'],
    ...ANSWERED,
  ],
  multi: [
    ['inneheld', 'har valt'],
    ['inneheld_ikkje', 'har ikkje valt'],
    ['er_ein_av', 'har valt ein av'],
    ['minst_val', 'har minst så mange val'],
    ['hogst_val', 'har høgst så mange val'],
    ...ANSWERED,
  ],
  scale: NUMBER,
  nps: NUMBER,
  text: ANSWERED,
};
/** Kept by a condition from before; not offered for a new one. */
export const RARE: Partial<Record<Op, string>> = {
  ikkje_minst: 'er ikkje minst',
  ikkje_hogst: 'er ikkje høgst',
};
/** What kind of value a rule asks for. */
export const asks = (op: Op): 'eitt' | 'fleire' | 'tal' | 'ingen' =>
  op === 'er_ein_av' || op === 'er_ingen_av'
    ? 'fleire'
    : op === 'svart' || op === 'ikkje_svart'
      ? 'ingen'
      : op === 'er' || op === 'er_ikkje' || op === 'inneheld' || op === 'inneheld_ikkje'
        ? 'eitt'
        : 'tal';

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const one = (x: unknown): [string, unknown] | null => {
  if (!isObj(x)) return null;
  const all = Object.entries(x);
  return all.length === 1 ? all[0]! : null;
};
const args = (x: unknown): unknown[] => (Array.isArray(x) ? x : [x]);
/** `Q4`, or `Q4.r1` for a row of a scale. */
const varOf = (x: unknown): { q: string; row?: string } | null => {
  const e = one(x);
  if (e?.[0] !== 'var' || typeof e[1] !== 'string') return null;
  const m = /^([A-Za-z][A-Za-z0-9_]*)(?:\.([A-Za-z0-9_-]+))?$/.exec(e[1]);
  return m ? { q: m[1]!, ...(m[2] ? { row: m[2] } : {}) } : null;
};
const strings = (x: unknown): x is string[] =>
  Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === 'string');
const isElement = (x: unknown) => {
  const e = one(x);
  return e?.[0] === 'var' && e[1] === '';
};
/** `{"!=": ["", x]}` or `not in [x, y]` as the predicate of a count: the answers left out. */
function leftOut(p: unknown): string[] | null {
  const e = one(p);
  if (!e) return null;
  const [op, a] = e;
  const [x, y] = args(a);
  if (op === '!=' && isElement(x) && typeof y === 'string') return [y];
  if (op === '!') {
    const inner = one(x);
    if (inner?.[0] !== 'in') return null;
    const [el, list] = args(inner[1]);
    return isElement(el) && strings(list) ? list : null;
  }
  return null;
}
/** `count(Q3)`, or `count(Q3 without «ingen»)`. */
function countOf(x: unknown): { q: string; utan?: string[] } | null {
  const e = one(x);
  if (e?.[0] !== 'count') return null;
  const [source, predicate] = args(e[1]);
  const v = varOf(source);
  if (!v || v.row) return null;
  if (predicate === undefined) return { q: v.q };
  const utan = leftOut(predicate);
  return utan && { q: v.q, utan };
}

function readRule(e: unknown): Rule | null {
  const node = one(e);
  if (!node) return null;
  const [op, raw] = node;
  const [a, b] = args(raw);
  if (op === '!' && args(raw).length === 1) {
    const r = readRule(a);
    if (r?.op === 'inneheld') return { ...r, op: 'inneheld_ikkje' };
    if (r?.op === 'er_ein_av') return { ...r, op: 'er_ingen_av' };
    if (r?.op === 'svart') return { ...r, op: 'ikkje_svart' };
    if (r?.op === 'minst') return { ...r, op: 'ikkje_minst' };
    if (r?.op === 'hogst') return { ...r, op: 'ikkje_hogst' };
    return null;
  }
  if (op === 'some') {
    const v = varOf(a);
    if (!v || v.row) return null;
    const inner = one(b);
    const [el, list] = inner?.[0] === 'in' ? args(inner[1]) : [];
    if (isElement(el) && strings(list)) return { q: v.q, op: 'er_ein_av', v: list };
    const utan = leftOut(b);
    return utan && { q: v.q, op: 'minst_val', v: ['1'], utan };
  }
  if (args(raw).length !== 2) return null;
  const v = varOf(a);
  if (op === 'in') {
    if (v && !v.row && strings(b)) return { q: v.q, op: 'er_ein_av', v: b };
    const many = varOf(b);
    return many && !many.row && typeof a === 'string'
      ? { q: many.q, op: 'inneheld', v: [a] }
      : null;
  }
  const n = typeof b === 'number' ? String(b) : null;
  const count = n === null ? null : countOf(a);
  if (count && n !== null) {
    if (op === '>=' && n === '1' && !count.utan) return { ...count, op: 'svart', v: [] };
    if (op === '>=') return { ...count, op: 'minst_val', v: [n] };
    if (op === '<=') return { ...count, op: 'hogst_val', v: [n] };
    return null;
  }
  if (!v) return null;
  if (n !== null) {
    const number: Record<string, Op> = { '>=': 'minst', '<=': 'hogst', '==': 'tal' };
    return number[op] ? { ...v, op: number[op], v: [n] } : null;
  }
  if (v.row || typeof b !== 'string') return null;
  if (op === '!=' && b === '') return { q: v.q, op: 'svart', v: [] };
  if (op === '==' || op === '!=') return { q: v.q, op: op === '==' ? 'er' : 'er_ikkje', v: [b] };
  return null;
}

function readList(e: unknown): { logic: Logic; items: unknown[] } | null {
  const node = one(e);
  if (!node || (node[0] !== 'and' && node[0] !== 'or') || !args(node[1]).length) return null;
  return { logic: node[0] === 'and' ? 'og' : 'eller', items: args(node[1]) };
}
/** `null`: reads no answer (always, or never — `fixed`); `'avansert'`: a form the rule editor does not cover. */
export function readCondition(e: Expression | undefined): Condition | null | 'avansert' {
  if (fixed(e) !== null) return null;
  const single = readRule(e);
  if (single) return { logic: 'og', rules: [single] };
  const list = readList(e);
  if (!list) return 'avansert';
  const rules: (Rule | Group)[] = [];
  for (const item of list.items) {
    const r = readRule(item);
    const g = r ? null : readList(item);
    const inside = g?.items.map(readRule);
    if (r) rules.push(r);
    else if (g && inside!.every((x): x is Rule => x !== null))
      rules.push({ logic: g.logic, rules: inside });
    else return 'avansert';
  }
  return { logic: list.logic, rules };
}

export const complete = (r: Rule): boolean =>
  r.q !== '' &&
  (asks(r.op) === 'ingen' ||
    (r.v.length > 0 && r.v.every((v) => v !== '' && (asks(r.op) !== 'tal' || !isNaN(Number(v))))));
/** Only what is filled in; a group with nothing left goes. */
const whole = (c: Condition): (Rule | Group)[] =>
  c.rules.flatMap((r): (Rule | Group)[] => {
    if (!isGroup(r)) return complete(r) ? [r] : [];
    const rules = r.rules.filter(complete);
    return rules.length ? [{ ...r, rules }] : [];
  });
/** Is there a rule in it that is begun but not filled in? */
export const halfOf = (c: Condition): boolean =>
  c.rules.some((r) => (isGroup(r) ? r.rules.some((x) => !complete(x)) : !complete(r)));
export const anyComplete = (c: Condition) => whole(c).length > 0;

/** `kind`: the type of the question read; it decides how «answered» is written. */
export function writeRule(r: Rule, kind: Kind = 'single'): Expression {
  const v = { var: r.row ? `${r.q}.${r.row}` : r.q };
  const first = r.v[0] ?? '';
  const count = {
    count: r.utan?.length
      ? [
          { var: r.q },
          r.utan.length === 1
            ? { '!=': [{ var: '' }, r.utan[0]!] }
            : { '!': [{ in: [{ var: '' }, r.utan] }] },
        ]
      : [{ var: r.q }],
  };
  const answered: Expression =
    kind === 'multi' || kind === 'scale'
      ? { '>=': [{ count: [{ var: r.q }] }, 1] }
      : { '!=': [{ var: r.q }, ''] };
  switch (r.op) {
    case 'er':
      return { '==': [v, first] };
    case 'er_ikkje':
      return { '!=': [v, first] };
    case 'er_ein_av':
      return kind === 'multi'
        ? { some: [{ var: r.q }, { in: [{ var: '' }, r.v] }] }
        : { in: [v, r.v] };
    case 'er_ingen_av':
      return { '!': [{ in: [v, r.v] }] };
    case 'inneheld':
      return { in: [first, v] };
    case 'inneheld_ikkje':
      return { '!': [{ in: [first, v] }] };
    case 'minst_val':
      return { '>=': [count, Number(first)] };
    case 'hogst_val':
      return { '<=': [count, Number(first)] };
    case 'minst':
      return { '>=': [v, Number(first)] };
    case 'hogst':
      return { '<=': [v, Number(first)] };
    case 'tal':
      return { '==': [v, Number(first)] };
    case 'ikkje_minst':
      return { '!': [{ '>=': [v, Number(first)] }] };
    case 'ikkje_hogst':
      return { '!': [{ '<=': [v, Number(first)] }] };
    case 'svart':
      return answered;
    case 'ikkje_svart':
      return { '!': [answered] };
  }
}
/** Only complete rules are written; none left means nothing is asked. */
export function writeCondition(
  c: Condition,
  kindOf: (q: string) => Kind | undefined = () => undefined,
): Expression | undefined {
  const word = (l: Logic) => (l === 'og' ? 'and' : 'or');
  const items = whole(c).map((r): Expression => {
    if (!isGroup(r)) return writeRule(r, kindOf(r.q));
    const inside = r.rules.map((x) => writeRule(x, kindOf(x.q)));
    return inside.length === 1 ? inside[0]! : { [word(r.logic)]: inside };
  });
  if (!items.length) return undefined;
  return items.length === 1 ? items[0]! : { [word(c.logic)]: items };
}

/** Earlier questions a condition of `q` may read; the initials say nothing about anybody. */
export function sourcesFor(c: TemplateContent, q: Question): Question[] {
  const order = ordered(c);
  const i = order.findIndex((x) => x.id === q.id);
  return order
    .slice(0, i < 0 ? order.length : i)
    .filter((x) => !x.identifier && (x.part === 'common' || q.part === 'leader'));
}
/** Advice comes after everything. */
export const allSources = (c: TemplateContent): Question[] =>
  ordered(c).filter((x) => !x.identifier);

/** A new rule about `src`, ready for its answer. */
export function freshRule(src: Question | undefined): Rule {
  const op = src ? OPS[src.type][0]![0] : 'er';
  const row = src?.type === 'scale' ? { row: src.rows[0]?.id ?? '' } : {};
  return { q: src?.id ?? '', op, v: [], ...row };
}
/** The same rule with another comparison: what it asks for is kept when it still fits. */
export function withOp(r: Rule, op: Op, src: Question | undefined): Rule {
  const rest = uten(r, 'utan');
  const next: Rule = { ...rest, op };
  if (asks(op) !== asks(r.op)) next.v = asks(op) === 'fleire' && asks(r.op) === 'eitt' ? r.v : [];
  if (asks(op) === 'eitt') next.v = next.v.slice(0, 1);
  // «None of these» is no choice made, so it is not counted.
  if ((op === 'minst_val' || op === 'hogst_val') && src?.type === 'multi' && src.exclusive_options)
    next.utan = [...src.exclusive_options];
  return next;
}

export const shortName = (q: Question) => {
  const s = q.texts.short_label?.nn || q.texts.text.nn || 'Nytt spørsmål';
  return s.length > 40 ? `${s.slice(0, 39).trimEnd()} …` : s;
};
const answerText = (q: Question | undefined, id: string) =>
  (q && (q.type === 'single' || q.type === 'multi')
    ? q.options.find((o) => o.id === id)?.texts.text.nn
    : undefined) || 'eit svar som er borte';

function ruleWords(c: TemplateContent, r: Rule): string {
  const src = c.questions.find((q) => q.id === r.q);
  const row =
    src?.type === 'scale' && src.rows.length > 1
      ? src.rows.find((x) => x.id === r.row)?.texts.text.nn || r.row
      : undefined;
  const name = `${src ? `${src.id} «${shortName(src)}»` : `${r.q} (sletta)`}${row ? `, rada «${row}»,` : ''}`;
  const vals = r.v.map((v) => `«${answerText(src, v)}»`);
  const first = vals[0] ?? '…';
  const number = r.v[0] ?? '…';
  const list = vals.join(' eller ') || '…';
  const besides = r.utan?.length
    ? ` (utan ${r.utan.map((x) => `«${answerText(src, x)}»`).join(' og ')})`
    : '';
  const words: Record<Op, string> = {
    er: `${name} er ${first}`,
    er_ikkje: `${name} ikkje er ${first}`,
    er_ein_av: src?.type === 'multi' ? `${list} er valt i ${name}` : `${name} er ${list}`,
    er_ingen_av: `${name} ikkje er ${list}`,
    inneheld: `${first} er valt i ${name}`,
    inneheld_ikkje: `${first} ikkje er valt i ${name}`,
    minst_val: `det er minst ${number} val${besides} i ${name}`,
    hogst_val: `det er høgst ${number} val${besides} i ${name}`,
    minst: `${name} er minst ${number}`,
    hogst: `${name} er høgst ${number}`,
    tal: `${name} er ${number}`,
    ikkje_minst: `${name} ikkje er minst ${number}`,
    ikkje_hogst: `${name} ikkje er høgst ${number}`,
    svart: `${name} er svart på`,
    ikkje_svart: `${name} ikkje er svart på`,
  };
  return words[r.op];
}
const joined = (words: string[], logic: Logic) => words.join(logic === 'og' ? ' og ' : ' eller ');
export function conditionWords(c: TemplateContent, cond: Condition): string {
  const rules = whole(cond);
  if (!rules.length) return 'Blir alltid vist.';
  const words = rules.map((r) =>
    isGroup(r)
      ? `(${joined(
          r.rules.map((x) => ruleWords(c, x)),
          r.logic,
        )})`
      : ruleWords(c, r),
  );
  return `Blir berre vist når ${joined(words, cond.logic)}.`;
}

/** Words for any condition, also one the rules do not cover. */
export function expressionWords(c: TemplateContent, e: Expression): string {
  const still = fixed(e);
  if (still) return still === 'alltid' ? 'Blir alltid vist.' : 'Blir ikkje vist for nokon.';
  const read = readCondition(e);
  if (read && read !== 'avansert') return conditionWords(c, read);
  return `Blir berre vist når ${partWords(c, e)}.`;
}
function partWords(c: TemplateContent, e: unknown): string {
  const rule = readRule(e);
  if (rule) return ruleWords(c, rule);
  const list = readList(e);
  if (list)
    return joined(
      list.items.map((a) => partWords(c, a)),
      list.logic,
    );
  const node = one(e);
  if (!node) return JSON.stringify(e);
  const [op, raw] = node;
  const [a, b] = args(raw);
  if (op === '!') return `ikkje (${partWords(c, a)})`;
  const cmp: Record<string, string> = {
    '==': 'nøyaktig',
    '>=': 'minst',
    '<=': 'høgst',
    '>': 'meir enn',
    '<': 'mindre enn',
  };
  if (cmp[op]) {
    const count = countOf(a);
    if (count) return `det er ${cmp[op]} ${String(b)} val i ${count.q}`;
    const v = varOf(a);
    if (v) return `${v.q}${v.row ? `, rada «${v.row}»,` : ''} er ${cmp[op]} ${String(b)}`;
  }
  return JSON.stringify(e);
}
