// 2.44: the pure side of building a survey without JSON — conditions of every type, answers that go with everything
// that pointed at them, copies that keep the conditions between them, sections, roles and pasted text.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Expression } from '../../../packages/schema/src/template/expression.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { evaluate } from '../../../packages/rules/src/runner/expression.js';
import {
  addRole,
  bare,
  copiesOf,
  duplicateAll,
  guessLeaders,
  inOrder,
  insertWithSections,
  moveQuestions,
  moved,
  nobodyLeads,
  onlyWords,
  removeQuestions,
  removeSection,
  renumbered,
  renamedRefs,
  setRole,
  splitSection,
  withPoints,
  withQuestion,
  withinScale,
  withoutOption,
  type Choice,
} from '../src/verkstad-endre.js';
import { newFinding } from '../src/verkstad-funn.js';
import { pastedQuestions, readPasted } from '../src/verkstad-lim.js';
import { isNewText, outdated } from '../src/verkstad-omskrive.js';
import { changeType, newQuestion } from '../src/verkstad-model.js';
import { sectionsOf } from '../src/verkstad-stader.js';
import {
  ALWAYS,
  NEVER,
  OPS,
  conditionWords,
  expressionWords,
  fixed,
  freshRule,
  readCondition,
  withOp,
  writeCondition,
  type Condition,
  type Rule,
} from '../src/verkstad-vilkar.js';

const t = (nn: string) => ({ nn, en: nn });
const single = (id: string, over: object = {}): Question => ({
  id,
  type: 'single',
  part: 'common',
  texts: { text: t(`Spørsmål ${id}`) },
  options: [
    { id: 'a1', texts: { text: t('Ja') } },
    { id: 'a2', texts: { text: t('Nei') } },
  ],
  ...over,
});
const titled = (q: Question, title: string): Question => ({
  ...q,
  texts: { ...q.texts, section_title: t(title) },
});
const survey = (questions: Question[], over: Partial<TemplateContent> = {}) =>
  ({
    key: 'k',
    audience: 'client_survey',
    identification: 'none',
    required_languages: ['nn', 'en'],
    leader_roles: [],
    tips: [],
    max_tips: 0,
    intro: {
      title: t('Tittel'),
      short: t('Kort'),
      minutes: 5,
      letter: [],
      sender: t('Vardahei IT'),
      facts: [],
      contact: { name: 'A', phone: '1', email: 'a@example.invalid', hours: t('Alltid') },
    },
    leader_intro: { title: t('Leiar'), text: t('Tekst') },
    questions,
    ...over,
  }) as unknown as TemplateContent;
const seed = (name: string) =>
  (
    JSON.parse(
      readFileSync(
        resolve(process.cwd(), `../../config/seed/templates/${name}.2026-10-13.json`),
        'utf8',
      ),
    ) as { content: TemplateContent }
  ).content;

describe('conditions', () => {
  const types = ['single', 'multi', 'scale', 'nps', 'text'] as const;
  const c = survey(types.map((type) => newQuestion(type, `Q_${type}`, ['nn'])));
  const kindOf = (id: string) => c.questions.find((q) => q.id === id)?.type;
  /** An answer that meets the rule, and one that does not. */
  const tried: Record<string, [Rule, unknown, unknown][]> = {
    single: [
      [{ q: 'Q_single', op: 'er', v: ['a1'] }, 'a1', 'a2'],
      [{ q: 'Q_single', op: 'er_ikkje', v: ['a1'] }, 'a2', 'a1'],
      [{ q: 'Q_single', op: 'er_ein_av', v: ['a1', 'a2'] }, 'a2', 'a3'],
      [{ q: 'Q_single', op: 'er_ingen_av', v: ['a1', 'a2'] }, 'a3', 'a2'],
      [{ q: 'Q_single', op: 'svart', v: [] }, 'a1', undefined],
      [{ q: 'Q_single', op: 'ikkje_svart', v: [] }, undefined, 'a1'],
    ],
    multi: [
      [{ q: 'Q_multi', op: 'inneheld', v: ['a1'] }, ['a1', 'a2'], ['a2']],
      [{ q: 'Q_multi', op: 'inneheld_ikkje', v: ['a1'] }, ['a2'], ['a1']],
      [{ q: 'Q_multi', op: 'er_ein_av', v: ['a1', 'a2'] }, ['a2'], ['a3']],
      [{ q: 'Q_multi', op: 'minst_val', v: ['2'] }, ['a1', 'a2'], ['a1']],
      [{ q: 'Q_multi', op: 'hogst_val', v: ['1'] }, ['a1'], ['a1', 'a2']],
      [{ q: 'Q_multi', op: 'svart', v: [] }, ['a1'], undefined],
      [{ q: 'Q_multi', op: 'ikkje_svart', v: [] }, undefined, ['a1']],
    ],
    scale: [
      [{ q: 'Q_scale', row: 'r1', op: 'minst', v: ['3'] }, { r1: 3 }, { r1: 2 }],
      [{ q: 'Q_scale', row: 'r1', op: 'hogst', v: ['3'] }, { r1: 3 }, { r1: 4 }],
      [{ q: 'Q_scale', row: 'r1', op: 'tal', v: ['3'] }, { r1: 3 }, { r1: 4 }],
      [{ q: 'Q_scale', op: 'svart', v: [] }, { r1: 1 }, undefined],
      [{ q: 'Q_scale', op: 'ikkje_svart', v: [] }, undefined, { r1: 1 }],
    ],
    nps: [
      [{ q: 'Q_nps', op: 'minst', v: ['9'] }, 9, 8],
      [{ q: 'Q_nps', op: 'svart', v: [] }, 0, undefined],
      [{ q: 'Q_nps', op: 'ikkje_svart', v: [] }, undefined, 0],
    ],
    text: [
      [{ q: 'Q_text', op: 'svart', v: [] }, 'noko', ''],
      [{ q: 'Q_text', op: 'ikkje_svart', v: [] }, undefined, 'noko'],
    ],
  };

  it('every comparison says what the runner then does, and reads back as itself', () => {
    for (const type of types) {
      for (const [rule, yes, no] of tried[type]!) {
        const e = writeCondition({ logic: 'og', rules: [rule] }, kindOf)!;
        const with_ = (v: unknown) => (v === undefined ? {} : { [rule.q]: v }) as never;
        expect(evaluate(e, with_(yes)), `${type} ${rule.op} ja`).toBe(true);
        expect(evaluate(e, with_(no)), `${type} ${rule.op} nei`).toBe(false);
        const read = readCondition(e) as Condition;
        expect(read.rules, `${type} ${rule.op}`).toEqual([rule]);
      }
      // Nothing on the menu is left untried.
      const offered = OPS[type].map(([op]) => op);
      const seen = tried[type]!.map(([r]) => r.op);
      expect(offered.filter((op) => !seen.includes(op) && type !== 'nps')).toEqual([]);
    }
  });

  it('groups mix «alle» and «eitt held», and unfinished rules are not written', () => {
    const cond: Condition = {
      logic: 'og',
      rules: [
        { q: 'Q_single', op: 'er', v: ['a1'] },
        {
          logic: 'eller',
          rules: [
            { q: 'Q_multi', op: 'inneheld', v: ['a1'] },
            { q: 'Q_nps', op: 'minst', v: ['9'] },
            { q: 'Q_nps', op: 'minst', v: [] },
          ],
        },
        { logic: 'eller', rules: [{ q: '', op: 'er', v: [] }] },
      ],
    };
    const e = writeCondition(cond, kindOf)!;
    expect(evaluate(e, { Q_single: 'a1', Q_nps: 10 })).toBe(true);
    expect(evaluate(e, { Q_single: 'a1', Q_nps: 1 })).toBe(false);
    expect((readCondition(e) as Condition).rules).toHaveLength(2);
    expect(conditionWords(c, cond)).toMatch(/ og \(.* eller .*\)\.$/);
  });

  it('always, never, and a comparison that keeps what still fits', () => {
    expect([fixed(undefined), fixed(ALWAYS), fixed(NEVER)]).toEqual(['alltid', 'alltid', 'aldri']);
    expect(fixed({ '==': [{ var: 'Q_single' }, 'a1'] })).toBeNull();
    expect(evaluate(ALWAYS, {})).toBe(true);
    expect(evaluate(NEVER, {})).toBe(false);
    expect(expressionWords(c, NEVER)).toBe('Blir ikkje vist for nokon.');
    const src = c.questions[0]!;
    const er = { ...freshRule(src), v: ['a1'] };
    expect(withOp(er, 'er_ein_av', src).v).toEqual(['a1']);
    expect(withOp(er, 'svart', src).v).toEqual([]);
    // «None of these» is no choice made.
    const multi = { ...c.questions[1]!, exclusive_options: ['a2'] } as Question;
    const n = { ...withOp(freshRule(multi), 'minst_val', multi), v: ['1'] };
    const e = writeCondition({ logic: 'og', rules: [n] }, kindOf)!;
    expect(evaluate(e, { Q_multi: ['a2'] })).toBe(false);
    expect(evaluate(e, { Q_multi: ['a1'] })).toBe(true);
  });

  it('the conditions of the ready surveys are all rules, but one', () => {
    const odd: string[] = [];
    for (const name of ['tryggleik', 'ki']) {
      const s = seed(name);
      const all: [string, Expression | undefined][] = [
        ...s.questions.map((q) => [q.id, q.visible_if] as [string, Expression | undefined]),
        ...s.questions.flatMap((q) =>
          'options' in q
            ? q.options.map((o) => [q.id, o.visible_if] as [string, Expression | undefined])
            : [],
        ),
        ...s.tips.map((x) => [x.id, x.when] as [string, Expression | undefined]),
      ];
      for (const [id, e] of all) {
        if (e === undefined) continue;
        const read = readCondition(e);
        if (read === 'avansert' || read === null) odd.push(id);
        expect(expressionWords(s, e)).not.toMatch(/[{}[\]]/);
      }
    }
    expect(odd).toEqual(['K4']);
  });
});

describe('answers', () => {
  it('an answer goes with everything that pointed at it', () => {
    const q = single('Q1', {
      type: 'multi',
      exclusive_options: ['a2'],
      free_text: { texts: { text: t('Skriv') }, when: ['a2'] },
      scenario: { correct_options: ['a2'], explanation: { title: t('x'), text: t('y') } },
      findings: [{ ...newFinding(single('Q1'), ['nn']), answers: ['a1', 'a2'] }],
    }) as Choice;
    const next = withoutOption(q, 'a2');
    expect(next.options.map((o) => o.id)).toEqual(['a1']);
    expect(next.exclusive_options).toBeUndefined();
    // The field belonged to that answer; the others keep theirs.
    expect(next.free_text).toBeUndefined();
    expect(next.scenario!.correct_options).toEqual([]);
    expect(next.findings![0]!.answers).toEqual(['a1']);
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  });

  it('a scale keeps findings of numbers and rows it still has', () => {
    const q = newQuestion('scale', 'Q1', ['nn']) as Extract<Question, { type: 'scale' }>;
    q.findings = [{ ...newFinding(q, ['nn']), answers: ['1', '5'], row: 'r9' }];
    q.scale.max = 4;
    expect(withinScale(q).findings![0]).toMatchObject({ answers: ['1'] });
    expect(withinScale(q).findings![0]).not.toHaveProperty('row');
  });

  it('another type keeps the text field, and what the answers meant while there are the same answers', () => {
    const q = single('Q1', {
      free_text: { texts: { text: t('Skriv') }, when: ['a2'] },
      findings: [newFinding(single('Q1'), ['nn'])],
    });
    const multi = changeType(q, 'multi', ['nn']) as Choice;
    expect(multi.free_text!.when).toEqual(['a2']);
    expect(multi.findings).toHaveLength(1);
    const nps = changeType(q, 'nps', ['nn']) as Extract<Question, { type: 'nps' }>;
    expect(nps.free_text).toEqual({ texts: { text: t('Skriv') } });
    expect(nps.findings).toBeUndefined();
    expect(changeType(q, 'text', ['nn'])).not.toHaveProperty('free_text');
  });
});

it('words typed are one step to undo; anything else is a step of its own', () => {
  const q = single('Q1') as Choice;
  const typed = { ...q, texts: { text: t('Anna ordlyd') } };
  expect(onlyWords(q, typed)).toBe(true);
  expect(onlyWords(q, withoutOption(q, 'a2'))).toBe(false);
  expect(onlyWords(q, { ...q, required: true })).toBe(false);
  expect(onlyWords(q, { ...q, texts: { ...q.texts, help: t('Hjelp') } })).toBe(false);
});

describe('roles and leaders', () => {
  const role = single('R', {
    role: true,
    options: [
      { id: 'x', texts: { text: t('Dagleg leiar') } },
      { id: 'y', texts: { text: t('Tilsett') } },
    ],
  });
  it('the role question can change its answers, and move to another question', () => {
    const c = survey([role, single('Q1')], { leader_roles: ['x'] });
    const less = withQuestion(c, withoutOption(role as Choice, 'x'));
    expect(less.leader_roles).toEqual([]);
    const other = setRole(c, 'Q1');
    expect(other.questions.map((q) => !!q.role)).toEqual([false, true]);
    expect(other.leader_roles).toEqual([]);
    expect(removeQuestions(c, ['R']).leader_roles).toEqual([]);
    expect(guessLeaders({ ...c, leader_roles: [] }).leader_roles).toEqual(['x']);
  });
  it('a leader part without a leader is found, and a new role question answers it', () => {
    const c = survey([titled(single('Q1'), 'A'), single('L1', { part: 'leader' })]);
    expect(nobodyLeads(c)).toBe(true);
    const next = addRole(c, 'Q2', ['nn', 'en']);
    expect(nobodyLeads(next)).toBe(false);
    expect(next.questions.map((q) => q.id)).toEqual(['Q2', 'Q1', 'L1']);
    expect(sectionsOf(next)[0]!.title!.nn).toBe('A');
  });
  it('points off leaves none behind', () => {
    const q = single('Q1');
    (q as Choice).options[0]!.score = 3;
    const on = withPoints(survey([q]), true);
    expect(on.score_scale!.levels).toHaveLength(4);
    const off = withPoints(on, false);
    expect(off.score_scale).toBeUndefined();
    expect(JSON.stringify(off)).not.toContain('score');
  });
});

describe('several questions at once', () => {
  const c = survey([
    titled(single('Q1'), 'A'),
    single('Q2', { visible_if: { '==': [{ var: 'Q1' }, 'a1'] } }),
    titled(single('Q3', { visible_if: { '==': [{ var: 'Q2' }, 'a1'] } }), 'B'),
    titled(single('Q4'), 'C'),
  ]);
  const ids = (x: TemplateContent) => sectionsOf(x).map((s) => s.questions.map((q) => q.id));

  it('move, split, delete a section', () => {
    // «A» loses both its questions on the way, so the sections after it change numbers.
    expect(ids(moveQuestions(c, ['Q2', 'Q1'], { in: 2 }))).toEqual([['Q3'], ['Q4', 'Q1', 'Q2']]);
    expect(ids(splitSection(c, 'Q2', t('Ny')))).toEqual([['Q1'], ['Q2'], ['Q3'], ['Q4']]);
    expect(splitSection(c, 'Q1', t('Ny'))).toBe(c);
    expect(ids(removeSection(c, 0))).toEqual([['Q3'], ['Q4']]);
  });

  it('copies keep the conditions between them, and no others', () => {
    const { content, ids: made } = duplicateAll(c, ['Q2', 'Q3'], ['Q9']);
    expect(made).toEqual(['Q10', 'Q11']);
    const of = (id: string) => content.questions.find((q) => q.id === id)!;
    // Q2 read Q1, which was not copied; Q3 read Q2, which was.
    expect(of('Q10').visible_if).toBeUndefined();
    expect(of('Q11').visible_if).toEqual({ '==': [{ var: 'Q10' }, 'a1'] });
    expect(
      renamedRefs(
        { '>=': [{ count: [{ var: 'Q1' }, { '!=': [{ var: '' }, 'x'] }] }, 1] },
        new Map([['Q1', 'Z']]),
      ),
    ).toEqual({
      '>=': [{ count: [{ var: 'Z' }, { '!=': [{ var: '' }, 'x'] }] }, 1],
    });
    const locked = copiesOf([single('F1', { frozen: true, anchor_key: 'F1' })], () => 'N1', bare);
    expect(locked[0]).not.toHaveProperty('frozen');
    expect(locked[0]).not.toHaveProperty('anchor_key');
  });

  it('questions with headings open sections after the one they are put in', () => {
    const next = insertWithSections(
      c,
      [single('N1'), titled(single('N2'), 'Ny'), single('N3')],
      0,
      'Q1',
    );
    expect(ids(next)).toEqual([['Q1', 'N1', 'Q2'], ['N2', 'N3'], ['Q3'], ['Q4']]);
  });
});

it('questions are numbered in the order they stand, and what asks about them follows', () => {
  const c = survey(
    [
      single('Q7'),
      single('Q2', { visible_if: { '==': [{ var: 'Q7' }, 'a1'] }, choices_from: 'Q7' }),
      single('L1', { part: 'leader' }),
    ],
    { tips: [{ id: 't', when: { '==': [{ var: 'Q2' }, 'a1'] }, title: t('a'), text: t('b') }] },
  );
  expect(inOrder(c)).toBe(false);
  const next = renumbered(c);
  expect(inOrder(next)).toBe(true);
  expect(next.questions.map((q) => q.id)).toEqual(['Q1', 'Q2', 'Q3']);
  expect(next.questions[1]).toMatchObject({
    visible_if: { '==': [{ var: 'Q1' }, 'a1'] },
    choices_from: 'Q1',
  });
  expect(next.tips[0]!.when).toEqual({ '==': [{ var: 'Q2' }, 'a1'] });
});

it('a text written anew leaves its translation behind; a reworded one keeps it', () => {
  expect(isNewText('Administrasjon/kontor', 'Verkstad')).toBe(true);
  expect(isNewText('Leiar', 'Dagleg leiar')).toBe(false);
  expect(isNewText('Brukar du MFA?', 'Brukar du tofaktor (MFA)?')).toBe(false);
  expect(isNewText('Ja', 'Nei')).toBe(true);
  expect(isNewText('ja', 'Ja')).toBe(false);
  expect(isNewText('', 'Verkstad')).toBe(false);
  expect(isNewText('Verkstad', '')).toBe(false);
  const before = survey([single('Q1')]);
  const now = structuredClone(before);
  const options = (now.questions[0] as Choice).options;
  options[0]!.texts.text.nn = 'Alltid';
  options[1]!.texts.text = { nn: 'Aldri', en: 'Never' };
  // The second was translated anew in the same go: it stays.
  expect(outdated(before, now, ['nn', 'en'])).toEqual([
    { key: 'q.Q1.option.a1', lang: 'en', text: 'Ja' },
  ]);
});

describe('pasted text', () => {
  const read = (raw: string) => readPasted(raw).map((q) => [q.type, q.text, q.answers]);
  it('numbers and bullets, paragraphs, and answers after a blank line', () => {
    const wanted = [
      ['single', 'Har de backup?', ['Ja', 'Nei']],
      ['text', 'Kva kan bli betre?', []],
    ];
    expect(read('1. Har de backup?\n- Ja\n- Nei\n2. Kva kan bli betre?')).toEqual(wanted);
    expect(read('Har de backup?\nJa\nNei\n\nKva kan bli betre?')).toEqual(wanted);
    expect(read('Har de backup?\n\n• Ja\n• Nei\n\nKva kan bli betre?')).toEqual(wanted);
    expect(read('Har de backup?\n\nJa\nNei\n\nKva kan bli betre?')).toEqual(wanted);
    expect(read('Har de backup?\tJa\tNei\nKva kan bli betre?\t\t')).toEqual(wanted);
    expect(read('Har de backup?\r\na) Ja\r\nb) Nei\r\n\r\nKva kan bli betre?')).toEqual(wanted);
  });
  it('kinds, headings, required and «Anna: …»', () => {
    const list = readPasted(
      'E-post:\nKva brukar du? (fleire val)\n- Outlook\n- Anna: …\n\nKor nøgd er du? (1–5)*\n\nVil du tilrå oss? (0-10)\n\n# Folk\nKven spør du?',
    );
    expect(list.map((q) => q.type)).toEqual(['multi', 'scale', 'nps', 'text']);
    expect(list.map((q) => q.text)).toEqual([
      'Kva brukar du?',
      'Kor nøgd er du?',
      'Vil du tilrå oss?',
      'Kven spør du?',
    ]);
    expect(list.map((q) => q.section)).toEqual(['E-post', undefined, undefined, 'Folk']);
    expect(list[1]!.required).toBe(true);
    const made = pastedQuestions(list, ['nn', 'en']);
    expect(made[0]).toMatchObject({
      type: 'multi',
      options: [{ id: 'a1' }, { id: 'a2', texts: { text: { nn: 'Anna', en: '' } } }],
      free_text: { when: ['a2'] },
    });
    expect(made[1]).toMatchObject({ scale: { min: 1, max: 5 } });
  });
  it('nothing, and words that only look like something', () => {
    expect(read('')).toEqual([]);
    expect(read('  \n\n ')).toEqual([]);
    expect(read('Kva skjedde i 2024-2025?')).toEqual([['text', 'Kva skjedde i 2024-2025?', []]]);
    expect(read('Kor mange (av fleire)?')[0]![1]).toBe('Kor mange (av fleire)?');
  });
});
