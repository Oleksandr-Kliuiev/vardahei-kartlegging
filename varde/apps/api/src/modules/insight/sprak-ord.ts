// Eitt språk (2.29, the concept of 10.12) in what the server writes for the client: the words of the portal's
// set for a level and a zone, points 0–100 (higher is better) and the share of answers with high risk, in
// Nynorsk as the admin's sprak.ts has them. Pure. Only how something is said changes: never a level, a
// zone or a rating.
import type { Sprak } from '../surveys/sprak.service.js';
import { type Level, ZONE_LEVEL } from './insight-input.js';

export type Ordsett = Sprak['ordsett'];
/** The portal's setting as a document needs it: its words and whether the client gets points. */
export type DocSprak = Pick<Sprak, 'ordsett' | 'kunde'>;

const ORD: Record<Ordsett, Record<Level, string>> = {
  handling: { ok: 'I orden', bor: 'Bør rettast', kritisk: 'Må følgjast opp' },
  farge: { ok: 'Grøn', bor: 'Gul', kritisk: 'Raud' },
  tilstand: { ok: 'Ivaretatt', bor: 'Forbetringspotensial', kritisk: 'Manglar' },
};
/** «Farge» keeps the four colours of a round's zones. */
const SONE = ['Grøn', 'Gul', 'Oransje', 'Raud'] as const;

export const levelWord = (level: Level, ordsett: Ordsett): string => ORD[ordsett][level];
export const zoneWord = (zone: number, ordsett: Ordsett): string =>
  ordsett === 'farge' ? (SONE[zone] ?? '–') : levelWord(ZONE_LEVEL[zone] ?? 'bor', ordsett);
/** «Må følgjast opp» → «må følgjast opp», inside a sentence. */
export const lower = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** Points 0–100 from a mean 0–3 where lower is better: 100 × (1 − mean / 3). */
export const poengOf = (mean: number) => Math.round(100 * (1 - Math.min(3, Math.max(0, mean)) / 3));
export const poengText = (mean: number) => `${poengOf(mean)} av 100 poeng`;
/** «37 % av svara har høg risiko»: what stands instead of points. */
export const riskText = (share: number) => `${Math.round(share * 100)} % av svara har høg risiko`;

/** A theme as «Innsikt» and an item of the report name it: «Deling av filer: bør rettast»; with «Farge»
 * the zone as before, «Deling av filer: gul sone». */
export const themeTitle = (label: string, zone: number, ordsett: Ordsett) =>
  `${label}: ${lower(zoneWord(zone, ordsett))}${ordsett === 'farge' ? ' sone' : ''}`;
