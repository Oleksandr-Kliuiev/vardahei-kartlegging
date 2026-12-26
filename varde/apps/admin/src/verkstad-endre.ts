// What the workshop does to a survey besides one question's words (2.44): answers taken out with everything that
// pointed at them, roles and the leader part, whole sections, several questions at once, and questions copied in from
// elsewhere with the conditions between them. Pure functions over the schema's content, as verkstad-model.ts.
import type { Expression } from '../../../packages/schema/src/template/expression.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import { roleQuestion } from '../../../packages/schema/src/template/structure.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import {
  canonical,
  insertQuestion,
  moveQuestion,
  nextId,
  removeQuestion,
  withSections,
  type Place,
} from './verkstad-model.js';
import { leaderOf, ordered, sectionsOf, type Text } from './verkstad-stader.js';
import { uten } from './uten.js';

export type Choice = Extract<Question, { type: 'single' | 'multi' }>;
export type Scale = Extract<Question, { type: 'scale' }>;

/** The list with one item moved from `i` to `to`. */
export function moved<T>(list: readonly T[], i: number, to: number): T[] {
  const out = [...list];
  const [x] = out.splice(i, 1);
  if (x !== undefined) out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** An answer goes, and with it what pointed at it in the same question: «none of these», the text field that belonged
 * to it, the right answer, the findings that counted it. */
export function withoutOption(q: Choice, id: string): Choice {
  const left = (ids: readonly string[] | undefined) => (ids ?? []).filter((x) => x !== id);
  const next = { ...q, options: q.options.filter((o) => o.id !== id) };
  if (next.exclusive_options) {
    next.exclusive_options = left(next.exclusive_options);
    if (!next.exclusive_options.length) delete next.exclusive_options;
  }
  if (next.free_text?.when) {
    const when = left(next.free_text.when);
    if (when.length) next.free_text = { ...next.free_text, when };
    else delete next.free_text;
  }
  if (next.scenario)
    next.scenario = { ...next.scenario, correct_options: left(next.scenario.correct_options) };
  if (next.findings) next.findings = next.findings.map((f) => ({ ...f, answers: left(f.answers) }));
  return next;
}

/** Findings of a scale after its rows or its end points changed: only numbers and rows it still has. */
export function withinScale(q: Scale): Scale {
  if (!q.findings) return q;
  const has = (n: string) => Number(n) >= q.scale.min && Number(n) <= q.scale.max;
  return {
    ...q,
    findings: q.findings.map((f) => {
      const next = { ...f, answers: f.answers.filter(has) };
      if (next.row !== undefined && !q.rows.some((r) => r.id === next.row)) delete next.row;
      return next;
    }),
  };
}

/** Did only words change? Then typing goes on in one step of «Angre»; anything else is a step of its own. */
export function onlyWords(a: Question, b: Question): boolean {
  const shape = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(shape);
    if (typeof x !== 'object' || x === null) return x;
    if (typeof (x as { nn?: unknown }).nn === 'string') return '';
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)]));
  };
  return canonical(shape(a)) === canonical(shape(b));
}

/* ---------- roles and the leader part ---------- */

/** A changed question in the survey; the leader roles follow the answers of the role question. */
export function withQuestion(c: TemplateContent, q: Question): TemplateContent {
  const next = { ...c, questions: c.questions.map((x) => (x.id === q.id ? q : x)) };
  if (!q.role || !('options' in q)) return next;
  const ids = new Set(q.options.map((o) => o.id));
  return { ...next, leader_roles: c.leader_roles.filter((r) => ids.has(r)) };
}

/** Questions that can say what somebody's role is: one answer, asked to everybody. */
export const roleCandidates = (c: TemplateContent) =>
  c.questions.filter((q) => q.type === 'single' && q.part === 'common');

/** Another question decides who is a leader; none when `id` is null. */
export function setRole(c: TemplateContent, id: string | null): TemplateContent {
  return {
    ...c,
    leader_roles: [],
    questions: c.questions.map((q) => {
      const next = { ...q };
      delete next.role;
      if (q.id !== id) return next;
      // Without an answer to it nobody could be told apart.
      return { ...next, role: true, required: true };
    }),
  };
}

/** The roles that sound like leaders, for a leader part that starts before anybody has said who they are. */
export function guessLeaders(c: TemplateContent): TemplateContent {
  const role = c.questions.find((q) => q.role);
  if (c.leader_roles.length || !role || !('options' in role)) return c;
  const leads = role.options.filter(
    (o) => o.id === 'leiar' || /\b(leiar|leiing|sjef|dagleg leiar)/i.test(o.texts.text.nn),
  );
  return { ...c, leader_roles: leads.map((o) => o.id) };
}

/** The standard role question, after the initials when the survey asks for them. */
export function addRole(
  c: TemplateContent,
  id: string,
  languages: readonly string[],
): TemplateContent {
  const first = sectionsOf(c)[0]?.questions ?? [];
  const before = first.find((q) => !q.identifier);
  const next = insertQuestion(setRole(c, null), roleQuestion(id, languages), {
    in: 0,
    ...(before ? { before: before.id } : {}),
  });
  return { ...next, leader_roles: ['leiar'] };
}

/** Questions for leaders in a survey that never finds out who leads: nobody gets them. */
export const nobodyLeads = (c: TemplateContent) =>
  leaderOf(c).length > 0 && c.leader_roles.length === 0;

/** Points of risk on or off. Off keeps nothing behind: points nobody sees would still count. */
export function withPoints(c: TemplateContent, on: boolean): TemplateContent {
  if (on) {
    const level = (id: 'gron' | 'gul' | 'oransje' | 'raud', nn: string) => ({ id, label: { nn } });
    return {
      ...c,
      score_scale: c.score_scale ?? {
        key: 'risk-0-3',
        levels: [
          level('gron', 'Grøn'),
          level('gul', 'Gul'),
          level('oransje', 'Oransje'),
          level('raud', 'Raud'),
        ] as NonNullable<TemplateContent['score_scale']>['levels'],
      },
    };
  }
  const rest = uten(c, 'score_scale');
  return {
    ...rest,
    questions: c.questions.map((q) =>
      q.type === 'single' && !q.frozen
        ? { ...q, options: q.options.map((o) => uten(o, 'score')) }
        : q,
    ),
  };
}
export const givesPoints = (q: Question) =>
  q.type === 'single' && q.options.some((o) => o.score !== undefined);
export const hasPoints = (c: TemplateContent) => c.questions.some(givesPoints);

/** Every place a condition can stand, and the one there (verkstad-halve.ts). */
export const conditionPlaces = (c: TemplateContent) => [
  ...c.questions.flatMap((q) => [
    { at: q.id, on: q.visible_if },
    ...('options' in q ? q.options.map((o) => ({ at: `${q.id}/${o.id}`, on: o.visible_if })) : []),
  ]),
  ...c.tips.map((t) => ({ at: `end/${t.id}`, on: t.when })),
];

/** Questions numbered in the order they stand (2.44): only while nothing outside the draft knows them by their ids. */
export function renumbered(c: TemplateContent): TemplateContent {
  const names = new Map(ordered(c).map((q, i) => [q.id, `Q${i + 1}`]));
  const at = (e: Expression) => renamedRefs(e, names) ?? e;
  return {
    ...c,
    questions: c.questions.map((q) => {
      const next = { ...q, id: names.get(q.id)! };
      if (q.visible_if !== undefined) next.visible_if = at(q.visible_if);
      if ('options' in next) {
        next.options = next.options.map((o) =>
          o.visible_if === undefined ? o : { ...o, visible_if: at(o.visible_if) },
        );
        if (next.choices_from)
          next.choices_from = names.get(next.choices_from) ?? next.choices_from;
      }
      return next;
    }),
    tips: c.tips.map((t) => ({ ...t, when: at(t.when) })),
  };
}
/** Do the numbers follow the order already? */
export const inOrder = (c: TemplateContent) => ordered(c).every((q, i) => q.id === `Q${i + 1}`);

/* ---------- sections ---------- */

export const removeSection = (c: TemplateContent, index: number): TemplateContent =>
  (sectionsOf(c)[index]?.questions ?? []).reduce((acc, q) => removeQuestion(acc, q.id), c);

/** Everything from this question to the end of its section becomes a section of its own. */
export function splitSection(c: TemplateContent, id: string, title: Text): TemplateContent {
  const sections = sectionsOf(c);
  const s = sections.findIndex((x) => x.questions.some((q) => q.id === id));
  const at = sections[s]?.questions.findIndex((q) => q.id === id) ?? 0;
  if (s < 0 || at < 1) return c;
  const { questions, ...head } = sections[s]!;
  sections.splice(
    s,
    1,
    { ...head, questions: questions.slice(0, at) },
    {
      title,
      questions: questions.slice(at),
    },
  );
  return withSections(c, sections);
}
/** Can this question open a section of its own? Not when it already does. */
export const canSplit = (c: TemplateContent, id: string) =>
  sectionsOf(c).some((s) => s.questions.findIndex((q) => q.id === id) > 0);

export function moveSectionTo(c: TemplateContent, from: number, to: number): TemplateContent {
  return withSections(c, moved(sectionsOf(c), from, to));
}

/* ---------- several questions at once, and copies ---------- */

export const removeQuestions = (c: TemplateContent, ids: readonly string[]) =>
  ids.reduce(removeQuestion, c);

/** In the order they had, one after the other at `place`. */
export function moveQuestions(
  c: TemplateContent,
  ids: readonly string[],
  place: Place,
): TemplateContent {
  const picked = ordered(c).filter((q) => ids.includes(q.id));
  // A section emptied on the way would shift the numbers of those after it: name the target by a question that stays.
  if (place.in === 'leader')
    return picked.reduce((acc, q) => moveQuestion(acc, q.id, { in: 'leader' }), c);
  const target = sectionsOf(c)[place.in];
  const anchor = target?.questions.find((q) => !ids.includes(q.id));
  if (!anchor) return c;
  return picked.reduce((acc, q) => {
    const at = sectionsOf(acc).findIndex((s) => s.questions.some((x) => x.id === anchor.id));
    return moveQuestion(acc, q.id, { in: at });
  }, c);
}

/** `e` with the names of the questions it reads changed; null when it reads one that is not in `names`. */
export function renamedRefs(e: Expression, names: ReadonlyMap<string, string>): Expression | null {
  let whole = true;
  const walk = (x: unknown, element: boolean): unknown => {
    if (Array.isArray(x)) return x.map((v) => walk(v, element));
    if (typeof x !== 'object' || x === null) return x;
    return Object.fromEntries(
      Object.entries(x).map(([op, arg]) => {
        if (op === 'var') {
          if (element || typeof arg !== 'string') return [op, arg];
          const [id, ...row] = arg.split('.');
          const to = names.get(id!);
          if (!to) whole = false;
          return [op, [to ?? id, ...row].join('.')];
        }
        if ((op === 'some' || op === 'count') && Array.isArray(arg))
          return [op, arg.map((v, i) => walk(v, i === 1 || element))];
        return [op, walk(arg, element)];
      }),
    );
  };
  const out = walk(e, false) as Expression;
  return whole ? out : null;
}

/** Copies with new ids that belong together: a condition between two of them is kept, one that reads a question left
 * behind is not. `lift` says what a copy never brings along. */
export function copiesOf(
  questions: readonly Question[],
  freshId: (taken: readonly string[]) => string,
  lift: (q: Question) => Question,
): Question[] {
  const names = new Map<string, string>();
  for (const q of questions) names.set(q.id, freshId([...names.values()]));
  return questions.map((q) => {
    const copy = structuredClone<Question>(q);
    const next = { ...lift(copy), id: names.get(q.id)! };
    const kept = (e: Expression | undefined) =>
      e === undefined ? undefined : (renamedRefs(e, names) ?? undefined);
    const visible = kept(q.visible_if);
    if (visible === undefined) delete next.visible_if;
    else next.visible_if = visible;
    if ('options' in next && 'options' in q) {
      next.options = next.options.map((o, i) => {
        const v = kept(q.options[i]?.visible_if);
        const bare = uten(o, 'visible_if');
        return v === undefined ? bare : { ...bare, visible_if: v };
      });
      const from = q.choices_from && names.get(q.choices_from);
      if (from) next.choices_from = from;
      else delete next.choices_from;
    }
    return next;
  });
}

/** Never the locks, the anchor or the flags: a copy is a question of its own that reads the same. */
export function bare(q: Question): Question {
  const next = { ...q };
  for (const key of ['frozen', 'anchor_key', 'role', 'identifier'] as const) delete next[key];
  return next;
}

/** Inserts questions one after the other: after `after` when it stands in the target, else at its end. */
export function insertAll(
  c: TemplateContent,
  questions: readonly Question[],
  where: number | 'leader',
  after?: string,
): TemplateContent {
  const list = where === 'leader' ? leaderOf(c) : (sectionsOf(c)[where]?.questions ?? []);
  const at = after ? list.findIndex((q) => q.id === after) : -1;
  const next = at >= 0 ? list[at + 1] : undefined;
  return questions.reduce(
    (acc, q) => insertQuestion(acc, q, { in: where, ...(next ? { before: next.id } : {}) }),
    c,
  );
}

/** Questions that bring sections of their own (a pasted text): those before the first heading go where the others
 * would, each heading opens a section after it. */
export function insertWithSections(
  c: TemplateContent,
  questions: readonly Question[],
  where: number | 'leader',
  after?: string,
): TemplateContent {
  if (where === 'leader') return insertAll(c, questions, where, after);
  const first = questions.findIndex((q) => q.texts.section_title);
  const plain = first < 0 ? questions : questions.slice(0, first);
  const sections = sectionsOf(insertAll(c, plain, where, after));
  const own: ReturnType<typeof sectionsOf> = [];
  for (const q of first < 0 ? [] : questions.slice(first)) {
    if (q.texts.section_title) own.push({ title: q.texts.section_title, questions: [] });
    own.at(-1)!.questions.push(q);
  }
  sections.splice(where + 1, 0, ...own);
  return withSections(insertAll(c, plain, where, after), sections);
}

/** Copies of these questions, each group right after the last of them. */
export function duplicateAll(
  c: TemplateContent,
  ids: readonly string[],
  used: readonly string[],
): { content: TemplateContent; ids: string[] } {
  const picked = ordered(c).filter((q) => ids.includes(q.id) && !q.identifier);
  if (!picked.length) return { content: c, ids: [] };
  const copies = copiesOf(picked, (taken) => nextId(c, [...used, ...taken]), bare);
  let content = c;
  for (const part of ['common', 'leader'] as const) {
    const of = copies.filter((_, i) => (picked[i]!.part === 'leader') === (part === 'leader'));
    const last = picked.filter((q) => (q.part === 'leader') === (part === 'leader')).at(-1);
    if (!last) continue;
    const where =
      part === 'leader'
        ? ('leader' as const)
        : sectionsOf(content).findIndex((s) => s.questions.some((q) => q.id === last.id));
    content = insertAll(content, of, where, last.id);
  }
  return { content, ids: copies.map((q) => q.id) };
}
