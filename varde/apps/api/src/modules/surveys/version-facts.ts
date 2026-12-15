// What a screen says about a published version where a round is started or shown: the title people
// read, «v2» as «Skjema» shows it, the date and the number of questions.
import type { Prisma } from '@prisma/client';

export const versionFacts = {
  id: true,
  label: true,
  // «v2», the number «Skjema» shows (09.12): the wizard names a version the same way.
  version_no: true,
  // An import from before Varde is history, not a newer form: the wizard says so.
  origin: true,
  published_at: true,
  template: { select: { key: true, name: true } },
  content: true,
} as const satisfies Prisma.TemplateVersionSelect;

export function withTitle({
  content,
  ...v
}: Prisma.TemplateVersionGetPayload<{ select: typeof versionFacts }>) {
  const c = content as { questions?: unknown; intro?: { title?: { nn?: unknown } } } | null;
  const title = c?.intro?.title?.nn;
  return {
    ...v,
    // The title people read (2.17): new surveys have keys made from their titles.
    // A name given in Varde (11.11) comes first.
    title: v.template.name?.trim() || (typeof title === 'string' && title.trim() ? title : null),
    question_count: Array.isArray(c?.questions) ? c.questions.length : 0,
  };
}
