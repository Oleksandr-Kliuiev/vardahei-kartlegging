// Texts of the client report (5.1) in the report languages: nynorsk is the source, English
// and bokmål follow it. The admin controls around the sheet are nynorsk only (ADR-019).
// Eitt språk (2.29): the zone and a finding in the words of the portal's set, in the report's language,
// and the numbers as the client gets them: points 0–100 (higher is better) or no points.
import {
  type FindingMark,
  type Level,
  levelOfZone,
  markWord,
  type Ordsett,
  poeng,
  zoneWord,
} from './sprak.js';

export type ReportLang = 'nn' | 'en' | 'nb';
type Change = { delta: number; kind: string } | null;
type Stats = { mean: number | null; critical: number | null; zone: number | null };

export interface ClientReport {
  class: 'aggregate';
  round_client: string;
  round: { id: string; name: string; type: string; opened: string | null; closed: string | null };
  client: { name: string };
  template: string;
  lang: ReportLang;
  languages: ReportLang[];
  generated: string;
  contact: {
    name: string;
    phone: string;
    email: string;
    hours: Partial<Record<ReportLang, string>>;
  };
  respondents: number | null;
  zone: Stats | null;
  findings: {
    key: string;
    level: 'medium' | 'high';
    severity: 'risk' | 'opportunity';
    lang: 'nn' | 'en';
    tal: string;
    text: string;
    action: string;
    /** Why it matters, in the client's words (2.42); empty for a rule without them. */
    why?: string;
  }[];
  questions: (Stats & { id: string; label: string; before: Stats | null })[];
  comparison: {
    round: { name: string; type: string };
    degree: 'comparable' | 'approximate';
    before: Stats & { respondents: number | null };
    now: Stats & { respondents: number | null };
    change: { mean: Change; critical: Change };
  } | null;
}

/** Only current, client-visible data can support a conclusion. A hidden total alone says nothing
 * about other metrics that may be publishable for a custom survey. */
export function hasReportResults(r: ClientReport): boolean {
  return (
    (r.respondents ?? 0) > 0 ||
    r.findings.length > 0 ||
    [r.zone, ...r.questions].some(
      (s) => s && (s.mean !== null || s.zone !== null || s.critical !== null),
    )
  );
}

export const LANGUAGE_NAMES: Record<ReportLang, string> = {
  nn: 'Nynorsk',
  en: 'English',
  nb: 'Bokmål',
};

const nn = {
  kicker: { tryggleik: 'IT-tryggleik hos', ki: 'KI i kvardagen hos', other: 'Kartlegging hos' },
  made: 'Laga',
  closed: 'avslutta',
  /** The zone with «Farge»; with the other sets the word says the level: «Samla vurdering». */
  zone: 'Sone',
  overall: 'Samla vurdering',
  poeng: 'Poeng',
  of100: 'av 100',
  critical: 'Svar med høg risiko',
  respondents: 'Svar',
  scale: {
    poeng: 'Poenga går frå 0 til 100. Høgare er betre: 100 betyr at alle svara er i orden.',
    ord: 'Vurderinga byggjer på svara frå dei tilsette. Andelen viser kor mange svar som har høg risiko.',
  },
  tooFew:
    'For å verne om kvar enkelt viser vi berre tal som byggjer på svar frå minst tre personar.',
  findings: { tryggleik: 'Dette bør de ta tak i', other: 'Det viktigaste vi fann' },
  noFindings: 'Vi fann ingen tydelege problem i svara.',
  insufficient: {
    tryggleik: 'For få svar til å vurdere IT-tryggleiken.',
    other: 'For få svar til å vurdere resultatet av kartlegginga.',
    next: 'Vi kan avtale ei ny innsamling med dykk.',
  },
  suggest: 'Vi føreslår:',
  compare: (name: string) => `Samanlikna med ${name}`,
  before: 'Før',
  now: 'No',
  change: 'Endring',
  kinds: { betre: 'betre', verre: 'verre', likt: 'likt' } as Record<string, string>,
  points: 'prosentpoeng',
  caveat: {
    comparable: (b: string, n: string) =>
      `Spørsmåla og svaralternativa er dei same, men samanlikninga er omtrentleg: det er ikkje nødvendigvis dei same personane som har svart, og talet på svar er ulikt (${b} før, ${n} no).`,
    approximate: (b: string, n: string) =>
      `Nokre spørsmål eller svaralternativ er endra sidan sist, så samanlikninga er berre omtrentleg. Det er heller ikkje nødvendigvis dei same personane som har svart (${b} svar før, ${n} no).`,
  },
  questions: 'Spørsmål for spørsmål',
  question: 'Spørsmål',
  previous: 'Førre runde',
  dash: '– tyder at det er for få svar til å vise talet.',
  method: 'Om tala',
  methodText:
    'Tala er samla frå svara til dei tilsette. Vi viser berre tal som byggjer på minst tre svar, og vi skjuler grupper som kunne avsløre svara til færre enn tre personar. Rapporten har ingen namn eller initialar og ingen enkeltsvar, og svara frå leiarane er ikkje med.',
  contact: 'Kontakt',
  contactLead: 'Spørsmål om rapporten? Ta kontakt med oss.',
};
export type ReportTexts = typeof nn;

const en: ReportTexts = {
  kicker: { tryggleik: 'IT security at', ki: 'AI in everyday work at', other: 'Survey at' },
  made: 'Made',
  closed: 'closed',
  zone: 'Zone',
  overall: 'Overall assessment',
  poeng: 'Points',
  of100: 'of 100',
  critical: 'Answers with high risk',
  respondents: 'Responses',
  scale: {
    poeng: 'Points go from 0 to 100. Higher is better: 100 means that every answer is in order.',
    ord: "The assessment is based on the employees' answers. The share shows how many answers carry a high risk.",
  },
  tooFew:
    'To protect each person’s privacy, we only show figures based on responses from at least three people.',
  findings: { tryggleik: 'What you should address', other: 'Our main findings' },
  noFindings: 'We found no clear problems in the answers.',
  insufficient: {
    tryggleik: 'Too few responses to assess IT security.',
    other: 'Too few responses to assess the survey results.',
    next: 'We can arrange another round of the survey with you.',
  },
  suggest: 'We suggest:',
  compare: (name) => `Compared with ${name}`,
  before: 'Before',
  now: 'Now',
  change: 'Change',
  kinds: { betre: 'better', verre: 'worse', likt: 'unchanged' },
  points: 'percentage points',
  caveat: {
    comparable: (b, n) =>
      `The questions and answer options are the same, but the comparison is approximate: the people who answered are not necessarily the same, and the number of answers differs (${b} before, ${n} now).`,
    approximate: (b, n) =>
      `Some questions or answer options have changed since last time, so the comparison is only approximate. The people who answered are not necessarily the same either (${b} answers before, ${n} now).`,
  },
  questions: 'Question by question',
  question: 'Question',
  previous: 'Previous round',
  dash: '– means there are too few answers to show the number.',
  method: 'About the numbers',
  methodText:
    "The numbers combine the employees' answers. We only show numbers based on at least three answers, and we hide groups that could reveal the answers of fewer than three people. The report contains no names or initials and no individual answers, and the leaders' answers are not included.",
  contact: 'Contact',
  contactLead: 'Questions about the report? Get in touch.',
};

const nb: ReportTexts = {
  kicker: { tryggleik: 'IT-sikkerhet hos', ki: 'KI i hverdagen hos', other: 'Kartlegging hos' },
  made: 'Laget',
  closed: 'avsluttet',
  zone: 'Sone',
  overall: 'Samlet vurdering',
  poeng: 'Poeng',
  of100: 'av 100',
  critical: 'Svar med høy risiko',
  respondents: 'Svar',
  scale: {
    poeng: 'Poengene går fra 0 til 100. Høyere er bedre: 100 betyr at alle svarene er i orden.',
    ord: 'Vurderingen bygger på svarene fra de ansatte. Andelen viser hvor mange svar som har høy risiko.',
  },
  tooFew:
    'For å verne om hver enkelt viser vi bare tall som bygger på svar fra minst tre personer.',
  findings: { tryggleik: 'Dette bør dere ta tak i', other: 'Det viktigste vi fant' },
  noFindings: 'Vi fant ingen tydelige problemer i svarene.',
  insufficient: {
    tryggleik: 'For få svar til å vurdere IT-sikkerheten.',
    other: 'For få svar til å vurdere resultatet av kartleggingen.',
    next: 'Vi kan avtale en ny innsamling med dere.',
  },
  suggest: 'Vi foreslår:',
  compare: (name) => `Sammenlignet med ${name}`,
  before: 'Før',
  now: 'Nå',
  change: 'Endring',
  kinds: { betre: 'bedre', verre: 'verre', likt: 'likt' },
  points: 'prosentpoeng',
  caveat: {
    comparable: (b, n) =>
      `Spørsmålene og svaralternativene er de samme, men sammenligningen er omtrentlig: det er ikke nødvendigvis de samme personene som har svart, og antall svar er ulikt (${b} før, ${n} nå).`,
    approximate: (b, n) =>
      `Noen spørsmål eller svaralternativer er endret siden sist, så sammenligningen er bare omtrentlig. Det er heller ikke nødvendigvis de samme personene som har svart (${b} svar før, ${n} nå).`,
  },
  questions: 'Spørsmål for spørsmål',
  question: 'Spørsmål',
  previous: 'Forrige runde',
  dash: '– betyr at det er for få svar til å vise tallet.',
  method: 'Om tallene',
  methodText:
    'Tallene er samlet fra svarene til de ansatte. Vi viser bare tall som bygger på minst tre svar, og vi skjuler grupper som kunne avsløre svarene til færre enn tre personer. Rapporten har ingen navn eller initialer og ingen enkeltsvar, og svarene fra lederne er ikke med.',
  contact: 'Kontakt',
  contactLead: 'Spørsmål om rapporten? Ta kontakt med oss.',
};

export const TEXTS: Record<ReportLang, ReportTexts> = { nn, en, nb };

/** The words of the portal's sets in an English report; Nynorsk and Bokmål are those of sprak.ts. */
const EN_WORDS: Record<Ordsett, Record<Level, string>> = {
  handling: { ok: 'In order', bor: 'Should be fixed', kritisk: 'Must be followed up' },
  farge: { ok: 'Green', bor: 'Yellow', kritisk: 'Red' },
  tilstand: { ok: 'In place', bor: 'Room for improvement', kritisk: 'Missing' },
};
const EN_ZONES = ['Green', 'Yellow', 'Orange', 'Red'];
/** A zone as the report says it: «Farge» keeps the four colours, the other sets say the level. */
export function reportZoneWord(zone: number, ordsett: Ordsett, lang: ReportLang): string {
  if (lang !== 'en') return zoneWord(zone, ordsett, lang);
  return ordsett === 'farge' ? (EN_ZONES[zone] ?? '–') : EN_WORDS[ordsett][levelOfZone(zone)];
}
/** A finding: the word of its level, or «Moglegheit» for an opportunity. */
export function reportMarkWord(m: FindingMark, ordsett: Ordsett, lang: ReportLang): string {
  if (lang !== 'en') return markWord(m, ordsett, lang);
  return m === 'mog' ? 'Opportunity' : EN_WORDS[ordsett][m];
}
/** Points 0–100 from a mean; hidden (null) is «–», never zero. */
export const poengOf = (mean: number | null | undefined): string =>
  mean == null ? '–' : String(poeng(mean));

/** 1,23 in nn/nb, 1.23 in en; hidden (null) is «–», never zero. */
export function decimal(x: number | null | undefined, lang: ReportLang): string {
  if (x == null) return '–';
  const s = x.toFixed(2);
  return lang === 'en' ? s : s.replace('.', ',');
}
export function percent(x: number | null | undefined, lang: ReportLang): string {
  if (x == null) return '–';
  return `${Math.round(x * 100)}${lang === 'en' ? '%' : ' %'}`;
}
const MONTHS: Record<ReportLang, readonly string[]> = {
  nn: [
    'januar',
    'februar',
    'mars',
    'april',
    'mai',
    'juni',
    'juli',
    'august',
    'september',
    'oktober',
    'november',
    'desember',
  ],
  nb: [
    'januar',
    'februar',
    'mars',
    'april',
    'mai',
    'juni',
    'juli',
    'august',
    'september',
    'oktober',
    'november',
    'desember',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};
/** Written out by hand: browsers do not all carry nynorsk month names (Intl falls back to en). */
function parts(iso: string, lang: ReportLang) {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return { y, m, d: lang === 'en' ? `${d}` : `${d}.`, month: MONTHS[lang][m - 1] ?? '' };
}
/** «16. oktober 2026», «16 October 2026». */
export function dayText(iso: string, lang: ReportLang): string {
  const p = parts(iso, lang);
  return `${p.d} ${p.month} ${p.y}`;
}
/** «1.–14. oktober 2026», «28. september – 14. oktober 2026», or «avslutta 15. oktober 2026». */
export function periodText(opened: string | null, closed: string | null, lang: ReportLang) {
  if (opened && closed && opened !== closed) {
    const a = parts(opened, lang),
      b = parts(closed, lang);
    if (a.y !== b.y) return `${dayText(opened, lang)} – ${dayText(closed, lang)}`;
    if (a.m !== b.m) return `${a.d} ${a.month} – ${b.d} ${b.month} ${b.y}`;
    return `${a.d}–${b.d} ${b.month} ${b.y}`;
  }
  if (closed) return `${TEXTS[lang].closed} ${dayText(closed, lang)}`;
  return opened ? dayText(opened, lang) : '';
}
export function changeText(c: Change, lang: ReportLang, points = false): string {
  if (!c) return '–';
  const t = TEXTS[lang];
  if (c.kind === 'likt') return t.kinds.likt ?? 'likt';
  const size = points ? `${Math.abs(c.delta)} ${t.points}` : decimal(Math.abs(c.delta), lang);
  return `${c.delta > 0 ? '+' : '−'}${size}, ${t.kinds[c.kind] ?? c.kind}`;
}
/** The change of the points: up is better. «Likt» and the direction are the API's (from the mean). */
export function poengChange(
  before: number | null,
  now: number | null,
  c: Change,
  lang: ReportLang,
): string {
  if (!c || before === null || now === null) return '–';
  const t = TEXTS[lang];
  const delta = poeng(now) - poeng(before);
  if (c.kind === 'likt' || delta === 0) return t.kinds.likt ?? 'likt';
  return `${delta > 0 ? '+' : '−'}${Math.abs(delta)}, ${t.kinds[c.kind] ?? c.kind}`;
}
