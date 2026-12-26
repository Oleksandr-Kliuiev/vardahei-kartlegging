// The journal (2.17): who did what and when, with names instead of ids, by day with the newest first. «Personvern ›
// Logg» shows everything with a filter by area; the page of a round shows the entries of that round.
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { auditDay, auditTarget, auditWhat, auditWho } from './audit-labels.js';
import type { Audit } from './models.js';
import { klokke } from './norsk.js';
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

/** The entries of each day, in the order they came. */
function byDay(rows: readonly Audit[]) {
  const days: [string, Audit[]][] = [];
  for (const row of rows) {
    const day = auditDay(row.at);
    const last = days.at(-1);
    if (last?.[0] === day) last[1].push(row);
    else days.push([day, [row]]);
  }
  return days;
}

export function Logg({
  round,
}: {
  /** Only the entries of this round and its clients. */ round?: string;
}) {
  const filter = !round;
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
  // On the page of a round every entry is about that round: only the client is news.
  const here = names.rounds.find((r) => r.id === round)?.name;
  const short = (target: string) =>
    here ? target.replace(` · ${here}`, '').replace(`Runde ${here}`, '') : target;
  return (
    <section className="logg" aria-label={round ? undefined : 'Logg'}>
      {filter && <Seg label="Område" value={area} options={AREAS} onChange={setArea} />}
      <ErrorMessage error={audit.error} />
      {byDay(rows).map(([day, list]) => (
        <section key={day} className="logg-dag" aria-label={day}>
          <h3>{day}</h3>
          <ol className={round ? undefined : 'kort'}>
            {list.map((row, i) => {
              const what = auditWhat(row.what);
              const target =
                // Planned for many clients at once: one line, about none of them by name.
                row.what === 'activity.add' && !row.target
                  ? 'fleire kundar'
                  : short(row.target_name ?? auditTarget(row.target, names));
              // «Samtale fullført · Samtale»: the kind alone is already in the sentence.
              const known = what.toLowerCase().includes(target.toLowerCase());
              return (
                <li key={`${row.at}-${i}`}>
                  <time dateTime={row.at}>{klokke(new Date(row.at))}</time>
                  <span className="logg-kva">
                    {what}
                    {!known && (
                      <small>
                        <span className="logg-skilje"> · </span>
                        {target}
                      </small>
                    )}
                  </span>
                  <small className="logg-kven">{auditWho(row.who, row.who_name)}</small>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {audit.isLoading && <p role="status">Hentar hendingar …</p>}
      {audit.data && rows.length === 0 && !audit.error && (
        <p className="under" role="status">
          {area === 'alle' ? 'Ingenting har skjedd enno.' : 'Ingenting i dette området.'}
        </p>
      )}
      {filter && rows.length > 0 && (
        <div className="logg-fot">
          {audit.hasNextPage && (
            <button
              type="button"
              className="btn"
              disabled={audit.isFetching}
              onClick={() => void audit.fetchNextPage()}
            >
              Vis fleire hendingar
            </button>
          )}
          <p className="under" role="status">
            {rows.length} {rows.length === 1 ? 'hending' : 'hendingar'}
            {!audit.hasNextPage && ' · Alle viste'}
          </p>
        </div>
      )}
    </section>
  );
}
