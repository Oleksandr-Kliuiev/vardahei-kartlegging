// «Skriv forslag» without a model (2.24; decision of 08.12): a draft is assembled from texts the portal
// already has and nothing else — for a finding its sentence as the client report writes it and the rule's
// own action text (with «Utfyllande» also the description of the catalogue action linked to the rule), for
// a theme the zone sentences of the concept with the released number, for a question of a
// conversation its rating, the text under «Konklusjon og tiltak» and the catalogue actions chosen for it.
// The guide's criterion for the rating is written for the one who rates («Inga trening.», «Dei veit
// ikkje»), so it goes into the note for Vardahei and never into what the client reads (09.12).
// A finding's sentence is the title of its item; the comment under it does not say it once more.
// No number is written that is not in the released result. Every draft is a draft: a human approves it.
// Eitt språk (2.29): a theme and a rating are said in the words of the portal's set, and a theme's number
// as the client gets it — points 0–100 (higher is better) or the share of answers with high risk — never
// «risikoscore av 3». A draft already written stays as it is.
import type { DraftSource } from '../interviews/interview-draft.js';
import type { InsightFinding, InsightTheme } from '../reports/round-insight.js';
import { RATING_LEVEL } from './insight-input.js';
import type { Tone } from './report-input.js';
import {
  type DocSprak,
  levelWord,
  lower,
  type Ordsett,
  poengText,
  riskText,
  zoneWord,
} from './sprak-ord.js';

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

/** «F12» from «tryggleik.f12», as the line under a finding on «Innsikt». */
export const ruleName = (key: string) => (key.split('.').at(-1) ?? key).toUpperCase();

/** What the client reads under a finding before anybody has written there (2.41), and Vardahei's own note on how
 * it is done. Empty when the portal has no words for it: then the advice is all there is to say. */
export function saidOf(
  s:
    | { kind: 'finding'; finding: Pick<InsightFinding, 'action' | 'client'> | null }
    | { kind: 'tech'; finding: { place: string; detail: string } | null }
    | { kind: 'theme' | 'interview' | 'document' | 'manual' | 'other' },
): { why: string; note: string } {
  if (s.kind === 'finding' && s.finding)
    return { why: s.finding.client.why, note: sentence(s.finding.action) };
  if (s.kind === 'tech' && s.finding?.detail.trim()) {
    const { detail, place } = s.finding;
    return { why: join(detail, place ? `Dette gjeld: ${place}` : ''), note: '' };
  }
  return { why: '', note: '' };
}

export function findingDraft(
  f: Pick<InsightFinding, 'key' | 'tal' | 'text' | 'action' | 'client'>,
  linked: CatalogueAction | null,
  tone: Tone,
  ok: boolean,
  /** The item still has the finding's own sentence as its title, so the comment starts after it. */
  titled = false,
): Draft {
  const said = f.client.why || f.client.action;
  const short = titled ? join(said) : join(`${f.tal} ${f.text}`, said);
  return {
    comment:
      tone === 'lang' && linked?.description.trim() ? join(short, linked.description) : short,
    action: ok ? '' : sentence(f.client.action),
    note: [
      sentence(f.action),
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

/** A theme with its released zone and number; null when privacy hid it (no draft without numbers). With
 * «Farge» it lies in a zone, with the other sets it has the word of its level. */
export function themeDraft(
  t: InsightTheme,
  tone: Tone,
  ok: boolean,
  sprak: DocSprak,
): Draft | null {
  if (t.zone === null || t.mean === null) return null;
  const zone = Math.max(0, Math.min(3, t.zone));
  const [short, more] = ZONE_TEXT[zone]!;
  const where =
    sprak.ordsett === 'farge'
      ? `På området «${t.label}» ligg svara i ${lower(zoneWord(zone, 'farge'))} sone`
      : `På området «${t.label}» er vurderinga «${zoneWord(zone, sprak.ordsett)}»`;
  const s =
    sprak.kunde === 'poeng'
      ? `${where}, med ${poengText(t.mean)}.`
      : t.critical !== null
        ? `${where}. ${riskText(t.critical)}.`
        : `${where}.`;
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

/** «Passordhaldar, MFA og Opplæring»: a list in words. */
export const listText = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} og ${items.at(-1)}`;

/** A marked question of a conversation: only its rating, «Konklusjon og tiltak» and the catalogue
 * actions chosen for it (decisions of 08.12) — never the answer, the notes, the people or the summary.
 * Short: the rating and what Vardahei concluded. «Utfyllande»: also what the chosen actions are. The
 * guide's criterion for the rating is the rater's shorthand, so it stands in the note for Vardahei as
 * what to write from, not in the comment the client reads. */
export function interviewDraft(s: DraftSource, tone: Tone, ok: boolean, ordsett: Ordsett): Draft {
  const word = levelWord(RATING_LEVEL[s.rating], ordsett);
  const rated = `I samtalen med leiinga vart dette vurdert som «${word}».`;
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

/** The advice of a finding as the one action line of the report: whole sentences up to its length. */
export function adviceLine(advice: string, max = 300): string {
  const t = advice.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return sentence(t);
  const end = [...t.slice(0, max).matchAll(/[.!?](?=\s)/g)].at(-1)?.index;
  return end === undefined ? `${t.slice(0, max - 1).trimEnd()}…` : t.slice(0, end + 1);
}

/** A finding of a technical review (2.30): what was found and where, in the words of the review; the advice
 * is the action line. «Utfyllande», or an advice too long for the line, gives the advice under it too. */
export function techDraft(
  f: { title: string; place: string; detail: string; advice: string },
  tone: Tone,
  ok: boolean,
  source: string,
): Draft {
  const line = adviceLine(f.advice);
  const more = tone === 'lang' || line.length < sentence(f.advice).length;
  // The title stands over it already: with nothing more to say of what was seen, it says what we advise.
  const said = join(f.detail, f.place ? `Dette gjeld: ${f.place}` : '');
  return {
    comment: more ? join(said, f.advice) : said || line,
    action: ok ? '' : line,
    note: source,
  };
}

/** The length of a draft (the concept's `generer`): an empty comment gets the report's length; writing
 * again turns the item's last length round. */
export function lengthOf(comment: string, last: string | null, tone: Tone): Tone {
  if (!comment.trim()) return tone;
  return last === 'lang' ? 'kort' : 'lang';
}
