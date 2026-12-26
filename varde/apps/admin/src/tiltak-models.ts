// «Teknisk» (2.30) and «Tiltaksplan» (2.31) as the API gives them, the words of priorities, parties and
// statuses, and the queries. The control points come with the review, so the list has one home: the server.
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { innsiktKey } from './innsikt-models.js';
import type { Area } from './rapport-models.js';

export type Priority = 'hog' | 'middels' | 'lag';
export const PRIORITY: Record<Priority, [cls: string, word: string]> = {
  hog: ['chip danger', 'Høg'],
  middels: ['chip warn', 'Middels'],
  lag: ['chip', 'Låg'],
};
/** The same priority as a mark in a list: its shape says it too. */
export const PRIORITY_MARK = { hog: 'raud', middels: 'gul', lag: 'ingen' } as const;
export const PRIORITIES = Object.keys(PRIORITY) as Priority[];
export type Counts = Record<Priority, number>;

export type CheckState = 'ok' | 'avvik' | 'ikkje_aktuelt';
export interface Point {
  id: string;
  group: string;
  text: string;
  state: CheckState | null;
}
/** An answered point that is gone and a new one much like it: the person says whether the answer holds. */
export interface Reworded {
  id: string;
  text: string;
  was: string;
  state: CheckState;
}
export interface CheckCount {
  ok: number;
  avvik: number;
  ukjent: number;
  total: number;
}
export interface ReviewHead {
  id: string;
  name: string;
  held_on: string | null;
  status: 'draft' | 'done';
  document: { id: string; name: string } | null;
  done: { at: string; by: string } | null;
  findings: Counts;
  checks: CheckCount;
  version: string;
}
export interface FindingRow {
  id: string;
  kind: 'funn' | 'steg';
  priority: Priority;
  area: Area;
  title: string;
  place: string;
  detail: string;
  advice: string;
  version: string;
  highlight: string | null;
  in_plan: boolean;
}
export interface Review extends ReviewHead {
  scope: string;
  summary: string;
  in_order: string;
  unchecked: string;
  points: Point[];
  /** The same points as text, for «Endre lista». */
  list: string;
  rows: FindingRow[];
}

export type Party = 'vardahei' | 'kunde' | 'leverandor';
export const PARTY: Record<Party, string> = {
  vardahei: 'Vardahei IT',
  kunde: 'Kunden',
  leverandor: 'Leverandør',
};
export const PARTIES = Object.keys(PARTY) as Party[];
export type PlanStatus = 'open' | 'doing' | 'done' | 'accepted' | 'dropped';
export const PLAN_STATUS: Record<PlanStatus, string> = {
  open: 'Ikkje starta',
  doing: 'I arbeid',
  done: 'Gjennomført',
  accepted: 'Akseptert risiko',
  dropped: 'Teke ut av planen',
};
export const STATUSES = Object.keys(PLAN_STATUS) as PlanStatus[];
export const waits = (s: PlanStatus) => s === 'open' || s === 'doing';

export interface Progress {
  total: number;
  done: number;
  doing: number;
  open: number;
  accepted: number;
  dropped: number;
  overdue: number;
  all: Counts;
  left: Counts;
}
export interface PlanAction {
  id: string;
  title: string;
  detail: string;
  reason: string;
  priority: Priority;
  area: Area;
  party: Party;
  person: string;
  due_on: string | null;
  status: PlanStatus;
  outcome: string;
  done_on: string | null;
  note: string;
  overdue: boolean;
  origin: 'tech' | 'report' | 'own';
  updated_by: string | null;
  version: string;
}
export interface Candidate {
  from: 'tech' | 'report';
  id: string;
  source: string;
  title: string;
  detail: string;
  reason: string;
  priority: Priority;
  area: Area;
  due_on: string;
}
/** What the reviews say together: each point as it was seen last, and what changed for those seen twice. */
export interface Checked {
  now: CheckCount;
  change: { count: number; before: number; now: number };
  latest: string | null;
}
export interface Plan {
  client: { id: string; name: string };
  plan: {
    agreed_on: string | null;
    agreed_with: string;
    next_review_on: string | null;
    version: string | null;
  };
  progress: Progress;
  checks: Checked | null;
  actions: PlanAction[];
  candidates: Candidate[];
}
interface Points {
  points: string[];
  /** So many more than the sheet names. */
  more: number;
}
export interface Changes {
  title: string;
  rows: {
    key: string;
    what: string;
    before: string;
    before_when: string;
    now: string;
    now_when: string;
    turn: 'betre' | 'svakare' | 'likt';
    word: string;
  }[];
  fixed: Points;
  lost: Points;
  note: string | null;
}
export interface PlanSheet {
  title: string;
  meta: string;
  intro: string;
  agreed: string | null;
  next: string | null;
  progress: Progress;
  checks: Checked | null;
  /** «Dette har endra seg»: what was measured twice, before and now. */
  changes: Changes | null;
  groups: {
    key: string;
    title: string;
    rows: {
      id: string;
      title: string;
      detail: string;
      reason: string;
      area: string;
      priority: Priority;
      priority_word: string;
      who: string;
      status: string;
      due: string | null;
      overdue: boolean;
      done: string | null;
      outcome: string;
    }[];
  }[];
  /** Whom to ask (2.42). */
  contact?: { name: string; phone: string; email: string };
  footer: [string, string];
}
export interface PlanOverview {
  today: string;
  clients: {
    id: string;
    name: string;
    agreed_on: string | null;
    next_review_on: string | null;
    progress: Progress;
    pending: Pick<
      PlanAction,
      'id' | 'title' | 'priority' | 'party' | 'person' | 'due_on' | 'status'
    >[];
  }[];
}

export const techUrl = (client: string) => `/api/admin/clients/${client}/tech`;
export const planUrl = (client: string) => `/api/admin/clients/${client}/plan`;
export const useReviews = (client: string) =>
  useQuery({
    queryKey: [...innsiktKey(client), 'tech'],
    queryFn: () => api<ReviewHead[]>(techUrl(client)),
  });
export const useReview = (client: string, id: string | null) =>
  useQuery({
    enabled: id !== null,
    queryKey: [...innsiktKey(client), 'tech', id],
    queryFn: () => api<Review>(`${techUrl(client)}/${id}`),
  });
export const usePlan = (client: string) =>
  useQuery({
    queryKey: [...innsiktKey(client), 'plan'],
    queryFn: () => api<Plan>(planUrl(client)),
  });
export const usePlanSheet = (client: string) =>
  useQuery({
    queryKey: [...innsiktKey(client), 'plan', 'sheet'],
    queryFn: () => api<PlanSheet>(`${planUrl(client)}/sheet`),
  });
export const usePlans = () =>
  useQuery({
    queryKey: ['innsikt', 'plans'],
    queryFn: () => api<PlanOverview>('/api/admin/plans'),
  });

export { dag as planDay } from './norsk.js';
/** Whole days from one day to another: negative when `to` is over. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** «Kunden · Kari Nordmann» */
export const who = (a: Pick<PlanAction, 'party' | 'person'>) =>
  [PARTY[a.party], a.person].filter(Boolean).join(' · ');
