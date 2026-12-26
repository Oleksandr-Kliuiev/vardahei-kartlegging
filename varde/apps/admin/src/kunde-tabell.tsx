// The clients as a table (2.35, the portal concept of 23.12): how each stands, what it needs from us first, how far
// the plan is, and what comes next. Who needs somebody stands first; the rest in Norwegian order.
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Ting } from './idag-saker.js';
import { Merkelappar } from './merkelappar.js';
import type { Client } from './models.js';
import { follow } from './nav.js';
import { KIND } from './opplegg-models.js';
import { todayValue } from './overview.js';
import { SoneMerke } from './sprak-val.js';
import { kortDag } from './norsk.js';
import type { Progress } from './tiltak-models.js';
import type { Work } from './ventar.js';
import './kunde-tabell.css';

/** How a client stands, from the same reading as its own page. */
export interface Standing {
  id: string;
  zone: { zone: number | null } | null;
  /** Serious findings without a measure. */
  urgent: number;
}
export const useStanding = () =>
  useQuery({
    queryKey: ['innsikt', 'standing'],
    queryFn: () => api<Standing[]>('/api/admin/clients/work/standing'),
  });

export interface KundeLinje {
  client: Client;
  work: Ting[];
  /** Undefined while it is read. */
  standing: Standing | undefined;
  progress: Progress | null;
  next: { day: string; what: string } | null;
}
export type Vis = 'alle' | 'treng' | 'sein' | 'raud';
export const VIS: Record<Vis, [word: string, has: (l: KundeLinje) => boolean]> = {
  alle: ['Alle', () => true],
  treng: ['Treng deg', (l) => l.work.length > 0],
  sein: ['Over tida', (l) => l.work.some((t) => t.nar === 0)],
  raud: ['Alvorleg funn utan tiltak', (l) => (l.standing?.urgent ?? 0) > 0],
};

/** What is agreed next, from today on: something planned, a status meeting or a seminar. What is late stands
 * under «Treng no». */
export function nextOf(client: string, work: Pick<Work, 'coming' | 'plans' | 'seminars'>) {
  const today = todayValue();
  const plan = work.plans?.clients.find((c) => c.id === client);
  return (
    [
      ...work.coming
        .filter((a) => a.client.id === client)
        .map((a) => ({ day: a.next ?? '', what: a.kind === 'anna' ? a.title : KIND[a.kind].word })),
      { day: plan?.next_review_on ?? '', what: 'Statusmøte' },
      ...work.seminars
        .filter((s) => s.status === 'planned' && s.clients.some((c) => c.id === client))
        .map((s) => ({ day: s.starts_at.slice(0, 10), what: 'Seminar' })),
    ]
      .filter((x) => x.day >= today)
      .sort((a, b) => a.day.localeCompare(b.day))[0] ?? null
  );
}
export function kundeLinjer(
  clients: readonly Client[],
  work: Pick<Work, 'of' | 'coming' | 'plans' | 'seminars'>,
  standing: readonly Standing[] | undefined,
): KundeLinje[] {
  const rank = (l: KundeLinje) => l.work[0]?.nar ?? 9;
  return clients
    .map((client) => ({
      client,
      work: work.of(client.id),
      standing: standing?.find((s) => s.id === client.id),
      progress: work.plans?.clients.find((c) => c.id === client.id)?.progress ?? null,
      next: nextOf(client.id, work),
    }))
    .sort((a, b) => rank(a) - rank(b));
}

/** Archived clients: their names and tags. Nothing is read about how they stand, so nothing is said of it. */
export function ArkivListe({ clients }: { clients: readonly Client[] }) {
  return (
    <ul className="kort kunde-arkivliste">
      {clients.map((c) => {
        const to = `/admin/clients/${c.id}`;
        return (
          <li key={c.id} className="kundetabell-rad">
            <span className="kt-namn">
              <a href={to} onClick={(e) => follow(e, to)}>
                {c.name}
              </a>
              <Merkelappar tags={c.tags} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function KundeTabell({ rows, known }: { rows: readonly KundeLinje[]; known: boolean }) {
  return (
    <div className="kort kundetabell" role="table" aria-label="Kundar">
      <div role="row" className="kundetabell-hovud">
        {['Kunde', 'Siste vurdering', 'Treng no', 'Tiltak gjort', 'Neste avtale'].map((t) => (
          <span key={t} role="columnheader">
            {t}
          </span>
        ))}
      </div>
      {rows.map(({ client, work, standing, progress, next }) => {
        const to = `/admin/clients/${client.id}`;
        const [first] = work;
        const zone = standing?.zone?.zone ?? null;
        return (
          <div key={client.id} role="row" className="kundetabell-rad">
            <span role="cell" className="kt-namn">
              <a href={to} onClick={(e) => follow(e, to)}>
                {client.name}
              </a>
              <Merkelappar tags={client.tags} />
            </span>
            <span role="cell" className="kt-sone">
              {zone !== null ? (
                <SoneMerke zone={zone} />
              ) : (
                <small>{known ? 'Ikkje vurdert' : '…'}</small>
              )}
            </span>
            <span role="cell" className="kt-treng">
              {first ? (
                <>
                  <span className={first.nar === 0 ? 'sein' : undefined}>{first.title}</span>
                  {work.length > 1 && <small> + {work.length - 1} til</small>}
                </>
              ) : (
                <small>Ingenting</small>
              )}
            </span>
            <span role="cell" className="kt-fram">
              {progress?.total ? (
                <>
                  <span className="kt-strek" aria-hidden="true">
                    <i style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                  </span>
                  <small>
                    {progress.done} av {progress.total}
                  </small>
                </>
              ) : (
                <small>Ingen plan</small>
              )}
            </span>
            <span role="cell" className="kt-neste">
              {next ? (
                <>
                  {kortDag(next.day)} <small>{next.what}</small>
                </>
              ) : (
                <small>Ikkje avtalt</small>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
