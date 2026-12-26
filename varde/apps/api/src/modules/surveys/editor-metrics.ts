import type { Prisma } from '@prisma/client';
import { MetricDefinition } from '@varde/schema/metrics/metric-definition';
import type { Question } from '@varde/schema/template/question';
import type { TemplateContent } from '@varde/schema/template/template';

export const editorMetricPrefix = (versionId: string) => `auto.${versionId.replaceAll('-', '')}.`;

/** The limits of a zone, the same for every survey (ADR-026, docs/sonemodell.md). */
const THRESHOLDS = {
  person: { bounds: [1, 2, 3], compare: '>=' },
  aggregate: { bounds: [0.5, 1.5, 2.5], compare: '>' },
  score_scale: 'risk-0-3',
  levels: ['gron', 'gul', 'oransje', 'raud'],
} as const;
/** Questions with points of risk: one answer each, to everybody. */
export const isScored = (q: Question): q is Extract<Question, { type: 'single' }> =>
  q.type === 'single' && q.part === 'common' && q.options.some((o) => o.score !== undefined);

/** Zone, mean, share with high risk and persons per zone of a survey made in the workshop (2.44), from the points on
 * its own answers: counted as the seeded ones are, and compared only with rounds of the same version. */
export function scoreDefinitions(prefix: string, c: TemplateContent): MetricDefinition[] {
  const scored = c.questions.filter(isScored);
  if (!scored.length) return [];
  const of = (kind: 'mean_score' | 'critical_share' | 'zone' | 'persons_per_zone') =>
    MetricDefinition.parse({
      key: `${prefix}${kind}`,
      version: 1,
      kind,
      part: 'common',
      questions: scored.map((q) => ({ key: q.id, part: 'common' })),
      options_mapping: Object.fromEntries(
        scored.map((q) => [
          q.id,
          Object.fromEntries(
            q.options.flatMap((o) => (o.score === undefined ? [] : [[o.id, o.score]])),
          ),
        ]),
      ),
      scale: 'risk-0-3',
      recall_period: 'Som formulert i spørsmålet.',
      denominator_rule: 'Svar med risikopoeng; svar utan poeng og hoppa spørsmål tel ikkje.',
      ...(kind === 'zone' || kind === 'persons_per_zone' ? { thresholds: THRESHOLDS } : {}),
      populations: ['round_client', 'all_clients'],
      comparability: [],
      first_version: true,
    });
  return [of('mean_score'), of('critical_share'), of('zone'), of('persons_per_zone')];
}

/** A finding about several answers of a question where people pick more than one (2.44): how many picked at least
 * one of them. The sum of the answers would count a person once per answer, and could pass everybody who answered. */
function unionDefinitions(prefix: string, index: number, q: Question): MetricDefinition[] {
  if (q.type !== 'multi' || q.part !== 'common') return [];
  return (q.findings ?? [])
    .filter((f) => f.answers.length > 1)
    .map((f) =>
      MetricDefinition.parse({
        key: `${prefix}q${index}.${f.id}`,
        version: 1,
        kind: 'distribution',
        part: 'common',
        questions: [{ key: q.id, part: 'common' }],
        options_mapping: {
          [q.id]: Object.fromEntries(
            q.options.map((o) => [o.id, f.answers.includes(o.id) ? 'ja' : 'nei']),
          ),
        },
        scale: 'answer_categories',
        recall_period: 'Som formulert i spørsmålet.',
        denominator_rule: 'Personar som har svart; kvar person tel éin gong.',
        populations: ['round_client', 'all_clients'],
        comparability: [],
        first_version: true,
      }),
    );
}

/** Version-specific distributions make no claim of comparability across versions (ADR-020). */
export async function createEditorMetrics(
  tx: Prisma.TransactionClient,
  id: string,
  c: TemplateContent,
) {
  for (const def of scoreDefinitions(editorMetricPrefix(id), c))
    await tx.metricDefinition.create({ data: { key: def.key, version: 1, definition: def } });
  for (const [index, q] of c.questions.entries()) {
    const series =
      q.type === 'single' || q.type === 'multi'
        ? [{ key: q.id, values: q.options.map((o) => o.id) }]
        : q.type === 'scale' || q.type === 'nps'
          ? (q.type === 'scale' ? q.rows.map((r) => `${q.id}.${r.id}`) : [q.id]).map((key) => ({
              key,
              values: Array.from({ length: q.scale.max - q.scale.min + 1 }, (_, n) =>
                String(n + q.scale.min),
              ),
            }))
          : [];
    for (const [row, s] of series.entries()) {
      const def = MetricDefinition.parse({
        key: `${editorMetricPrefix(id)}q${index}.r${row}`,
        version: 1,
        kind: 'distribution',
        part: q.part,
        questions: [{ key: s.key, part: q.part }],
        options_mapping: { [s.key]: Object.fromEntries(s.values.map((v) => [v, v])) },
        scale: 'options',
        recall_period: 'Som formulert i spørsmålet.',
        denominator_rule: 'Svar med minst eitt gyldig val; fleirval kan telje i fleire kategoriar.',
        populations: q.part === 'leader' ? ['leaders_all'] : ['round_client', 'all_clients'],
        comparability: [],
        first_version: true,
      });
      await tx.metricDefinition.create({ data: { key: def.key, version: 1, definition: def } });
    }
    for (const def of unionDefinitions(editorMetricPrefix(id), index, q))
      await tx.metricDefinition.create({ data: { key: def.key, version: 1, definition: def } });
  }
}
