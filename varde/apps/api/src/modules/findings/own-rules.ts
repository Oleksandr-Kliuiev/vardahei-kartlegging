// The findings a survey carries itself (2.44): written at the question in the workshop, made into rules when the
// version is published. A rule belongs to its version — its key says which — so it never reads the rounds of another
// one, and it is changed where it was written: in the survey, not under «Funn og tiltak».
import type { Prisma } from '@prisma/client';
import type { MetricDefinition } from '@varde/schema/metrics/metric-definition';
import { neverAsked } from '@varde/schema/template/hidden';
import type { QuestionFinding } from '@varde/schema/template/question';
import type { TemplateContent } from '@varde/schema/template/template';
import { areaOf } from '../plans/tech-import.js';
import { FindingRule } from './finding-rule.js';

const OWN = /^(.+)\.v([1-9]\d*)\.([a-z0-9_]+)\.(f[1-9]\d*)$/;

/** The version a rule belongs to; null for a rule of the whole family. */
export const versionOf = (key: string): number | null => {
  const m = OWN.exec(key);
  return m ? Number(m[2]) : null;
};
/** The same finding in every version of the survey: what a report compares from one round to the next. */
export const subjectOf = (key: string): string => key.replace(OWN, '$1.$3.$4');
/** The question a rule is about, as the key of a family rule: `tryggleik.f5`, `trivsel.q7`. */
export const questionOf = (key: string): string => key.replace(OWN, '$1.$3');
/** Does a rule count for rounds of this version? */
export const countsFor = (key: string, version: number | null): boolean => {
  const own = versionOf(key);
  return own === null || own === version;
};

/** Braces are the placeholders of computed rules; here they are only signs somebody typed. */
const plain = (s: string) => s.replaceAll('{', '(').replaceAll('}', ')').trim();
const two = (t: { nn: string; en?: string | undefined } | undefined) => ({
  nn: plain(t?.nn ?? ''),
  en: plain(t?.en ?? '') || plain(t?.nn ?? ''),
});

/** Is this the figure of just these answers together? */
const countsAnyOf = (d: MetricDefinition, series: string, f: QuestionFinding) => {
  const yes = Object.entries(d.options_mapping[series] ?? {}).flatMap(([a, b]) =>
    b === 'ja' ? [a] : [],
  );
  return (
    d.scale === 'answer_categories' &&
    d.key.endsWith(`.${f.id}`) &&
    yes.length === new Set(f.answers).size &&
    yes.every((a) => f.answers.includes(a))
  );
};

/** The rules of one version, read from its content and the distributions its rounds are counted with. */
export function ownRules(
  v: { version_no: number; content: TemplateContent },
  defs: readonly MetricDefinition[],
): { rule: FindingRule; client: { area: string; action: object; why: object } }[] {
  const out: ReturnType<typeof ownRules> = [];
  for (const q of v.content.questions) {
    if (q.part !== 'common' || q.type === 'text' || q.identifier || neverAsked(q)) continue;
    for (const f of q.findings ?? []) {
      const series = q.type === 'scale' ? `${q.id}.${f.row ?? q.rows[0]!.id}` : q.id;
      // Of several answers a person may pick together, each person counts once (editor-metrics.ts).
      const union = q.type === 'multi' && f.answers.length > 1;
      const def = defs.find(
        (d) =>
          d.kind === 'distribution' &&
          d.part === 'common' &&
          d.questions[0]?.key === series &&
          (union ? countsAnyOf(d, series, f) : d.scale !== 'answer_categories'),
      );
      const buckets = def?.options_mapping[series] ?? {};
      const options = [
        ...new Set(f.answers.flatMap((a) => (buckets[a] === undefined ? [] : [`${buckets[a]}`]))),
      ];
      if (!def || !options.length) continue;
      const text = two(f.texts.text);
      const action = two(f.texts.action);
      // Without words there is nothing to say: only a question nobody is asked may be left so.
      if (!text.nn || !action.nn) continue;
      out.push({
        rule: FindingRule.parse({
          key: `${v.content.key}.v${v.version_no}.${q.id.toLowerCase()}.${f.id}`,
          version: 1,
          channel: 'aggregate',
          metric_key: def.key,
          options,
          basis: def.key,
          threshold: { medium: f.medium, high: f.high },
          min_count: f.min_count,
          text,
          action_text: action,
          severity: f.severity,
          order: 1000 + out.length,
        }),
        client: {
          area: f.area ?? areaOf(text.nn, action.nn),
          action,
          why: { nn: plain(f.texts.why?.nn ?? ''), en: two(f.texts.why).en },
        },
      });
    }
  }
  return out;
}

export async function createOwnRules(
  tx: Prisma.TransactionClient,
  v: { version_no: number; content: TemplateContent },
  defs: readonly MetricDefinition[],
  who: string,
) {
  for (const { rule, client } of ownRules(v, defs)) {
    await tx.findingRule.create({
      data: { key: rule.key, version: 1, channel: rule.channel, definition: rule },
    });
    await tx.findingClientText.create({
      data: { rule_key: rule.key, ...client, updated_by: who, updated_at: new Date() },
    });
  }
}
