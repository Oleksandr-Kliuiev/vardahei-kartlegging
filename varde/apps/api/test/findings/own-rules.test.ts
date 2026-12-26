// 2.44: the findings a survey carries itself become rules of its version.
import { describe, expect, it } from 'vitest';
import type { TemplateContent } from '@varde/schema/template/template';
import type { MetricDefinition } from '@varde/schema/metrics/metric-definition';
import {
  countsFor,
  ownRules,
  questionOf,
  subjectOf,
  versionOf,
} from '../../src/modules/findings/own-rules.js';
import { isScored, scoreDefinitions } from '../../src/modules/surveys/editor-metrics.js';
import { languageContent } from '../../src/modules/rounds/runner-content.js';
import { structureOf } from '../../src/modules/surveys/question-structure.js';

const t = (nn: string, en = '') => ({ nn, en });
const finding = {
  id: 'f1',
  answers: ['nei', 'usikker'],
  medium: 0.25,
  high: 0.5,
  min_count: 2,
  severity: 'risk' as const,
  texts: { text: t('Mange har ikkje {backup}'), action: t('Slå på backup', 'Turn on backup') },
};
const content = {
  key: 'trivsel',
  questions: [
    {
      id: 'Q3',
      type: 'single',
      part: 'common',
      texts: { text: t('Backup?') },
      options: [
        { id: 'ja', texts: { text: t('Ja') }, score: 0 },
        { id: 'nei', texts: { text: t('Nei') }, score: 3 },
        { id: 'usikker', texts: { text: t('Usikker') } },
      ],
      findings: [finding],
    },
    {
      id: 'Q4',
      type: 'scale',
      part: 'common',
      texts: { text: t('Kor nøgd?') },
      rows: [{ id: 'r1', texts: { text: t('') } }],
      scale: { min: 1, max: 5, low: t('a'), high: t('b') },
      findings: [{ ...finding, id: 'f2', answers: ['1', '2'], area: 'folk' }],
    },
    // Asked of leaders only: their answers never become a finding of the client.
    { id: 'Q5', type: 'nps', part: 'leader', texts: { text: t('?') }, findings: [finding] },
  ],
} as unknown as TemplateContent;
const distribution = (key: string, values: string[], name: string) =>
  ({
    key: name,
    version: 1,
    kind: 'distribution',
    part: 'common',
    scale: 'options',
    questions: [{ key, part: 'common' }],
    options_mapping: { [key]: Object.fromEntries(values.map((v) => [v, v])) },
  }) as unknown as MetricDefinition;
const defs = [
  distribution('Q3', ['ja', 'nei', 'usikker'], 'auto.a.q0.r0'),
  distribution('Q4.r1', ['1', '2', '3', '4', '5'], 'auto.a.q1.r0'),
];

describe('findings a survey carries itself (2.44)', () => {
  it('count the answers chosen in the distribution its rounds are counted with', () => {
    const rules = ownRules({ version_no: 2, content }, defs);
    expect(rules.map((r) => r.rule.key)).toEqual(['trivsel.v2.q3.f1', 'trivsel.v2.q4.f2']);
    expect(rules[0]!.rule).toMatchObject({
      metric_key: 'auto.a.q0.r0',
      options: ['nei', 'usikker'],
      threshold: { medium: 0.25, high: 0.5 },
      // Braces are placeholders of computed rules; without English the client reads the Nynorsk words.
      text: { nn: 'Mange har ikkje (backup)', en: 'Mange har ikkje (backup)' },
      action_text: { nn: 'Slå på backup', en: 'Turn on backup' },
    });
    expect(rules[0]!.client.area).toBe('backup');
    expect(rules[1]!.client.area).toBe('folk');
  });

  it('of several answers a person can pick together, everybody counts once', () => {
    const q = content.questions[0]!;
    const multi = { ...q, type: 'multi' } as unknown as TemplateContent['questions'][number];
    const made = [distribution('Q3', ['ja', 'nei', 'usikker'], 'auto.a.q0.r0')];
    const read = (questions: unknown[], from = made) =>
      ownRules({ version_no: 1, content: { ...content, questions } as TemplateContent }, from);
    // The sum of the two answers is no number of people: without a figure for both there is no rule.
    expect(read([multi])).toEqual([]);
    const both = {
      ...made[0]!,
      key: 'auto.a.q0.f1',
      scale: 'answer_categories',
      options_mapping: { Q3: { ja: 'nei', nei: 'ja', usikker: 'ja' } },
    } as MetricDefinition;
    expect(read([multi], [...made, both])[0]!.rule).toMatchObject({
      metric_key: 'auto.a.q0.f1',
      options: ['ja'],
    });
    // A question with one answer keeps its own distribution.
    expect(read([q], [both, ...made])[0]!.rule.metric_key).toBe('auto.a.q0.r0');
  });

  it('a question nobody is asked gives no rule, also when its finding has no words', () => {
    const hidden = {
      ...content.questions[0]!,
      visible_if: { '==': [1, 2] },
      findings: [{ ...finding, texts: { text: t(''), action: t('') } }],
    };
    const read = (questions: unknown[]) =>
      ownRules({ version_no: 1, content: { ...content, questions } as TemplateContent }, defs);
    expect(read([hidden])).toEqual([]);
    // Shown to everybody by a condition that always holds: it counts.
    expect(
      read([{ ...hidden, visible_if: { '!=': ['a', 'b'] }, findings: [finding] }]),
    ).toHaveLength(1);
  });

  it('belong to one version, and are the same finding in the next', () => {
    expect(versionOf('trivsel.v2.q3.f1')).toBe(2);
    expect(versionOf('tryggleik.f5')).toBeNull();
    expect(countsFor('tryggleik.f5', 3)).toBe(true);
    expect(countsFor('trivsel.v2.q3.f1', 3)).toBe(false);
    expect(subjectOf('trivsel.v2.q3.f1')).toBe(subjectOf('trivsel.v7.q3.f1'));
    expect(questionOf('trivsel.v2.q3.f1')).toBe('trivsel.q3');
    expect(questionOf('tryggleik.f5')).toBe('tryggleik.f5');
  });

  it('a zone counts the points of single questions to everybody', () => {
    expect(content.questions.filter(isScored).map((q) => q.id)).toEqual(['Q3']);
    const scores = scoreDefinitions('auto.a.', content);
    expect(scores.map((d) => d.key)).toEqual([
      'auto.a.mean_score',
      'auto.a.critical_share',
      'auto.a.zone',
      'auto.a.persons_per_zone',
    ]);
    expect(scores[0]!.options_mapping).toEqual({ Q3: { ja: 0, nei: 3 } });
    expect(scoreDefinitions('auto.a.', { ...content, questions: [content.questions[1]!] })).toEqual(
      [],
    );
  });

  it('never reach the one who answers, and are no change of a question', () => {
    expect(JSON.stringify(languageContent(content, ['nn']))).not.toContain('Mange har ikkje');
    const bare = { ...content.questions[0]! };
    delete bare.findings;
    expect(structureOf(content.questions[0]!)).toBe(structureOf(bare));
  });
});
