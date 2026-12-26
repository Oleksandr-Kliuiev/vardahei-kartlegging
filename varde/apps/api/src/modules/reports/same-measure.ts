// Is it the same measure in two rounds (2.44)? A figure of the template's own definitions is, by their keys. The
// figures of a survey made in the workshop belong to its version (ADR-020), so a later version compares only where
// the question, its answers with their points and all it depends on are unchanged (`sameMeaning`).
import type { MetricDefinition } from '@varde/schema/metrics/metric-definition';
import type { TemplateContent } from '@varde/schema/template/template';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { FindingRule } from '../findings/finding-rule.js';
import { ownRules, versionOf } from '../findings/own-rules.js';
import type { MetricsService } from '../metrics/metrics.service.js';
import { referenceOf, sameMeaning } from '../metrics/same-meaning.js';

const unchanged = (before: TemplateContent, after: TemplateContent, question: string): boolean =>
  sameMeaning(after, [referenceOf(before)])({
    questions: [{ key: question, part: 'common' }],
  } as MetricDefinition);

const contentOf = (v: { content: unknown }) => v.content as TemplateContent;

/** Do the points of a question say the same in both rounds? */
export async function sameTheme(
  db: PrismaService,
  metrics: MetricsService,
  before: string,
  after: string,
  question: string,
): Promise<boolean> {
  const rounds = await db.round.findMany({
    where: { id: { in: [before, after] } },
    include: { template_version: true },
  });
  const [a, b] = [before, after].map((id) => rounds.find((r) => r.id === id)?.template_version);
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  const zone = async (round: string) => {
    const d = (await metrics.definitionsFor(round)).find(
      (x) => x.kind === 'zone' && x.part === 'common',
    );
    return d && `${d.key}@${d.version}`;
  };
  const [was, now] = await Promise.all([zone(before), zone(after)]);
  return (was !== undefined && was === now) || unchanged(contentOf(a), contentOf(b), question);
}

/** A rule as it reads a round of another version of its survey; null when the question is another one there. A rule
 * of the family reads every round as it is. */
export async function ruleIn(
  db: PrismaService,
  round: { template_version_id: string | null },
  defs: readonly MetricDefinition[],
  rule: FindingRule,
): Promise<FindingRule | null> {
  const made = versionOf(rule.key);
  if (made === null) return rule;
  const after =
    round.template_version_id === null
      ? null
      : await db.templateVersion.findUnique({ where: { id: round.template_version_id } });
  if (!after) return null;
  if (after.version_no === made) return rule;
  const before = await db.templateVersion.findFirst({
    where: { template_id: after.template_id, version_no: made },
  });
  if (!before) return null;
  const [question, id] = rule.key.split('.').slice(-2);
  const asked = contentOf(before).questions.find((q) => q.id.toLowerCase() === question);
  const finding = asked && 'findings' in asked && asked.findings?.find((f) => f.id === id);
  const content = contentOf(after);
  const now = content.questions.find((q) => q.id === asked?.id);
  if (!finding || !now || !unchanged(contentOf(before), content, now.id)) return null;
  const read = ownRules(
    {
      version_no: after.version_no,
      content: { ...content, questions: [{ ...now, findings: [finding] }] },
    },
    defs,
  )[0]?.rule;
  return read
    ? { ...rule, metric_key: read.metric_key, options: read.options, basis: read.basis }
    : null;
}
