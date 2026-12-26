// «Opplegg» (2.32) as the API gives it: what is done for a client, once or again and again. The words of the
// intervals, and the one address that starts what is due.
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { IconName } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { planDay } from './tiltak-models.js';

export type Kind = 'runde' | 'samtale' | 'teknisk' | 'rapport' | 'plan' | 'anna';
export const KIND: Record<Kind, { word: string; icon: IconName; title: string }> = {
  runde: { word: 'Undersøking', icon: 'flagg', title: 'Undersøking blant tilsette' },
  samtale: { word: 'Samtale', icon: 'prat', title: 'Samtale med leiinga' },
  teknisk: { word: 'Teknisk gjennomgang', icon: 'teknisk', title: 'Teknisk gjennomgang' },
  rapport: { word: 'Kunderapport', icon: 'dok', title: 'Samla kunderapport' },
  plan: { word: 'Tiltaksplan', icon: 'tiltak', title: 'Avtale tiltaksplanen' },
  anna: { word: 'Noko anna', icon: 'kalender', title: '' },
};
export const KINDS = Object.keys(KIND) as Kind[];

export type ActivityState = 'paused' | 'going' | 'late' | 'soon' | 'planned' | 'done' | 'open';
export const STATE: Record<ActivityState, [cls: string, word: string]> = {
  late: ['chip danger', 'Over tida'],
  soon: ['chip warn', 'Snart'],
  going: ['chip accent', 'I gang'],
  planned: ['chip', 'Planlagd'],
  open: ['chip', 'Utan dag'],
  done: ['chip ok', 'Gjort'],
  paused: ['chip', 'Pause'],
};
export interface Activity {
  id: string;
  kind: Kind;
  title: string;
  template: { id: string; key: string; name: string | null } | null;
  every_months: number | null;
  next_on: string | null;
  last_on: string | null;
  paused: boolean;
  last: string | null;
  by_hand: boolean;
  next: string | null;
  state: ActivityState;
}
export type ClientActivity = Activity & {
  note: string;
  version: string;
  /** The day it was planned: what happened before it does not count for it. */
  planned_on?: string;
};
export interface Opplegg {
  activities: ClientActivity[];
  /** Done without being planned. */
  other: { kind: Kind; last: string | null; going: boolean }[];
}
export type Coming = Activity & { client: { id: string; name: string } };

export const useOpplegg = (client: string) =>
  useQuery({
    queryKey: [...innsiktKey(client), 'activities'],
    queryFn: () => api<Opplegg>(`/api/admin/clients/${client}/activities`),
  });
export const useComing = () =>
  useQuery({
    queryKey: ['innsikt', 'coming'],
    queryFn: () => api<Coming[]>('/api/admin/activities'),
  });

/** «Kvar 6. månad», «Kvart år», «Éin gong» */
export function every(months: number | null) {
  if (months === null) return 'Éin gong';
  if (months === 1) return 'Kvar månad';
  if (months === 12) return 'Kvart år';
  if (months % 12 === 0) return `Kvart ${months / 12}. år`;
  return `Kvar ${months}. månad`;
}
export const factsOf = (a: Activity) =>
  [
    every(a.every_months),
    a.last && `Sist ${planDay(a.last)}${a.by_hand ? ' (merkt for hand)' : ''}`,
    a.next &&
      `${a.last === null && a.next_on === null ? 'Første gong innan' : 'Neste'} ${planDay(a.next)}`,
  ]
    .filter(Boolean)
    .join(' · ');

export const MONTHS = [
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
/** The wizard of a round, filled in: the clients, the survey and a name with the month. */
export function startRound(a: Activity, clients: readonly string[], now = new Date()) {
  const q = new URLSearchParams({
    ny: '1',
    kundar: clients.join(','),
    namn: `${a.title}, ${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
  });
  if (a.template) q.set('skjema', a.template.key);
  return `/admin/rounds?${q.toString()}`;
}
const TAB: Partial<Record<Kind, string>> = {
  samtale: 'samtalar',
  teknisk: 'teknisk',
  rapport: 'rapport',
  plan: 'tiltaksplan',
};
/** Where the work itself is done; null for what is done outside Varde. */
export function placeOf(a: Activity, client: string): { to: string; word: string } | null {
  if (a.kind === 'runde')
    return a.state === 'going'
      ? { to: '/admin/rounds', word: 'Opne rundane' }
      : { to: startRound(a, [client]), word: 'Start runde' };
  const tab = TAB[a.kind];
  return tab ? { to: `/admin/clients/${client}/${tab}`, word: 'Opne' } : null;
}
