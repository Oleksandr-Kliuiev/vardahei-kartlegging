// The journal (2.17): who did what and when, with names instead of ids. «Personvern › Logg» shows
// everything with a filter by area; the page of a round shows the entries of that round.
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { auditTarget, auditWhat, auditWhen, auditWho } from './audit-labels.js';
import type { Audit } from './models.js';
import { ErrorMessage, useClients, useRounds } from './queries.js';
import { Seg } from './widgets.js';

type Area = 'alle' | 'rundar' | 'skjema' | 'seminar' | 'personvern';
const AREAS: readonly (readonly [Area, string])[] = [
  ['alle', 'Alle'],
  ['rundar', 'Rundar og kundar'],
  ['skjema', 'Skjema og funn'],
  ['seminar', 'Seminar'],
  ['personvern', 'Personvern'],
];
/** The area of an entry by what happened: reading and deleting data is «Personvern». */
interface AuditPage {
  items: Audit[];
  next: string | null;
}

// Filter before taking the page, so a rare event is found even if hundreds
// of events in a different area are newer. Round history keeps its short list.
async function readPage(
  round: string | undefined,
  area: Area,
  filter: boolean,
  before: string | null,
): Promise<AuditPage> {
  const params = new URLSearchParams({ limit: '40' });
  if (round) params.set('round', round);
  if (filter) params.set('area', area);
  if (before) params.set('before', before);
  const url = '/api/admin/audit?' + params.toString();
  return filter ? api<AuditPage>(url) : { items: await api<Audit[]>(url), next: null };
}

export function Logg({
  title = 'Siste hendingar',
  round,
  filter = false,
  bare = false,
}: {
  title?: string;
  /** Only the entries of this round and its clients. */
  round?: string;
  /** Search one area of the journal and load more in batches. */
  filter?: boolean;
  /** The block it stands in says what it is: no heading and no card of its own. */
  bare?: boolean;
}) {
  const [area, setArea] = useState<Area>('alle');
  const audit = useInfiniteQuery({
    queryKey: ['rounds', 'audit', round ?? 'alle', filter, area],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => readPage(round, area, filter, pageParam),
    getNextPageParam: (page) => page.next,
  });
  const rounds = useRounds(),
    clients = useClients();
  const rows = audit.data?.pages.flatMap((page) => page.items) ?? [];
  const names = { rounds: rounds.data ?? [], clients: clients.data ?? [] };
  return (
    <section
      className={bare ? 'logg-del' : filter ? 'del logg-del heil' : 'del logg-del'}
      aria-label={title}
    >
      {!bare && (
        <div className="logg-topp">
          <h2>{title}</h2>
          {filter && <Seg label="Område" value={area} options={AREAS} onChange={setArea} />}
        </div>
      )}
      <ErrorMessage error={audit.error} />
      {/* The list scrolls inside its card, so the keyboard needs a way in and a name for it. */}
      <ol className="logg" tabIndex={0} aria-label="Loggen">
        {rows.map((row, i) => (
          <li key={`${row.at}-${i}`}>
            <time dateTime={row.at}>{auditWhen(row.at)}</time>{' '}
            <strong>{auditWho(row.who, row.who_name)}</strong> {auditWhat(row.what)}{' '}
            <small>{auditTarget(row.target, names)}</small>
          </li>
        ))}
      </ol>
      {audit.isLoading && <p role="status">Hentar hendingar …</p>}
      {audit.data && rows.length === 0 && !audit.error && (
        <p className="under" role="status">
          {area === 'alle' ? 'Ingenting har skjedd enno.' : 'Ingenting i dette området.'}
        </p>
      )}
      {filter && rows.length > 0 && (
        <p className="under" role="status">
          {rows.length} {rows.length === 1 ? 'hending' : 'hendingar'} ·{' '}
          {audit.hasNextPage ? 'Det finst fleire' : 'Alle viste'}
        </p>
      )}
      {filter && audit.hasNextPage && (
        <button
          type="button"
          className="btn sm"
          disabled={audit.isFetching}
          onClick={() => void audit.fetchNextPage()}
        >
          Vis fleire hendingar
        </button>
      )}
    </section>
  );
}
