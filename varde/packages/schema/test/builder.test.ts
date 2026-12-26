// 2.44: what the survey builder writes without JSON — findings of a question, words under a section's title, and the
// conditions nobody can ever meet.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deadConditions } from '../src/template/dead-conditions.js';
import { emptyTexts, respondentTexts, unfinishedTexts } from '../src/template/respondent-texts.js';
import type { TemplateContent } from '../src/template/template.js';
import { TemplateVersionContent } from '../src/template/validate.js';
import { minimalTemplate } from './support/template.js';

type Tpl = ReturnType<typeof minimalTemplate>;
const q = (t: Tpl, id: string) => t.questions.find((x) => x.id === id)!;
const edit = (fn: (t: Tpl) => void) => {
  const t = minimalTemplate();
  fn(t);
  return t;
};
const said = (t: unknown) =>
  TemplateVersionContent.safeParse(t).error?.issues.map((i) => i.message) ?? [];
const finding = (over: object = {}) => ({
  id: 'f1',
  answers: ['b'],
  medium: 0.25,
  high: 0.5,
  min_count: 2,
  severity: 'risk',
  texts: { text: { nn: 'Mange', en: 'Many' }, action: { nn: 'Gjer', en: 'Do' } },
  ...over,
});

describe('a finding of a question (2.44)', () => {
  it('counts answers the question has', () => {
    expect(said(edit((t) => (q(t, 'Q3').findings = [finding()])))).toEqual([]);
    expect(said(edit((t) => (q(t, 'Q3').findings = [finding({ answers: ['z'] })])))).toEqual([
      'finding: unknown answer z in Q3',
    ]);
    expect(said(edit((t) => (q(t, 'Q3').findings = [finding({ answers: [] })])))).toEqual([
      'finding of Q3 counts no answer',
    ]);
    expect(said(edit((t) => (q(t, 'Q3').findings = [finding({ high: 0.1 })])))).toEqual([
      'finding of Q3: high below medium',
    ]);
    expect(said(edit((t) => (q(t, 'Q3').findings = [finding(), finding()])))).toEqual([
      'duplicate finding id in Q3',
    ]);
  });

  it('counts the numbers of a scale, in one of its rows', () => {
    const scale = (over: object) =>
      edit((t) => {
        const { options: _o, exclusive_options: _e, ...rest } = q(t, 'Q3');
        Object.assign(q(t, 'Q3'), rest, {
          type: 'scale',
          rows: [{ id: 'r1', texts: { text: { nn: 'Rad', en: 'Row' } } }],
          scale: { min: 1, max: 5, low: { nn: 'a', en: 'a' }, high: { nn: 'b', en: 'b' } },
          findings: [finding({ answers: ['1', '2'], ...over })],
        });
        delete q(t, 'Q3').options;
        delete q(t, 'Q3').exclusive_options;
      });
    expect(said(scale({}))).toEqual([]);
    expect(said(scale({ row: 'r1' }))).toEqual([]);
    expect(said(scale({ row: 'r9' }))).toEqual(['finding: unknown row r9 in Q3']);
    expect(said(scale({ answers: ['6'] }))).toEqual(['finding: unknown answer 6 in Q3']);
  });

  it('its words are proofread and translated like the others', () => {
    const t = edit((x) => {
      q(x, 'Q3').findings = [
        finding({ texts: { text: { nn: '', en: '' }, action: { nn: 'Gjer', en: '' } } }),
      ];
      (q(x, 'Q3').texts as Record<string, unknown>).section_text = { nn: '', en: '' };
    }) as unknown as TemplateContent;
    expect(emptyTexts(t).map((x) => x.key)).toEqual(['q.Q3.finding.f1.text']);
    expect(respondentTexts(t).map((x) => x.where)).toContain('Q3: teksten under tittelen');
  });
});

it('a question asked of nobody waits for no words and no translation', () => {
  const empty = (when: unknown) =>
    unfinishedTexts(
      edit((t) => {
        (q(t, 'Q3').texts as { text: unknown }).text = { nn: '', en: '' };
        if (when) q(t, 'Q3').visible_if = when;
      }) as unknown as TemplateContent,
    ).map((x) => x.key);
  expect(empty(undefined)).toEqual(['q.Q3.text']);
  expect(empty({ '==': ['vis', 'aldri'] })).toEqual([]);
  // Asked of some is asked; «always», written out, too.
  expect(empty({ '==': [{ var: 'Q2' }, 'leiar'] })).toEqual(['q.Q3.text']);
  expect(empty({ '==': ['alltid', 'alltid'] })).toEqual(['q.Q3.text']);
});

describe('conditions nobody can meet (2.44)', () => {
  const dead = (fn: (t: Tpl) => void) => deadConditions(edit(fn) as unknown as TemplateContent);
  it('a question that comes later, and an answer that is gone', () => {
    expect(dead(() => undefined)).toEqual([]);
    expect(dead((t) => (q(t, 'Q2').visible_if = { in: ['a', { var: 'Q3' }] }))).toEqual([
      { owner: 'Q2', reads: 'Q3', why: 'later' },
    ]);
    expect(dead((t) => (q(t, 'Q4').visible_if = { '==': [{ var: 'Q2' }, 'sjef'] }))).toEqual([
      { owner: 'Q4', reads: 'Q2', why: 'answer', answer: 'sjef' },
    ]);
    expect(dead((t) => (q(t, 'Q3').visible_if = { '==': [{ var: 'Q4' }, 'ja'] }))).toEqual([
      { owner: 'Q3', reads: 'Q4', why: 'later' },
    ]);
  });
  it('advice and single answers too; «answered» and hidden questions ask for no answer', () => {
    const tip = (when: unknown) => ({ id: 't', when, title: { nn: 'a' }, text: { nn: 'b' } });
    expect(dead((t) => (t.tips = [tip({ in: [{ var: 'Q2' }, ['leiar', 'x']] })]))).toEqual([
      { owner: 'end', part: 't', reads: 'Q2', why: 'answer', answer: 'x' },
    ]);
    expect(
      dead((t) => {
        (q(t, 'Q3').options as Record<string, unknown>[])[0]!.visible_if = {
          '!': [{ '!=': [{ var: 'Q2' }, ''] }],
        };
        q(t, 'Q4').visible_if = { '==': ['vis', 'aldri'] };
      }),
    ).toEqual([]);
  });
  it('the seeded surveys have none', () => {
    for (const name of ['tryggleik.2026-10-13', 'ki.2026-10-13']) {
      const file = new URL(`../../../config/seed/templates/${name}.json`, import.meta.url);
      const { content } = JSON.parse(readFileSync(file, 'utf8')) as { content: TemplateContent };
      expect(deadConditions(content)).toEqual([]);
    }
  });
});
