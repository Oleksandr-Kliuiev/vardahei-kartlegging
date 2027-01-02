// What a line of the journal is about, by name: «Samtale fullført» of whom, «Skjema publisert», which one. One
// query per kind for a whole page. What is deleted has no name, and the screen says the kind. A contact is never
// named here: who reads the names of contacts is itself written in the journal (2.17).
import { conversationNames } from '../modules/interviews/interview-names.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { versionFacts, withTitle } from '../modules/surveys/version-facts.js';

const KINDS = [
  'seminar',
  'template_version',
  'survey_template',
  'check_list',
  'report_template',
] as const;
type Kind = (typeof KINDS)[number];
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function targetNames(
  prisma: PrismaService,
  targets: readonly (string | null)[],
): Promise<Record<string, string>> {
  const ids = Object.fromEntries(KINDS.map((k) => [k, new Set<string>()])) as Record<
    Kind,
    Set<string>
  >;
  const known = [...new Set(targets)].flatMap((t) =>
    t && UUID.test(t.split(':')[1] ?? '') ? [t] : [],
  );
  for (const target of known) {
    const [kind = '', id = ''] = target.split(':');
    if ((KINDS as readonly string[]).includes(kind)) ids[kind as Kind].add(id);
  }
  const out: Record<string, string> = {};
  const put = (kind: Kind, id: string, name: string | null) => {
    if (name) out[`${kind}:${id}`] = name;
  };
  const of = (kind: Kind) => ({ id: { in: [...ids[kind]] } });
  const read: Record<Kind, () => Promise<void>> = {
    seminar: async () => {
      const rows = await prisma.seminar.findMany({
        where: of('seminar'),
        select: { id: true, topic_nn: true },
      });
      for (const r of rows) put('seminar', r.id, r.topic_nn);
    },
    template_version: async () => {
      const rows = await prisma.templateVersion.findMany({
        where: of('template_version'),
        select: versionFacts,
      });
      for (const r of rows.map(withTitle))
        put('template_version', r.id, r.title && `${r.title} · v${r.version_no}`);
    },
    survey_template: async () => {
      const rows = await prisma.surveyTemplate.findMany({
        where: of('survey_template'),
        select: {
          id: true,
          name: true,
          versions: { select: versionFacts, orderBy: { version_no: 'desc' }, take: 1 },
        },
      });
      for (const r of rows)
        put(
          'survey_template',
          r.id,
          r.name ?? (r.versions[0] ? withTitle(r.versions[0]).title : null),
        );
    },
    check_list: async () => {
      const rows = await prisma.checkList.findMany({
        where: of('check_list'),
        select: { id: true, name: true },
      });
      for (const r of rows) put('check_list', r.id, r.name);
    },
    report_template: async () => {
      const rows = await prisma.reportTemplate.findMany({
        where: of('report_template'),
        select: { id: true, name: true },
      });
      for (const r of rows) put('report_template', r.id, r.name);
    },
  };
  const [talks] = await Promise.all([
    conversationNames(prisma, known),
    ...KINDS.filter((k) => ids[k].size).map((k) => read[k]()),
  ]);
  return { ...out, ...talks };
}
