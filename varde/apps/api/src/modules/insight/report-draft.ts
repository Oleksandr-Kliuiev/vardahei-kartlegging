// «Skriv forslag» without a model (2.24; decision of 08.12): a draft is assembled from texts the portal
// already has and nothing else — for a finding its sentence as the client report writes it and the rule's
// own action text (with «Utfyllande» also the description of the catalogue action linked to the rule), for
// a theme the zone sentences of the concept with the released risk score, for a question of a
// conversation its rating, the text under «Konklusjon og tiltak» and the catalogue actions chosen for it.
// The guide's criterion for the rating is written for the one who rates («Inga trening.», «Dei veit
// ikkje»), so it goes into the note for Vardahei and never into what the client reads (09.12).
// A finding's sentence is the title of its item; the comment under it does not say it once more.
// No number is written that is not in the released result. Every draft is a draft: a human approves it.
import type { DraftSource } from '../interviews/interview-draft.js';
import type { InsightFinding, InsightTheme } from '../reports/round-insight.js';
import type { Tone } from './report-input.js';

export interface Draft {
  comment: string;
  /** «Tilrådd oppfølging»; empty for what is in order. */
  action: string;
  /** For Vardahei only; empty when the portal has nothing for us. */
  note: string;
}
export interface CatalogueAction {
  name: string;
  description: string;
  seminar_topic: string;
}

/** A text as a sentence: a full stop unless it already ends a sentence. */
export function sentence(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  return /[.!?…»"”)]$/u.test(t) ? t : `${t}.`;
}
const join = (...parts: string[]) => parts.map(sentence).filter(Boolean).join(' ');

/** «1,9» from 1.9, as the risk score is written on «Innsikt». */
export const decimal = (x: number) => x.toFixed(1).replace('.', ',');
/** The zone words of the concept («grøn sone»), red included. */
const ZONE = ['grøn', 'gul', 'oransje', 'raud'] as const;

/** «F12» from «tryggleik.f12», as the line under a finding on «Innsikt». */
export const ruleName = (key: string) => (key.split('.').at(-1) ?? key).toUpperCase();

export function findingDraft(
  f: Pick<InsightFinding, 'key' | 'tal' | 'text' | 'action'>,
  linked: CatalogueAction | null,
  tone: Tone,
  ok: boolean,
  /** The item still has the finding's own sentence as its title, so the comment starts after it. */
  titled = false,
): Draft {
  const short = titled ? join(f.action) : join(`${f.tal} ${f.text}`, f.action);
  return {
    comment:
      tone === 'lang' && linked?.description.trim() ? join(short, linked.description) : short,
    action: ok ? '' : sentence(f.action),
    note: [
      `Funn-regel ${ruleName(f.key)}`,
      ...(linked?.seminar_topic.trim() ? [`Seminartema: «${linked.seminar_topic.trim()}»`] : []),
    ].join(' · '),
  };
}

/** The concept's sentences per zone (after `TEMA`): the short text and what «Utfyllande» adds. The red
 * zone is not in the concept; its two sentences are new (2.24) in the same voice. */
const ZONE_TEXT: readonly (readonly [string, string])[] = [
  [
    'Vanane er gode, og vi tilrår ingen nye tiltak no. Dette er i orden.',
    'Vi måler på nytt i neste runde.',
  ],
  [
    'Det meste fungerer, men nokre vanar bør strammast inn. Vi tilrår å ta det opp på neste personalmøte.',
    'Vardahei IT kan stille med eit kort opplegg.',
  ],
  [
    'Her er det tydeleg rom for betring, og vi tilrår konkrete tiltak dei neste tre månadene.',
    'Sjå dei enkelte funna for kva vi føreslår.',
  ],
  [
    'Her er risikoen høg, og vi tilrår å setje i gang tiltak så snart som mogleg.',
    'Vardahei IT kan hjelpe med å velje kva som bør gjerast først.',
  ],
];

/** A theme with its released zone and risk score; null when privacy hid it (no draft without numbers). */
export function themeDraft(t: InsightTheme, tone: Tone, ok: boolean): Draft | null {
  if (t.zone === null || t.mean === null) return null;
  const zone = Math.max(0, Math.min(3, t.zone));
  const [short, more] = ZONE_TEXT[zone]!;
  const s = `På området «${t.label}» ligg svara i ${ZONE[zone]} sone, med risikoscore ${decimal(t.mean)} av 3.`;
  return {
    comment: tone === 'lang' ? join(s, short, more) : join(s, short),
    action: ok
      ? ''
      : zone >= 2
        ? `Lag ein tiltaksplan for «${t.label}» saman med Vardahei IT.`
        : `Ta opp «${t.label}» på neste personalmøte.`,
    note: 'Henta frå publiserte samla tal. Ingen svar per person.',
  };
}

/** The rating words of «Samtalar». */
export const RATING_WORD = {
  manglar: 'Manglar',
  forbetring: 'Forbetringspotensial',
  ivaretatt: 'Ivaretatt',
} as const;

/** «Passordhaldar, MFA og Opplæring»: a list in words. */
export const listText = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} og ${items.at(-1)}`;

/** A marked question of a conversation: only its rating, «Konklusjon og tiltak» and the catalogue
 * actions chosen for it (decisions of 08.12) — never the answer, the notes, the people or the summary.
 * Short: the rating and what Vardahei concluded. «Utfyllande»: also what the chosen actions are. The
 * guide's criterion for the rating is the rater's shorthand, so it stands in the note for Vardahei as
 * what to write from, not in the comment the client reads. */
export function interviewDraft(s: DraftSource, tone: Tone, ok: boolean): Draft {
  const rated = `I samtalen med leiinga vart dette vurdert som «${RATING_WORD[s.rating]}».`;
  const criterion = s.criterion?.trim() ?? '';
  const more = s.actions
    .filter((a) => a.description.trim())
    .map((a) => `${a.name}: ${a.description}`);
  const topics = [...new Set(s.actions.map((a) => a.seminar_topic.trim()).filter(Boolean))];
  return {
    comment: tone === 'lang' ? join(rated, s.conclusion, ...more) : join(rated, s.conclusion),
    action: ok ? '' : sentence(listText(s.actions.map((a) => a.name.trim()).filter(Boolean))),
    note: [
      ...(criterion ? [`Kriterium i guiden: «${criterion.replace(/\.$/u, '')}»`] : []),
      ...(topics.length ? [`Seminartema: ${topics.map((t) => `«${t}»`).join(', ')}`] : []),
    ].join(' · '),
  };
}

/** The length of a draft (the concept's `generer`): an empty comment gets the report's length; writing
 * again turns the item's last length round. */
export function lengthOf(comment: string, last: string | null, tone: Tone): Tone {
  if (!comment.trim()) return tone;
  return last === 'lang' ? 'kort' : 'lang';
}
