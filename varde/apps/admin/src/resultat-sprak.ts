// Eitt språk (2.28) for the results of a round, the comparison of rounds and the seminar «Før og etter»
// (the concept of 10.12, `resultat()` and `forklaring()` in docs/varde/design/eitt-sprak): the texts per
// mode, the zone limits in points or in words, and a change that reads right in both modes: points up is
// better, the share of answers with high risk down is better, and the word says which. Pure.
import type { MetricCell, Stats } from './dashboard-models.js';
import { levelOfZone, LEVELS, levelWord, type Ordsett, poeng, zoneWord } from './sprak.js';

/** Under «Samla vurdering»: what the numbers mean, per mode. */
export const forklaring = (poengVis: boolean) =>
  poengVis
    ? 'Høgare er betre: 100 poeng betyr at alt er i orden. Same skala i rundar og samtalar.'
    : 'Ingen poeng: ordet seier kvar kunden står, andelen seier kor mykje som har høg risiko.';

/** «Sone» with the four colours, else the level the set's word says. */
export const soneNamn = (ordsett: Ordsett) => (ordsett === 'farge' ? 'Sone' : 'Vurdering');

// The zone limits of the metric definition (zone.v1): a question or the company is in zone i when its
// mean is above limit i; a person when the mean is at or above it. The zones come from the server; the
// limits are only told here, in points.
const AGGREGATE = [0.5, 1.5, 2.5].map(poeng);
const PERSON = [1, 2].map(poeng);

type Limits = [word: string, limit: string][];
/** The limits of the zones in the words of the set: in points, or without a number. A limit stays on
 * the line of its word, and a «·» never starts a line (no-break spaces). */
export function soneGrenser(ordsett: Ordsett, poengVis: boolean): string {
  if (!poengVis)
    return 'Ordet byggjer på alle svara: jo meir risiko i svara, jo meir alvorleg ord. For ein tilsett er grensene litt mildare enn for spørsmål og bedrift.';
  const [a0, a1, a2] = AGGREGATE as [number, number, number];
  const [p0, p1] = PERSON as [number, number];
  const z = (zone: number) => zoneWord(zone, ordsett);
  const w = (l: 'ok' | 'bor' | 'kritisk') => levelWord(l, ordsett);
  const line = (parts: Limits) =>
    parts.map(([word, limit]) => `${word}\u00a0${limit.replace(/ /g, '\u00a0')}`).join('\u00a0· ');
  const [company, person]: [Limits, Limits] =
    ordsett === 'farge'
      ? [
          [
            [z(0), `frå ${a0} poeng`],
            [z(1), `${a1}–${a0}`],
            [z(2), `${a2}–${a1}`],
            [z(3), `under ${a2}`],
          ],
          [
            [z(0), `over ${p0}`],
            [z(1), `${p1}–${p0}`],
            [z(2), `1–${p1}`],
            [z(3), 'ved 0 poeng'],
          ],
        ]
      : [
          [
            [w('ok'), `frå ${a0} poeng`],
            [w('bor'), `${a2}–${a0}`],
            [w('kritisk'), `under ${a2}`],
          ],
          [
            [w('ok'), `over ${p0}`],
            [w('bor'), `1–${p0}`],
            [w('kritisk'), 'ved 0 poeng'],
          ],
        ];
  return `Spørsmål og bedrift:\u00a0${line(company)}. Tilsett:\u00a0${line(person)}.`;
}

/** Employees per zone, the most urgent first; with three words gul and oransje are one level. A part
 * that privacy holds back makes the sum unknown. */
export function perNiva(
  persons: readonly { cell: MetricCell | null }[],
  ordsett: Ordsett,
): { zone: number; count: number | null }[] {
  const count = (zones: number[]) => {
    let sum = 0;
    for (const z of zones) {
      const c = persons[z]?.cell;
      if (!c || c.suppressed) return null;
      sum += c.numerator;
    }
    return sum;
  };
  return ordsett === 'farge'
    ? [3, 2, 1, 0].map((zone) => ({ zone, count: count([zone]) }))
    : [
        { zone: 3, count: count([3]) },
        { zone: 1, count: count([1, 2]) },
        { zone: 0, count: count([0]) },
      ];
}

/** The most serious first: by the word shown (the level; with «Farge» the zone's own colour), then by
 * points (lowest first) or by the share of high risk, so a list never reads out of order under one
 * word. Rows without a zone come last; equal rows keep their order. */
export function verstFyrst<T extends Pick<Stats, 'mean' | 'critical' | 'zone'>>(
  rows: readonly T[],
  poengVis: boolean,
  ordsett: Ordsett = 'handling',
): T[] {
  const rank = (r: T) =>
    r.zone === null
      ? -1
      : ordsett === 'farge'
        ? r.zone
        : LEVELS.length - LEVELS.indexOf(levelOfZone(r.zone));
  const key = (r: T) => (poengVis ? (r.mean ?? -1) : (r.critical ?? -1));
  return [...rows].sort((a, b) => rank(b) - rank(a) || key(b) - key(a));
}

/** A change between two rounds as it is read: the verdict from the server (betre, verre, likt), the
 * direction of the number and the text. */
export type Change = { delta: number; kind: string } | null;
export interface Endring {
  kind: string;
  /** Up or down for the number shown, never for good or bad: the word says that. */
  arrow: '↑' | '↓' | '';
  text: string;
}
const LIKT: Endring = { kind: 'likt', arrow: '', text: 'likt' };
const sign = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '±');

/** Points before and after: «+8 poeng, betre». Higher is better; the verdict is the server's (a lower
 * mean is better), so «likt» within its rounding stays «likt». */
export function poengEndring(
  before: number | null | undefined,
  after: number | null | undefined,
  change: Change,
): Endring | null {
  if (!change || before == null || after == null) return null;
  if (change.kind === 'likt') return LIKT;
  const d = poeng(after) - poeng(before);
  return {
    kind: change.kind,
    arrow: d > 0 ? '↑' : d < 0 ? '↓' : '',
    text: `${sign(d)}${Math.abs(d)} poeng, ${change.kind}`,
  };
}

/** The share of answers with high risk before and after, in percentage points: down is better. */
export function risikoEndring(change: Change): Endring | null {
  if (!change) return null;
  if (change.kind === 'likt') return LIKT;
  const d = change.delta;
  return {
    kind: change.kind,
    arrow: d > 0 ? '↑' : d < 0 ? '↓' : '',
    text: `${sign(d)}${Math.abs(d)} prosentpoeng, ${change.kind}`,
  };
}

/** «↑ +8 poeng, betre» as one line of text. */
export const endringTekst = (e: Endring | null) =>
  e ? `${e.arrow ? `${e.arrow} ` : ''}${e.text}` : '';
