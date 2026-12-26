// «Innsikt» on the client page (2.23, Kundeinnsikt): the shape the API gives, the words of the concept for
// sources, and the query and mutations of «Høgdepunkt». The word of a level is the portal's set (Eitt
// språk, 2.28): `useSprak().ord(level)`, never a fixed word here.
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import type { Counts, Rating } from './samtale-models.js';
import { type Level, LEVELS } from './sprak.js';

export type { Level };
export type Origin = 'runde' | 'samtale' | 'dok';

/** The levels, most urgent first. */
export const NIVA_REKKJE: readonly Level[] = LEVELS;
/** Where a highlight comes from (`KJELDE` of the concept). */
export const KJELDE: Record<Origin, string> = {
  runde: 'Kartlegging blant tilsette',
  samtale: 'Samtale med leiinga',
  dok: 'Teknisk kartlegging',
};

export type Theme =
  | { id: string; label: string; hidden: true; source: string }
  | {
      id: string;
      label: string;
      hidden: false;
      mean: number;
      zone: number;
      /** The share of answers with high risk (orange or red); absent from an API before 2.28. */
      critical?: number | null;
      level: Level;
      source: string;
    };
export interface InsightFinding {
  id: string;
  key: string;
  text: string;
  tal: string;
  share: number | null;
  level: Level;
  /** An opportunity is no risk: it gets the mark «Moglegheit» (2.28). */
  severity?: 'risk' | 'opportunity';
  source: string;
}
export interface InsightRound {
  id: string;
  name: string;
  closed: string | null;
  template: string;
  respondents: number | null;
  zone: { mean: number | null; zone: number | null; critical?: number | null };
  change: {
    before: number;
    now: number;
    round: string;
    before_zone?: number | null;
    before_critical?: number | null;
  } | null;
  themes: Theme[];
  findings: InsightFinding[];
  hidden_groups: { id: string; label: string }[];
}
export interface InsightQuestion {
  id: string;
  text: string;
  rating: Exclude<Rating, 'ikkje_aktuelt'>;
  level: Level;
  source: string;
}
export interface InsightTalk {
  id: string;
  held_on: string | null;
  round: string;
  guide: string;
  question_count: number;
  roles: string[];
  counts: Counts;
  questions: InsightQuestion[];
}
export type Kind = 'theme' | 'finding' | 'interview';
export interface Highlight {
  id: string;
  kind: Kind | 'document' | 'manual' | 'tech';
  source: string;
  ref: Record<string, string | number>;
  level: Level;
  origin: Origin;
  /** Null when the source no longer gives it (a round opened again, a conversation moved). */
  title: string | null;
  created_by: string;
  created_at: string;
  /** A comment is written for it in «Rapport» (2.24): taking it away asks first. */
  has_comment?: boolean;
  edits?: { item: string; version: string; included: boolean; fields: string } | null;
}
export interface Insight {
  documents?: number;
  client: { id: string; name: string };
  k: number;
  round: InsightRound | null;
  round_pending: { name: string; open: boolean } | null;
  interview: InsightTalk | null;
  interview_pending: { name: string } | null;
  highlights: Highlight[];
}

export const innsiktKey = (client: string) => ['innsikt', client] as const;
export const useInsight = (client: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: innsiktKey(client),
    queryFn: () => api<Insight>(`/api/admin/clients/${client}/insight`),
  });

/** One row the admin may mark: what the server needs, and what the button and the panel say. */
export interface Markable {
  kind: Kind;
  ref: Record<string, string>;
  source: string;
  title: string;
}
export const markHighlight = (client: string, m: Markable) =>
  mutate<{ id: string; created: boolean }>(`/api/admin/clients/${client}/highlights`, 'POST', {
    kind: m.kind,
    ref: m.ref,
  });
export const unmarkHighlight = (client: string, id: string, confirm?: string) =>
  mutate<{ id: string }>(
    `/api/admin/clients/${client}/highlights/${id}${confirm ? '?confirm=' + encodeURIComponent(confirm) : ''}`,
    'DELETE',
  );

/** «Færre enn tre svar»: the number of k in words up to ten, as the concept writes it. */
const WORDS = ['null', 'eitt', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti'];
export const kWord = (k: number) => WORDS[k] ?? String(k);

const MONTHS = [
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
];
/** «18. november 2026» from «2026-11-18»; with `year: false` «18. november». */
export function dayText(iso: string | null, year = true): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${MONTHS[(m ?? 1) - 1]}${year ? ` ${y}` : ''}`;
}
/** «14. nov.» from «2026-11-14», as the chip of a round in the concept. */
export function shortDay(iso: string | null): string {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  const month = MONTHS[(m ?? 1) - 1] ?? '';
  return `${d}. ${month.length > 4 ? `${month.slice(0, 3)}.` : month}`;
}
