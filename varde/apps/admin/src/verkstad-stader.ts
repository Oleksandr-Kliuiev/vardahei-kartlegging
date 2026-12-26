// The places of a survey in the workshop: the nodes of the trail and its sections. Apart from the rest of the model,
// because «Hald fram» on «I dag» names the last place, and the first page does not load the workshop.
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';

export type Text = { nn: string; en?: string | undefined; nb?: string | undefined };

/** Selection keys: a question id, or a node of the trail. Question ids never start with «:». */
export const NODE = {
  settings: ':om',
  intro: ':velkomen',
  invitation: ':invitasjon',
  leader: ':leiar',
  end: ':slutt',
} as const;
export const sectionKey = (n: number) => `:seksjon:${n}`;
/** The trail node of a respondent text's owner (2.16): a question, or a part of the survey. */
export const nodeOfOwner = (owner: string): string =>
  owner === 'intro'
    ? NODE.intro
    : owner === 'invitation'
      ? NODE.invitation
      : owner === 'leader'
        ? NODE.leader
        : owner === 'end'
          ? NODE.end
          : owner;
export const sectionOfKey = (key: string) =>
  key.startsWith(':seksjon:') ? Number(key.slice(9)) : null;

export interface Section {
  title: Text | undefined;
  /** A few words under the title (2.44). */
  text?: Text | undefined;
  questions: Question[];
}

/** Common questions in sections: a section starts at the first question and at every section title. */
export function sectionsOf(c: TemplateContent): Section[] {
  const out: Section[] = [];
  for (const q of c.questions) {
    if (q.part === 'leader') continue;
    if (!out.length || q.texts.section_title)
      out.push({ title: q.texts.section_title, text: q.texts.section_text, questions: [] });
    out[out.length - 1]!.questions.push(q);
  }
  return out;
}
export const leaderOf = (c: TemplateContent) => c.questions.filter((q) => q.part === 'leader');
/** The order a respondent meets the questions in: common part, then the leader part. */
export const ordered = (c: TemplateContent) => [
  ...c.questions.filter((q) => q.part !== 'leader'),
  ...leaderOf(c),
];
