// Eitt språk (2.27, the concept of 10.12, docs/varde/design/eitt-sprak): one scale and one set of words for
// how serious something is, on every screen and in what the client gets. Pure: the words of each set (nn and
// nb), how a zone, a finding and a conversation rating become a level, and points from a mean. Answers and
// ratings are never changed: only how they are shown.

/** How serious something is, most urgent first. */
export type Level = 'kritisk' | 'bor' | 'ok';
/** The portal's set of words (Innstillingar). */
export type Ordsett = 'handling' | 'farge' | 'tilstand';
/** Points or words: each person's own on the screens; one setting for what the client gets. */
export type Visning = 'poeng' | 'ord';
export type Lang = 'nn' | 'nb';
export interface Sprak {
  ordsett: Ordsett;
  /** What the client's documents show. */
  kunde: Visning;
  /** What this person sees on the screens. */
  visning: Visning;
  /** Someone has saved the portal setting (else it is the default). */
  saved?: boolean;
}

/** Until someone chooses: the words of «Innsikt» and points (the concept's recommendation). */
export const SPRAK_STANDARD: Sprak = { ordsett: 'handling', kunde: 'poeng', visning: 'poeng' };
export const LEVELS: readonly Level[] = ['kritisk', 'bor', 'ok'];
export const ORDSETT: readonly Ordsett[] = ['handling', 'farge', 'tilstand'];
export const ORDSETT_NAMN: Record<Ordsett, string> = {
  handling: 'Handling',
  farge: 'Farge',
  tilstand: 'Tilstand',
};
export const VISNING_NAMN: Record<Visning, string> = { poeng: 'Poeng', ord: 'Ord' };

const ORD: Record<Ordsett, Record<Lang, Record<Level, string>>> = {
  handling: {
    nn: { ok: 'I orden', bor: 'Bør rettast', kritisk: 'Må følgjast opp' },
    nb: { ok: 'I orden', bor: 'Bør rettes', kritisk: 'Må følges opp' },
  },
  farge: {
    nn: { ok: 'Grøn', bor: 'Gul', kritisk: 'Raud' },
    nb: { ok: 'Grønn', bor: 'Gul', kritisk: 'Rød' },
  },
  tilstand: {
    nn: { ok: 'Ivaretatt', bor: 'Forbetringspotensial', kritisk: 'Manglar' },
    nb: { ok: 'Ivaretatt', bor: 'Forbedringspotensial', kritisk: 'Mangler' },
  },
};
const SONE_ORD: Record<Lang, readonly string[]> = {
  nn: ['Grøn', 'Gul', 'Oransje', 'Raud'],
  nb: ['Grønn', 'Gul', 'Oransje', 'Rød'],
};

/** The word for a level in the chosen set. */
export const levelWord = (level: Level, ordsett: Ordsett, lang: Lang = 'nn'): string =>
  ORD[ordsett][lang][level];
/** The three words of a set, most urgent first (for a choice in Innstillingar). */
export const setWords = (ordsett: Ordsett, lang: Lang = 'nn') =>
  LEVELS.map((l) => levelWord(l, ordsett, lang));

/** Zones 0–3 of a round, a theme, a question or a person. With three words Gul and Oransje are one. */
export const ZONE_LEVEL: readonly Level[] = ['ok', 'bor', 'bor', 'kritisk'];
export const levelOfZone = (zone: number): Level => ZONE_LEVEL[zone] ?? 'bor';
/** «Farge» keeps the four colours of the spreadsheet; the other sets say the level of the zone. */
export const zoneWord = (zone: number | null, ordsett: Ordsett, lang: Lang = 'nn'): string =>
  zone === null
    ? '–'
    : ordsett === 'farge'
      ? (SONE_ORD[lang][zone] ?? '–')
      : levelWord(levelOfZone(zone), ordsett, lang);

/** The colour of a mark: a level has three, a zone with «Farge» its own four. */
export type MarkClass = 'gron' | 'gul' | 'oransje' | 'raud' | 'mog' | 'ingen';
export const LEVEL_CLASS: Record<Level, 'gron' | 'gul' | 'raud'> = {
  ok: 'gron',
  bor: 'gul',
  kritisk: 'raud',
};
const ZONE_CLASS = ['gron', 'gul', 'oransje', 'raud'] as const;
export const zoneClass = (zone: number | null, ordsett: Ordsett): MarkClass =>
  zone === null
    ? 'ingen'
    : ordsett === 'farge'
      ? (ZONE_CLASS[zone] ?? 'ingen')
      : LEVEL_CLASS[levelOfZone(zone)];

/** A finding: a risk is a level; an opportunity is not a risk and gets its own mark. */
export type FindingMark = Level | 'mog';
export const findingMark = (f: { severity: string; level: string }): FindingMark =>
  f.severity === 'opportunity' ? 'mog' : f.level === 'high' ? 'kritisk' : 'bor';
export const MOGLEGHEIT: Record<Lang, string> = { nn: 'Moglegheit', nb: 'Mulighet' };
export const markWord = (m: FindingMark, ordsett: Ordsett, lang: Lang = 'nn'): string =>
  m === 'mog' ? MOGLEGHEIT[lang] : levelWord(m, ordsett, lang);
export const markClass = (m: FindingMark): MarkClass => (m === 'mog' ? 'mog' : LEVEL_CLASS[m]);

/** A conversation rating as a level; «Ikkje aktuelt» has none. */
export const RATING_LEVEL = { ivaretatt: 'ok', forbetring: 'bor', manglar: 'kritisk' } as const;

/** Points 0–100 from a mean 0–3 where lower is better: higher is better, as in the conversations. */
export const poeng = (mean: number): number =>
  Math.round(100 * (1 - Math.min(3, Math.max(0, mean)) / 3));
export const poengText = (mean: number | null | undefined): string =>
  mean === null || mean === undefined ? '–' : String(poeng(mean));

/** The share of answers with high risk (orange or red): what stands when points are not shown. */
export const RISK_LABEL: Record<Lang, string> = {
  nn: 'Svar med høg risiko',
  nb: 'Svar med høy risiko',
};
export const riskText = (share: number | null | undefined, lang: Lang = 'nn'): string =>
  share === null || share === undefined
    ? '–'
    : `${Math.round(share * 100)} % ${lang === 'nb' ? 'av svarene har høy risiko' : 'av svara har høg risiko'}`;

/** A value from the server (or a cache) as a whole choice: anything missing or unknown is the default. */
export function sprakOf(value: unknown): Sprak {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<
    Record<keyof Sprak, unknown>
  >;
  const one = <T extends string>(x: unknown, all: readonly T[], fallback: T): T =>
    all.includes(x as T) ? (x as T) : fallback;
  return {
    ordsett: one(v.ordsett, ORDSETT, SPRAK_STANDARD.ordsett),
    kunde: one(v.kunde, ['poeng', 'ord'], SPRAK_STANDARD.kunde),
    visning: one(v.visning, ['poeng', 'ord'], SPRAK_STANDARD.visning),
    saved: v.saved === true,
  };
}
