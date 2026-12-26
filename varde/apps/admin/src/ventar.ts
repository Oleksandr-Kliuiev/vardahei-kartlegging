// Everything that waits for somebody, from its sources (2.35): the list of «I dag», the number beside it in the
// menu, and what each client needs in «Kundar» are the same lines read once.
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import {
  clientTodos,
  comingTodos,
  inbox,
  type Pending,
  planTodos,
  type Reminder,
  type Ting,
  todos,
  withQueues,
} from './idag-saker.js';
import { useComing } from './opplegg-models.js';
import { progressQuery } from './progress-page.js';
import { useClients, useRounds } from './queries.js';
import type { SeminarList } from './seminar-models.js';
import type { SurveySummary } from './survey-models.js';
import { usePlans } from './tiltak-models.js';

const list = <T>(data: T[] | undefined) => (Array.isArray(data) ? data : []);

/** `quiet`: a number in the corner of the eye does not ask every minute how the answers come. */
export function useWork(quiet = false) {
  const pending = useQuery({
    queryKey: ['innsikt', 'pending-documents'],
    queryFn: () => api<Pending[]>('/api/admin/clients/work/pending'),
    refetchOnMount: 'always',
  });
  const rounds = useRounds();
  const surveys = useQuery({
    queryKey: ['surveys'],
    queryFn: () => api<SurveySummary[]>('/api/admin/surveys'),
    // Drafts come and go (also in the trash): never start from a copy of the list.
    refetchOnMount: 'always',
  });
  const clients = useClients();
  const seminars = useQuery({
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const reminder = useQuery({
    queryKey: ['archive-reminder'],
    queryFn: () => api<Reminder | null>('/api/admin/cutover/reminder'),
  });
  const plans = usePlans();
  const coming = useComing();
  const open = list(rounds.data).filter((r) => r.status === 'open');
  const answers = useQueries({
    queries: open.map((r) => ({
      ...progressQuery(r.id),
      ...(quiet ? { refetchInterval: false as const } : {}),
    })),
  });
  const progress = new Map(
    answers
      .flatMap((p) => (p.isError ? [] : (p.data?.clients ?? [])))
      .map((p) => [p.round_client_id, p]),
  );
  const sources = [
    rounds,
    clients,
    surveys,
    seminars,
    reminder,
    pending,
    plans,
    coming,
    ...answers,
  ];
  const failed = sources.filter((s) => s.isError);
  // What was not sent to a client who has left is not for anybody to send. An open round goes on for all of them.
  const left = new Set(list(clients.data).flatMap((c) => (c.archived_at ? [c.id] : [])));
  const input = {
    rounds: list(rounds.data).map((r) =>
      left.size && ['closed', 'archived'].includes(r.status)
        ? { ...r, round_clients: r.round_clients.filter((c) => !left.has(c.client_id)) }
        : r,
    ),
    progress,
    coming: list(coming.data),
    plans: Array.isArray(plans.data?.clients) ? plans.data : null,
    pending: list(pending.data),
  };
  const all = (): Ting[] =>
    withQueues([
      ...todos({
        rounds: input.rounds,
        progress,
        surveys: list(surveys.data),
        contacts: seminars.data?.contacts_to_review ?? 0,
        reminder: typeof reminder.data?.delete_by === 'string' ? reminder.data : null,
      }),
      ...comingTodos(input.coming),
      ...(input.plans ? planTodos(input.plans) : []),
      ...input.pending.map(inbox),
    ]);
  return {
    all,
    /** What waits for one client. */
    of: (client: string) => clientTodos(client, input),
    open,
    openKnown: rounds.isSuccess,
    progress,
    surveys: list(surveys.data),
    seminars: list(seminars.data?.seminars),
    coming: input.coming,
    plans: input.plans,
    loaded: sources.every((s) => s.isSuccess),
    /** Every source has answered, one way or the other. */
    settled: sources.every((s) => !s.isPending),
    failed,
    retry: () => failed.forEach((s) => void s.refetch()),
  };
}
export type Work = ReturnType<typeof useWork>;
