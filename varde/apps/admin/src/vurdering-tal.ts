// «Korleis vi vurderer» (17.12): the shapes of /api/admin/vurdering and the pure words of the page — the
// limits of each zone in points and in the mean of 0–3, the worst mean a person can reach, and the limit
// of a finding rule. The numbers come from the server; this only tells them.
import type { Rule } from './funn-models.js';
import { poeng } from './sprak.js';

export interface Bounds {
  bounds: [number, number, number];
  compare: '>=' | '>';
}
export interface VurderingSurvey {
  key: string;
  name: string;
  version_no: number;
  published_at: string | null;
  scored: { id: string; label: string; options: { id: string; label: string; score: number }[] }[];
  unscored: { id: string; label: string | null }[];
  leader_questions: number;
  zone: { person: Bounds; aggregate: Bounds } | null;
}
export interface Vurdering {
  k: number;
  admin_k: number;
  surveys: VurderingSurvey[];
}

const dec = (n: number) => String(n).replace('.', ',');
export const prosent = (share: number) => `${Math.round(share * 100)} %`;

export interface Grense {
  /** In points 0–100, higher is better. */
  poeng: string;
  /** In the mean of 0–3, higher is more risk. */
  snitt: string;
}

/**
 * The four zones of a set of limits, Grøn first. A group is in zone i when its mean is above limit i
 * (`>`); a person when it is at or above it (`>=`) — the rule of the zone definition (ADR-026).
 */
export function grenser({ bounds, compare }: Bounds): Grense[] {
  const [b0, b1, b2] = bounds;
  const [p0, p1, p2] = bounds.map(poeng) as [number, number, number];
  if (compare === '>')
    return [
      { poeng: `frå ${p0}`, snitt: `til og med ${dec(b0)}` },
      { poeng: `${p1}–${p0}`, snitt: `over ${dec(b0)} til ${dec(b1)}` },
      { poeng: `${p2}–${p1}`, snitt: `over ${dec(b1)} til ${dec(b2)}` },
      { poeng: `under ${p2}`, snitt: `over ${dec(b2)}` },
    ];
  return [
    { poeng: `over ${p0}`, snitt: `under ${dec(b0)}` },
    { poeng: `${p1}–${p0}`, snitt: `frå ${dec(b0)} til ${dec(b1)}` },
    { poeng: p2 === 0 ? `under ${p1}` : `${p2}–${p1}`, snitt: `frå ${dec(b1)} til ${dec(b2)}` },
    { poeng: p2 === 0 ? '0' : `${p2} og lågare`, snitt: `frå ${dec(b2)}` },
  ];
}

/** The worst mean one person can get: the worst answer to every question that counts. */
export function verstePersonSnitt(scored: VurderingSurvey['scored']): number | null {
  if (!scored.length) return null;
  const worst = scored.map((q) => Math.max(...q.options.map((o) => o.score)));
  return worst.reduce((a, b) => a + b, 0) / worst.length;
}
export const snittTekst = (mean: number) => dec(Math.round(mean * 100) / 100);

/** When a rule becomes a finding, in a few words (the logic of `evaluate` and `crossFinding`). */
export function regelGrense(rule: Rule): string {
  if (rule.computed === 'f12_b13')
    return `Minst ${prosent(rule.threshold.medium)} svarar «Ja» på F12, minst ${rule.min_count} svar`;
  if (rule.computed === 'routine' || rule.computed === 'heaviest')
    return `Frå ${rule.minimum_hours ?? 1} time i veka`;
  if (rule.channel === 'leader') return 'Eitt svar frå leiaren er nok';
  return `Frå ${prosent(rule.threshold.medium)}, høg frå ${prosent(rule.threshold.high)}, minst ${rule.min_count} personar`;
}

/** F3 before F12, B7 before B13; a rule over two questions after the simple ones. */
export const byQuestion = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.length - b.length || (a[0]?.id ?? '').localeCompare(b[0]?.id ?? '', 'en', { numeric: true });
