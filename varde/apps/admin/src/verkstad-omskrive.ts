// A text written anew (2.44): the English of «Administrasjon/kontor» is wrong for «Verkstad», and nothing on the page
// would say so — it is there, so it counts as translated. When the Nynorsk of a text shares no word with what it was,
// its untouched translations go, with a word about it and a way to keep them. A reworded text keeps its own.
import { useRef } from 'react';
import { respondentTexts } from '../../../packages/schema/src/template/respondent-texts.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import type { useToast } from './shell.js';
import type { Lang } from './verkstad-model.js';
import { withText } from './verkstad-tekst.js';

/** Words by their first letters: «leiar» and «leiaren» are one. */
const stems = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((w) => w.slice(0, 4)));
export function isNewText(was: string, now: string): boolean {
  if (!was.trim() || !now.trim() || was.trim().toLowerCase() === now.trim().toLowerCase())
    return false;
  const before = stems(was);
  return ![...stems(now)].some((w) => before.has(w));
}

export interface Outdated {
  key: string;
  lang: Lang;
  text: string;
}
/** Translations left as they were beside a Nynorsk text that is another one now. */
export function outdated(
  before: TemplateContent,
  now: TemplateContent,
  languages: readonly Lang[],
): Outdated[] {
  const was = new Map(respondentTexts(before).map((t) => [t.key, t.text]));
  return respondentTexts(now).flatMap((t) => {
    const old = was.get(t.key);
    if (!old || !isNewText(old.nn, t.text.nn)) return [];
    return languages.flatMap((lang) => {
      const text = t.text[lang] ?? '';
      return lang !== 'nn' && text.trim() && text === old[lang] ? [{ key: t.key, lang, text }] : [];
    });
  });
}

/** Handlers for the editor: a text is compared with what it was when somebody went into its field. */
export function useOmskrive({
  content,
  lang,
  languages,
  change,
  say,
}: {
  content: { readonly current: TemplateContent };
  lang: Lang;
  languages: readonly Lang[];
  change: (fn: (c: TemplateContent) => TemplateContent) => void;
  say: ReturnType<typeof useToast>;
}) {
  const from = useRef<TemplateContent | null>(null);
  const isText = (e: { target: EventTarget }) =>
    e.target instanceof HTMLTextAreaElement ||
    (e.target instanceof HTMLInputElement && e.target.type === 'text');
  return {
    onFocus: (e: { target: EventTarget }) => {
      if (isText(e)) from.current = lang === 'nn' ? content.current : null;
    },
    onBlur: () => {
      const before = from.current;
      from.current = null;
      if (!before) return;
      const gone = outdated(before, content.current, languages);
      if (!gone.length) return;
      const write = (text: (o: Outdated) => string) =>
        change((c) => gone.reduce((acc, o) => withText(acc, o.key, o.lang, text(o)), c));
      write(() => '');
      say(
        `Teksten er ny, så omsetjinga «${gone[0]!.text}» er teken bort. Skriv ei ny under «Omsetjing».`,
        { label: 'Behald ho', run: () => write((o) => o.text) },
      );
    },
  };
}
