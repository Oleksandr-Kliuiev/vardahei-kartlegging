// What the workshop does to the survey as a whole (2.44): new questions and sections, moving, copying and deleting
// one or many, roles and the leader part. Whatever takes something away says so, with «Angre» that brings it back
// where it was, also after other changes since. The page keeps the content; this keeps what happens to it.
import { useEffect, useRef } from 'react';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import {
  addRole,
  bare,
  copiesOf,
  duplicateAll,
  guessLeaders,
  insertAll,
  insertWithSections,
  moveQuestions,
  moveSectionTo,
  removeQuestions,
  removeSection,
  setRole,
  splitSection,
} from './verkstad-endre.js';
import {
  addSection,
  firstQuestion,
  localized,
  moveQuestion,
  nextId,
  restoreQuestion,
  type Lang,
  type Place,
} from './verkstad-model.js';
import {
  NODE,
  leaderOf,
  ordered,
  sectionKey,
  sectionOfKey,
  sectionsOf,
} from './verkstad-stader.js';
import type { useToast } from './shell.js';

export function useStruktur({
  content,
  change,
  selected,
  setSelected,
  select,
  languages,
  used,
  readOnly,
  say,
}: {
  content: TemplateContent;
  change: (fn: (c: TemplateContent) => TemplateContent, key?: string) => void;
  selected: string;
  setSelected: (key: string) => void;
  /** Chooses a stop on the trail and shows its editor. */
  select: (key: string) => void;
  languages: readonly Lang[];
  /** Every question id the survey has had. */
  used: () => string[];
  readOnly: boolean;
  say: ReturnType<typeof useToast>;
}) {
  // «Angre» belongs to this page and the draft on it: the notice goes with them, or the press does nothing.
  const undoing = useRef<(() => void)[]>([]);
  useEffect(() => () => undoing.current.forEach((dismiss) => dismiss()), [readOnly]);

  const fresh = (taken: readonly string[] = []) => nextId(content, [...used(), ...taken]);
  /** The section the chosen question or section is in; -1 for another stop. */
  const here = () => {
    const at = sectionOfKey(selected);
    return at ?? sectionsOf(content).findIndex((s) => s.questions.some((q) => q.id === selected));
  };
  /** What still asks about the questions that went: questions by id, and the advice at the end. */
  const readers = (after: TemplateContent, ids: readonly string[]) => {
    const asks = (x: unknown) =>
      ids.some((id) => new RegExp(`"(var|choices_from)":"${id}(\\.|")`).test(JSON.stringify(x)));
    return [
      ...after.questions.filter(asks).map((q) => q.id),
      ...(after.tips.some(asks) ? ['råda på slutten'] : []),
    ];
  };
  const take = (after: TemplateContent, ids: readonly string[], text: string, back: string) => {
    const before = content;
    const order = ordered(before);
    const last = order.findIndex((q) => q.id === ids.at(-1));
    const next =
      order.slice(last + 1).find((q) => !ids.includes(q.id)) ??
      order.slice(0, last).findLast((q) => !ids.includes(q.id));
    change(() => after);
    select(next?.id ?? NODE.intro);
    const left = readers(after, ids);
    undoing.current.push(
      say(
        left.length
          ? `${text} ${left.join(', ').replace(/, ([^,]*)$/, ' og $1')} spør framleis etter ${ids.length === 1 ? 'det' : 'noko av det'}. Rett det før du publiserer.`
          : text,
        {
          label: 'Angre',
          run: () => {
            change((c) =>
              c === after
                ? before
                : ids.reduce((acc, id) => restoreQuestion(acc, before, id), {
                    ...c,
                    leader_roles: before.leader_roles,
                  }),
            );
            select(back);
          },
        },
      ),
    );
  };

  return {
    add(where: number | 'leader') {
      const id = fresh();
      const q = firstQuestion(content.audience, id, languages);
      change((c) => insertAll(c, [q], where, selected));
      setSelected(id);
    },
    /** Questions from the bank or from a text: what belongs together keeps its conditions. */
    addAll(where: number | 'leader', questions: readonly Question[]) {
      const copies = copiesOf(questions, fresh, bare);
      if (!copies.length) return;
      change((c) => insertWithSections(c, copies, where, selected));
      select(copies[0]!.id);
      if (copies.length > 1) say(`${copies.length} spørsmål er lagde inn.`);
    },
    addSection() {
      const sections = sectionsOf(content);
      const at = here() < 0 ? sections.length - 1 : here();
      const q = firstQuestion(content.audience, fresh(), languages);
      change((c) => addSection(c, at, { ...localized(languages), nn: 'Ny seksjon' }, q));
      setSelected(sectionKey(at + 1));
    },
    remove: (q: Question) =>
      take(removeQuestions(content, [q.id]), [q.id], `${q.id} er sletta.`, q.id),
    removeMany(ids: readonly string[]) {
      const gone = ordered(content)
        .filter((q) => ids.includes(q.id) && !q.identifier)
        .map((q) => q.id);
      if (!gone.length) return;
      const text =
        gone.length === 1 ? `${gone[0]} er sletta.` : `${gone.length} spørsmål er sletta.`;
      take(removeQuestions(content, gone), gone, text, gone[0]!);
    },
    removeSection(index: number) {
      const s = sectionsOf(content)[index];
      if (!s) return;
      const ids = s.questions.map((q) => q.id);
      const name = s.title?.nn.trim() || 'Seksjonen';
      take(
        removeSection(content, index),
        ids,
        `«${name}» er sletta med ${ids.length} spørsmål.`,
        ids[0]!,
      );
    },
    duplicate(ids: readonly string[]) {
      const done = duplicateAll(content, ids, used());
      if (!done.ids.length) return;
      change(() => done.content);
      setSelected(done.ids[0]!);
    },
    move: (id: string, place: Place) => change((c) => moveQuestion(c, id, place)),
    moveMany: (ids: readonly string[], place: Place) => change((c) => moveQuestions(c, ids, place)),
    split(id: string) {
      const at = here();
      change((c) => splitSection(c, id, { ...localized(languages), nn: 'Ny seksjon' }));
      setSelected(sectionKey(at + 1));
    },
    moveSection(from: number, to: number) {
      change((c) => moveSectionTo(c, from, to));
      setSelected(sectionKey(to));
    },
    /** The leader part starts with its first question; without a role question it gets one. */
    startLeader() {
      const id = fresh();
      const role = content.questions.some((q) => q.role) ? null : fresh([id]);
      const q = firstQuestion(content.audience, id, languages);
      change((c) => {
        const next = guessLeaders(role ? addRole(c, role, languages) : c);
        return insertAll(next, [{ ...q, part: 'leader' }], 'leader');
      });
      setSelected(NODE.leader);
    },
    addRole: () => change((c) => addRole(c, fresh(), languages)),
    setRole: (id: string | null) => change((c) => setRole(c, id)),
    hasLeader: leaderOf(content).length > 0 || content.leader_roles.length > 0,
  };
}
export type Struktur = ReturnType<typeof useStruktur>;
