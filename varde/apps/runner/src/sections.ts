// A section's title and words stand on its first question. When that one is not asked of this person, they stand on the
// first of the section that is, so nobody answers questions under the wrong heading (2.44).
import type { Question } from '@varde/schema/template/question';

export function carrySections(all: readonly Question[], shown: readonly Question[]): Question[] {
  const visible = new Set(shown.map((q) => q.id));
  const out: Question[] = [];
  let waiting: Pick<Question['texts'], 'section_title' | 'section_text'> | null = null;
  let part: Question['part'] | undefined;
  for (const q of all) {
    // The leader part has a heading of its own.
    if (q.part !== part) waiting = null;
    part = q.part;
    const { section_title, section_text } = q.texts;
    if (section_title) waiting = { section_title, ...(section_text ? { section_text } : {}) };
    if (!visible.has(q.id)) continue;
    out.push(waiting && !section_title ? { ...q, texts: { ...q.texts, ...waiting } } : q);
    waiting = null;
  }
  return out;
}
