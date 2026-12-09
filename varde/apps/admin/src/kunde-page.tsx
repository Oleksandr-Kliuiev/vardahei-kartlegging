// The page of one client (2.17): its rounds over time with the zone of each, the report of each
// closed round, the findings of its rounds and how each is followed up, its seminars and its
// contacts — so the client is chosen once, by opening it. The numbers come from the same aggregate
// API as «Resultat»; the contacts only on request, through privacy.
import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { ClientForm } from './clients-form.js';
import { ArkiverKunde } from './kunde-arkiv.js';
import { Zone } from './dashboard-aggregate.js';
import { type Dashboard, numberText } from './dashboard-models.js';
import { dashboardQuery } from './dashboard-page.js';
import { Icon } from './icons.js';
import { roundsOf } from './kundar-page.js';
import { KundeFunn } from './kunde-funn.js';
import { KundeInnsikt } from './kunde-innsikt.js';
import { KundeKontaktar } from './kunde-kontaktar.js';
import { KundeRapport } from './kunde-rapport.js';
import { useInsight } from './innsikt-models.js';
import { KundeSamtalar } from './kunde-samtalar.js';
import { SlettKunde } from './kunde-slett.js';
import { Merkelappar } from './merkelappar.js';
import type { Round } from './models.js';
import { follow, useTitle } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage, useClients, useRounds } from './queries.js';
import { Faner } from './widgets.js';
import { longDate } from './overview.js';
import { ROUND_STATUS, roundWhen } from './runde-page.js';
import type { SeminarList } from './seminar-models.js';
import './dashboard.css';

const query = (round: string, client: string) => new URLSearchParams({ round, client }).toString();

function Lenkje({ to, children }: { to: string; children: string }) {
  return (
    <a className="lenkje" href={to} onClick={(e) => follow(e, to)}>
      {children}
      <Icon name="pil" small />
    </a>
  );
}

/** The links from a seminar's findings open the page at «Funn»: `?runde=<id>` on that round,
 * `?funn` on the first one. `tab` is «innsikt» on `/admin/clients/<id>/innsikt` (2.23) and «rapport» on
 * `/admin/clients/<id>/rapport` (2.24). */
export function KundePage({
  id,
  tab,
  search = '',
}: {
  id: string;
  tab?: string | undefined;
  search?: string;
}) {
  const clients = useClients(),
    rounds = useRounds();
  const params = new URLSearchParams(search);
  const asked = params.get('runde');
  const toFunn = asked !== null || params.has('funn');
  const seminars = useQuery({
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const client = clients.data?.find((c) => c.id === id);
  useTitle(client?.name);
  const mine = roundsOf(rounds.data, id);
  const answered = mine.filter((r) => r.has_data);
  const results = useQueries({
    queries: answered.map((r) => dashboardQuery(query(r.id, id))),
  });
  const result = new Map(answered.map((r, i) => [r.id, results[i]]));
  const [editing, setEditing] = useState(false);
  // The count of highlights on the tab «Rapport», as the concept's badge (the same query as «Innsikt»).
  const insight = useInsight(id);
  // A page of the client may load before (or without) the insight: no count then.
  const marked = insight.data?.highlights?.length ?? 0;
  const back = (
    <a className="rom-tilbake" href="/admin/clients" onClick={(e) => follow(e, '/admin/clients')}>
      <Icon name="tilbake" small />
      Alle kundar
    </a>
  );
  if (!client)
    return (
      <div className="rom-topp">
        {back}
        <ErrorMessage error={clients.error} />
        <p role="status">
          {clients.data && !clients.isFetching ? 'Kunden finst ikkje.' : 'Hentar kunden …'}
        </p>
      </div>
    );
  const own = (seminars.data?.seminars ?? []).filter((s) => s.clients.some((c) => c.id === id));
  const base = `/admin/clients/${client.id}`;
  const innsikt = tab === 'innsikt';
  const rapport = tab === 'rapport';
  const actions = (
    <div className="handlingar">
      <button type="button" className="btn" onClick={() => setEditing(true)}>
        Endre kunden
      </button>
      <ArkiverKunde key={`arkiv-${client.id}`} client={client} />
      <SlettKunde key={client.id} client={client} />
    </div>
  );
  return (
    <>
      <div className="rom-topp">
        {back}
        <div className="sidetittel">
          <div>
            <h1>{client.name}</h1>
            <p>
              {client.archived_at !== null && (
                <>
                  <span className="chip">Arkivert</span>
                  {' · '}
                </>
              )}
              {mine.length} {mine.length === 1 ? 'runde' : 'rundar'}
            </p>
            {/* The tags sort the cohorts of a campaign, so the client's own page has to show which
                ones he carries — not only the form that sets them. */}
            <Merkelappar tags={client.tags} />
          </div>
          {!editing &&
            (rapport ? (
              <details className="kunde-handlingar">
                <summary className="btn">
                  Kundehandlingar
                  <Icon name="chev" small />
                </summary>
                {actions}
              </details>
            ) : (
              actions
            ))}
        </div>
      </div>
      {editing && (
        <section className="del smal rom-ny" aria-label={`Endre ${client.name}`}>
          <ClientForm key={client.name} client={client} onSaved={() => setEditing(false)} />
          <button type="button" className="btn" onClick={() => setEditing(false)}>
            Avbryt
          </button>
        </section>
      )}
      <Faner
        label="Kundesider"
        items={[
          [base, 'Oversikt'],
          [`${base}/innsikt`, 'Innsikt'],
          [
            `${base}/rapport`,
            <>
              Samla kunderapport
              {marked > 0 && (
                <span className="fane-tal">
                  {marked}
                  <span className="sr-only"> høgdepunkt</span>
                </span>
              )}
            </>,
          ],
        ]}
        current={innsikt ? `${base}/innsikt` : rapport ? `${base}/rapport` : base}
      />
      {innsikt ? (
        <KundeInnsikt key={client.id} client={client.id} />
      ) : rapport ? (
        <KundeRapport key={client.id} client={client.id} innsikt={`${base}/innsikt`} />
      ) : (
        <div className="flate">
          <div className="s7 rom-side">
            <KundeSamtalar client={client.id} />
            <section className="kort" aria-labelledby="kunde-tid">
              <div className="kort-hovud">
                <h2 id="kunde-tid">Over tid</h2>
              </div>
              <div className="kort-innhald">
                <ErrorMessage error={rounds.error} />
                {rounds.data && mine.length === 0 && (
                  <p className="under">Kunden har ikkje vore med i ei runde enno.</p>
                )}
                <ol className="tidslinje">
                  {[...mine].reverse().map((r) => (
                    <Steg key={r.id} round={r} client={id} data={result.get(r.id)?.data} />
                  ))}
                </ol>
              </div>
            </section>
            <KundeKontaktar key={client.id} client={client} />
          </div>
          <div className="s5 rom-side">
            <KundeFunn
              key={`${client.id}:${search}`}
              client={id}
              asked={asked}
              focus={toFunn}
              rounds={answered}
              ready={!!rounds.data}
              error={rounds.error}
              results={result}
              seminars={own}
            />
            <section className="kort" aria-labelledby="kunde-seminar">
              <div className="kort-hovud">
                <h2 id="kunde-seminar">Seminar</h2>
              </div>
              <div className="kort-innhald">
                {seminars.data && own.length === 0 && (
                  <p className="under">Kunden har ikkje vore med på seminar enno.</p>
                )}
                <ul className="rom-liste">
                  {own.map((s) => (
                    <li key={s.id}>
                      <a
                        href={`/admin/seminars/${s.id}`}
                        onClick={(e) => follow(e, `/admin/seminars/${s.id}`)}
                      >
                        {s.topic_nn}
                      </a>
                      <small>
                        {shortDate(s.starts_at)} ·{' '}
                        {s.status === 'planned' ? 'Planlagt' : 'Gjennomført'}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

/** One round on the client's timeline: state, zone and number of answers, and the report. */
function Steg({
  round,
  client,
  data,
}: {
  round: Round;
  client: string;
  data: Dashboard | undefined;
}) {
  const rc = round.round_clients.find((c) => c.client_id === client);
  const [status, chip] = ROUND_STATUS[round.status] ?? ['Avslutta', 'chip'];
  const zones = data?.zones;
  const report = `/admin/rounds/${round.id}/rapportar/${rc?.id ?? ''}`;
  return (
    <li>
      <span className="tid-prikk" aria-hidden="true" />
      <div className="tid-innhald">
        <span className="tid-hovud">
          <a
            href={`/admin/rounds/${round.id}`}
            onClick={(e) => follow(e, `/admin/rounds/${round.id}`)}
          >
            {round.name}
          </a>
          <span className={chip}>{status}</span>
        </span>
        <small>{roundWhen(round)}</small>
        {!round.has_data ? (
          <small>Ingen svar enno.</small>
        ) : zones ? (
          <span className="tid-tal">
            <Zone zone={zones.zone} />
            <small>
              snitt {numberText(zones.mean)} · {zones.n ?? '–'} svar
            </small>
          </span>
        ) : null}
        {rc?.released && ['closed', 'archived'].includes(round.status) && (
          <span className="tid-tal">
            <Lenkje to={report}>Rapport frå runden</Lenkje>
            <small>
              {rc.report_sent_at
                ? `Sendt ${longDate(new Date(rc.report_sent_at))}`
                : rc.report_has_results === false
                  ? 'For få svar til ei vurdering'
                  : 'Ikkje merkt som sendt'}
            </small>
          </span>
        )}
      </div>
    </li>
  );
}
