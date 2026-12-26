// «I dag» (2.17; the portal concept of 23.12): how much is past its day, what waits by how soon, the open
// rounds with how far they have come, and the place to continue in the workshop.
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { lastPlace, placeName, sidan } from './hald-fram.js';
import {
  byTime,
  comingTodos,
  inbox,
  type Pending,
  planTodos,
  type Reminder,
  todos,
} from './idag-saker.js';
import { Landskap } from './landskap.js';
import { useTitle } from './nav.js';
import { OpneRundar } from './opne-rundar.js';
import { useComing } from './opplegg-models.js';
import { DAYS, longDate } from './overview.js';
import { progressQuery } from './progress-page.js';
import { useRounds } from './queries.js';
import { TingRad } from './ting-rad.js';
import type { SeminarList } from './seminar-models.js';
import type { SurveySummary } from './survey-models.js';
import { usePlans } from './tiltak-models.js';
import './idag.css';

/** Only a version that still exists: one in the trash (or removed for good) is not offered. */
function HaldFram({ surveys }: { surveys: SurveySummary[] }) {
  const s = lastPlace();
  if (!s || !surveys.some((t) => t.versions.some((v) => v.id === s.id))) return null;
  return (
    <section className="idag-gruppe" aria-labelledby="idag-hald">
      <h2 id="idag-hald">Hald fram</h2>
      <div className="kort ting-kort">
        <TingRad
          t={{
            key: 'hald',
            to: `/admin/surveys/${s.id}`,
            nar: 2,
            icon: 'skjema',
            title: s.title || 'Skjemaet du arbeidde med',
            text: `Du var på ${placeName(s.node)} ${sidan(s.at)}.`,
          }}
        />
      </div>
    </section>
  );
}

const today = (d = new Date()) => {
  const day = DAYS[d.getDay()]!;
  return `${day[0]!.toUpperCase()}${day.slice(1)} ${longDate(d)}`;
};

export function IdagPage() {
  useTitle('I dag');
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
  const open = (rounds.data ?? []).filter((r) => r.status === 'open');
  const progress = useQueries({ queries: open.map((r) => progressQuery(r.id)) });
  const byClient = new Map(
    progress
      .flatMap((p) => (p.isError ? [] : (p.data?.clients ?? [])))
      .map((p) => [p.round_client_id, p]),
  );
  const name = useQueryClient().getQueryData<{ name: string | null }>(['session'])?.name;
  const sources = [rounds, surveys, seminars, reminder, pending, plans, coming, ...progress];
  const failed = sources.filter((source) => source.isError);
  const loaded = sources.every((source) => source.isSuccess);
  const list = <T,>(data: T[] | undefined) => (Array.isArray(data) ? data : []);
  const groups = byTime([
    ...todos({
      rounds: rounds.data ?? [],
      progress: byClient,
      surveys: list(surveys.data),
      contacts: seminars.data?.contacts_to_review ?? 0,
      reminder: typeof reminder.data?.delete_by === 'string' ? reminder.data : null,
    }),
    ...comingTodos(list(coming.data)),
    ...(Array.isArray(plans.data?.clients) ? planTodos(plans.data) : []),
    ...list(pending.data).map(inbox),
  ]);
  const count = (nar: number) => groups.find((g) => g.nar === nar)?.rows.length ?? 0;
  const total = count(0) + count(1) + count(2);
  // What is known is not all until every source has answered: no «alt er gjort» before that.
  const title = count(0)
    ? `${count(0)} ting er over tida`
    : !loaded
      ? 'I dag'
      : total
        ? 'Ingenting er over tida'
        : 'Ingenting ventar på deg';
  const text = failed.length
    ? 'Vi fekk ikkje henta heile lista.'
    : !loaded
      ? 'Hentar det som ventar …'
      : total
        ? `${count(1)} dei neste sju dagane, ${count(2)} når det passar`
        : 'Fristar, utkast og rapportar dukkar opp her.';
  return (
    <>
      <Landskap>
        <p>
          {today()}
          {name && <span className="landskap-namn">, {name.split(/\s+/)[0]}</span>}
        </p>
        <h1>
          {title !== 'I dag' && <span className="sr-only">I dag: </span>}
          {title}
        </h1>
        <p>{text}</p>
      </Landskap>
      {failed.length > 0 && (
        <div role="alert" className="idag-feil">
          Lista kan vere ufullstendig. {failed[0]?.error?.message}{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => failed.forEach((source) => void source.refetch())}
          >
            Prøv igjen
          </button>
        </div>
      )}
      <div className="idag">
        <div className="idag-ventar">
          {groups.map((g) => (
            <section key={g.name} className="idag-gruppe" aria-labelledby={`nar-${g.nar}`}>
              <h2 id={`nar-${g.nar}`} className={g.nar === 0 ? 'sein' : undefined}>
                {g.name} <span className="idag-tal">{g.rows.length}</span>
              </h2>
              <ul className="kort ting-kort">
                {g.rows.map((t) => (
                  <li key={t.key}>
                    <TingRad t={t} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {loaded && total === 0 && (
            <p className="kort tom">
              Ingenting ventar. Det neste som er planlagt, står under «Tiltak».
            </p>
          )}
        </div>
        <aside className="idag-side" aria-label="Opne rundar og skjema">
          {rounds.data && <OpneRundar rounds={open} progress={byClient} />}
          <HaldFram surveys={list(surveys.data)} />
        </aside>
      </div>
    </>
  );
}
