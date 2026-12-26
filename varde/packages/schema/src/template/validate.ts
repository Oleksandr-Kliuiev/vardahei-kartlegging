// Consistency of a template version (ADR-005, ADR-019, ADR-025): references, cycles,
// choices_from, identifier/role, frozen anchors and languages. `TemplateVersionContent` is the
// schema every consumer parses (converter 1.2, publication 1.5, runner, import).
import { CRITERION_MAX_LENGTH, criterionEntries } from './criteria.js';
import { expressionRefs, rowRefs, type Expression } from './expression.js';
import { isChoice, type Question } from './question.js';
import { TemplateContentShape, type TemplateContent } from './template.js';
import { requireLanguages, type Lang, type LocalizedText } from './texts.js';
import { IDENTIFIER_MAX_LENGTH } from './structure.js';

export interface TemplateIssue {
  message: string;
  path: (string | number)[];
}

/** Every localized text of the content with its path (the language gate of ADR-019). */
export function templateTexts(
  c: TemplateContent,
): { path: (string | number)[]; text: LocalizedText }[] {
  const out: { path: (string | number)[]; text: LocalizedText }[] = [];
  const add = (path: (string | number)[], text: LocalizedText | undefined) => {
    if (text !== undefined) out.push({ path, text });
  };
  const i = c.intro;
  add(['intro', 'title'], i.title);
  add(['intro', 'short'], i.short);
  i.letter.forEach((t, n) => add(['intro', 'letter', n], t));
  add(['intro', 'sender'], i.sender);
  i.facts.forEach((t, n) => add(['intro', 'facts', n], t));
  add(['intro', 'contact', 'hours'], i.contact.hours);
  add(['leader_intro', 'title'], c.leader_intro.title);
  add(['leader_intro', 'text'], c.leader_intro.text);
  c.score_scale?.levels.forEach((l, n) => add(['score_scale', 'levels', n, 'label'], l.label));
  c.tips.forEach((t, n) => {
    add(['tips', n, 'title'], t.title);
    add(['tips', n, 'text'], t.text);
  });
  if (c.invitation) {
    add(['invitation', 'letter'], c.invitation.letter);
    for (const [key, t] of Object.entries(c.invitation.poster))
      add(['invitation', 'poster', key], t);
  }
  c.questions.forEach((q, n) => {
    const p = ['questions', n];
    for (const [key, t] of Object.entries(q.texts)) add([...p, 'texts', key], t);
    if (isChoice(q)) {
      q.options.forEach((o, m) => add([...p, 'options', m, 'texts', 'text'], o.texts.text));
      add([...p, 'scenario', 'explanation', 'title'], q.scenario?.explanation.title);
      add([...p, 'scenario', 'explanation', 'text'], q.scenario?.explanation.text);
    }
    if (q.type === 'scale')
      q.rows.forEach((r, m) => add([...p, 'rows', m, 'texts', 'text'], r.texts.text));
    if (q.type === 'scale' || q.type === 'nps') {
      add([...p, 'scale', 'low'], q.scale.low);
      add([...p, 'scale', 'high'], q.scale.high);
    }
    if (q.type !== 'text') add([...p, 'free_text', 'texts', 'text'], q.free_text?.texts.text);
    q.findings?.forEach((f, m) => {
      for (const [key, t] of Object.entries(f.texts)) add([...p, 'findings', m, 'texts', key], t);
    });
  });
  return out;
}

const optionIds = (q: Question): string[] => (isChoice(q) ? q.options.map((o) => o.id) : []);

function questionExpressions(q: Question): Expression[] {
  const out: Expression[] = q.visible_if === undefined ? [] : [q.visible_if];
  if (isChoice(q))
    for (const o of q.options) if (o.visible_if !== undefined) out.push(o.visible_if);
  return out;
}

function hasCycle(edges: Map<string, string[]>): string | undefined {
  const state = new Map<string, 'open' | 'done'>();
  const visit = (id: string): string | undefined => {
    if (state.get(id) === 'done') return undefined;
    if (state.get(id) === 'open') return id;
    state.set(id, 'open');
    for (const next of edges.get(id) ?? []) {
      const found = visit(next);
      if (found !== undefined) return found;
    }
    state.set(id, 'done');
    return undefined;
  };
  for (const id of edges.keys()) {
    const found = visit(id);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** An interview guide (2.20) is read aloud and filled in by Vardahei: every question is free text in
 * the common part, asked always (no condition), with no initials, role, leader part, tips or letter. */
function interviewIssues(
  c: TemplateContent,
  issue: (message: string, path: (string | number)[]) => void,
) {
  c.questions.forEach((q, n) => {
    const p = ['questions', n];
    if (q.type !== 'text') issue(`interview question ${q.id} must be text`, [...p, 'type']);
    if (q.part !== 'common') issue(`interview question ${q.id} must be common`, [...p, 'part']);
    if (q.role || q.identifier) issue(`interview has no role or initials (${q.id})`, p);
    if (q.visible_if !== undefined)
      issue(`interview question ${q.id} has no condition`, [...p, 'visible_if']);
  });
  if (c.identification !== 'none') issue('interview has identification none', ['identification']);
  if (c.leader_roles.length > 0) issue('interview has no leader part', ['leader_roles']);
  if (c.tips.length > 0) issue('interview has no tips', ['tips']);
  if (c.questions.some((q) => q.findings)) issue('interview has no findings', ['questions']);
  if (c.invitation !== undefined) issue('interview has no invitation', ['invitation']);
}

/** The criteria of a rating (3.1) are short texts of a conversation guide; no other survey has them. */
function criteriaIssues(
  c: TemplateContent,
  issue: (message: string, path: (string | number)[]) => void,
) {
  c.questions.forEach((q, n) => {
    for (const [rating, key] of criterionEntries()) {
      const text = q.texts[key];
      if (text === undefined) continue;
      const path = ['questions', n, 'texts', key];
      if (c.audience !== 'interview')
        issue(`criteria belong to a conversation guide (${q.id})`, path);
      else if (Object.values(text).some((s) => (s ?? '').length > CRITERION_MAX_LENGTH))
        issue(`criterion ${rating} of ${q.id} is over ${CRITERION_MAX_LENGTH} characters`, path);
    }
  });
}

/** A finding (2.44) counts answers its question has, and says from which share. */
function findingIssues(
  q: Question,
  p: (string | number)[],
  issue: (message: string, path: (string | number)[]) => void,
) {
  const ids = q.findings?.map((f) => f.id) ?? [];
  if (new Set(ids).size !== ids.length)
    issue(`duplicate finding id in ${q.id}`, [...p, 'findings']);
  q.findings?.forEach((f, m) => {
    const at = [...p, 'findings', m];
    const row = q.type === 'scale' ? (f.row ?? q.rows[0]?.id) : undefined;
    if (f.row !== undefined && !(q.type === 'scale' && q.rows.some((r) => r.id === f.row)))
      issue(`finding: unknown row ${f.row} in ${q.id}`, [...at, 'row']);
    if (f.high < f.medium) issue(`finding of ${q.id}: high below medium`, [...at, 'high']);
    if (!f.answers.length) issue(`finding of ${q.id} counts no answer`, [...at, 'answers']);
    const known = new Set(
      q.type === 'scale' || q.type === 'nps'
        ? Array.from({ length: Math.max(0, q.scale.max - q.scale.min + 1) }, (_, n) =>
            String(n + q.scale.min),
          )
        : optionIds(q),
    );
    if (row !== undefined || q.type !== 'scale')
      for (const a of f.answers)
        if (!known.has(a)) issue(`finding: unknown answer ${a} in ${q.id}`, [...at, 'answers']);
  });
}

export function validateTemplate(c: TemplateContent): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const issue = (message: string, path: (string | number)[]) => issues.push({ message, path });
  const byId = new Map<string, Question>();
  const order = new Map<string, number>();
  c.questions.forEach((q, n) => {
    if (byId.has(q.id)) issue(`duplicate question id ${q.id}`, ['questions', n, 'id']);
    // The keys of findings are in small letters: two such questions would share theirs.
    else if ([...byId.keys()].some((id) => id.toLowerCase() === q.id.toLowerCase()))
      issue(`question id ${q.id} differs from another in its capitals only`, ['questions', n, 'id']);
    byId.set(q.id, q);
    order.set(q.id, n);
    const ids = q.type === 'scale' ? q.rows.map((r) => r.id) : optionIds(q);
    if (new Set(ids).size !== ids.length)
      issue(`duplicate option or row id in ${q.id}`, ['questions', n]);
  });

  const checkRefs = (expr: Expression, path: (string | number)[]) => {
    for (const ref of expressionRefs(expr)) {
      if (!byId.has(ref)) issue(`unknown question ${ref}`, path);
    }
    for (const [qid, row] of rowRefs(expr)) {
      const q = byId.get(qid);
      if (q !== undefined && (q.type !== 'scale' || !q.rows.some((r) => r.id === row))) {
        issue(`unknown row ${qid}.${row}`, path);
      }
    }
  };

  const edges = new Map<string, string[]>();
  c.questions.forEach((q, n) => {
    const p = ['questions', n];
    const deps = questionExpressions(q).flatMap((e) => expressionRefs(e));
    if (q.visible_if !== undefined) checkRefs(q.visible_if, [...p, 'visible_if']);
    if (q.frozen && q.anchor_key === undefined)
      issue(`frozen ${q.id} needs anchor_key`, [...p, 'anchor_key']);
    if (isChoice(q)) {
      const ids = new Set(optionIds(q));
      q.options.forEach((o, m) => {
        if (o.visible_if !== undefined) checkRefs(o.visible_if, [...p, 'options', m, 'visible_if']);
      });
      for (const [field, list] of [
        ['exclusive_options', q.exclusive_options],
        ['free_text', q.free_text?.when],
        ['scenario', q.scenario?.correct_options],
      ] as const) {
        for (const id of list ?? [])
          if (!ids.has(id)) issue(`${field}: unknown option ${id}`, [...p, field]);
      }
      if (q.scenario && !q.scenario.correct_options.length)
        issue(`scenario of ${q.id} has no right answer`, [...p, 'scenario', 'correct_options']);
      if (q.choices_from !== undefined) {
        const src = byId.get(q.choices_from);
        deps.push(q.choices_from);
        if (src === undefined)
          issue(`choices_from: unknown question ${q.choices_from}`, [...p, 'choices_from']);
        else if (src.type !== 'multi' || (order.get(src.id) ?? n) >= n) {
          issue('choices_from must name a multi question earlier in order', [...p, 'choices_from']);
        }
      }
      if (
        q.type === 'multi' &&
        q.min_choices !== undefined &&
        q.max_choices !== undefined &&
        q.min_choices > q.max_choices
      ) {
        issue('min_choices > max_choices', [...p, 'min_choices']);
      }
    }
    findingIssues(q, p, issue);
    if (q.type === 'scale' && q.scale.min >= q.scale.max)
      issue('scale.min must be < scale.max', [...p, 'scale']);
    edges.set(
      q.id,
      deps.filter((d) => byId.has(d)),
    );
  });
  const cycle = hasCycle(edges);
  if (cycle !== undefined) issue(`visible_if cycle through ${cycle}`, ['questions']);
  c.tips.forEach((t, n) => checkRefs(t.when, ['tips', n, 'when']));

  const identifiers = c.questions.filter((q) => q.identifier);
  if (c.identification === 'initials') {
    if (identifiers.length !== 1)
      issue('identification initials needs exactly one identifier', ['questions']);
    for (const q of identifiers) {
      const ok =
        q.type === 'text' && q.single_line && (q.max_length ?? Infinity) <= IDENTIFIER_MAX_LENGTH;
      if (!ok)
        issue(`identifier ${q.id} must be a single-line text of ≤ 8 characters`, ['questions']);
      if (q.part !== 'common')
        issue(`identifier ${q.id} must be in the common part`, ['questions']);
    }
  } else if (identifiers.length > 0) {
    issue('identification none has no identifier', ['questions']);
  }

  const roles = c.questions.filter((q) => q.role);
  if (roles.length > 1) issue('at most one role question', ['questions']);
  if (roles.length === 0 && c.leader_roles.length > 0)
    issue('a role question is required when leader_roles is set', ['leader_roles']);
  const roleOptions = new Set(roles[0] === undefined ? [] : optionIds(roles[0]));
  c.leader_roles.forEach((r, n) => {
    if (!roleOptions.has(r))
      issue(`leader role ${r} is not an option of the role question`, ['leader_roles', n]);
  });

  if (c.audience === 'interview') interviewIssues(c, issue);
  criteriaIssues(c, issue);

  const langs = new Set(c.required_languages);
  if (langs.size !== c.required_languages.length)
    issue('required_languages must be unique', ['required_languages']);
  const needed: Lang[] = c.audience === 'client_survey' ? ['nn', 'en'] : ['nn'];
  for (const lang of needed) {
    if (!langs.has(lang)) issue(`${c.audience} requires ${lang}`, ['required_languages']);
  }
  for (const { path, text } of templateTexts(c)) {
    // Admin-facing labels (dashboard short label, zone names) are nn only (kartlegging `kort`, SONER).
    const adminLabel = path.includes('short_label') || path[0] === 'score_scale';
    const langs = adminLabel ? (['nn'] as Lang[]) : c.required_languages;
    for (const lang of requireLanguages(text, langs)) issue(`missing ${lang}`, path);
  }
  return issues;
}

export const TemplateVersionContent = TemplateContentShape.superRefine((c, ctx) => {
  for (const i of validateTemplate(c))
    ctx.addIssue({ code: 'custom', message: i.message, path: i.path });
});
