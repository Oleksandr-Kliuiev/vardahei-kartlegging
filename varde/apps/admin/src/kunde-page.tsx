// The page of one client (2.17): its rounds over time with the zone of each, what goes to the client
// («Til kunden», 2.28: the report of each closed round, the referat of each conversation, the client
// report), the findings of its rounds and how each is followed up, its seminars and its contacts — so
// the client is chosen once, by opening it. The numbers come from the same aggregate API as «Resultat»;
// the contacts only on request, through privacy. Eitt språk (2.28): the zone in the portal's words, and
// points or the share of answers with high risk as the person chose.
import { useState, useSyncExternalStore } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { ClientForm } from './clients-form.js';
import { ArkiverKunde } from './kunde-arkiv.js';
import type { Dashboard } from './dashboard-models.js';
import { dashboardQuery } from './dashboard-page.js';
import { Monogram } from './rom-element.js';
import { Icon } from './icons.js';
import { roundsOf } from './kundar-page.js';
import { KundeFunn } from './kunde-funn.js';
import { KundeDokument } from './kunde-dokument.js';
import { KundeInnsikt } from './kunde-innsikt.js';
import { KundeKontaktar } from './kunde-kontaktar.js';
import { KundeRapport } from './kunde-rapport.js';
import { useInsight } from './innsikt-models.js';
import { KundeOpplegg } from './kunde-opplegg.js';
import { KundeSamtalar } from './kunde-samtalar.js';
import { KundeTeknisk } from './kunde-teknisk.js';
import { KundeTiltaksplan } from './kunde-tiltaksplan.js';
import { PlanArkSide } from './tiltaksplan-ark.js';
import { ClientNextStep, TilKunden } from './kunde-til-kunden.js';
import { SlettKunde } from './kunde-slett.js';
import { Merkelappar } from './merkelappar.js';
import type { Round } from './models.js';
import { follow, mayLeave, useTitle } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage, useClients, useRounds } from './queries.js';
import { Faner } from './widgets.js';
import { ROUND_STATUS, roundWhen } from './runde-page.js';
import type { SeminarList } from './seminar-models.js';
import { poeng, riskText } from './sprak.js';
import { SoneMerke, useSprak } from './sprak-val.js';
import './dashboard.css';

const phone = () => window.matchMedia?.('(max-width: 640px)');
function watchWidth(onChange: () => void) {
  const screen = phone();
  screen?.addEventListener('change', onChange);
  return () => screen?.removeEventListener('change', onChange);
}

const query = (round: string, client: string) => new URLSearchParams({ round, client }).toString();

/** The views of a client in the tab title, named as the tabs on the page name them. */
const SECTION: Record<string, string> = {
  innsikt: 'Innsikt',
  samtalar: 'Samtalar',
  teknisk: 'Teknisk gjennomgang',
  dokument: 'Dokument',
  rapport: 'Samla kunderapport',
  tiltaksplan: 'Tiltaksplan',
  'til-kunden': 'Til kunden',
};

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
  const compact = useSyncExternalStore(watchWidth, () => phone()?.matches ?? false);
  const clients = useClients(),
    rounds = useRounds();
  const params = new URLSearchParams(search);
  const asked = params.get('runde');
  const toFunn = asked !== null || params.has('funn');
  const seminars = useQuery({
    enabled: !tab,
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const client = clients.data?.find((c) => c.id === id);
  useTitle(client ? `${SECTION[tab ?? ''] ?? 'Oversikt'} · ${client.name}` : undefined);
  const mine = roundsOf(rounds.data, id);
  const answered = mine.filter((r) => r.has_data);
  const results = useQueries({
    queries: tab ? [] : answered.map((r) => dashboardQuery(query(r.id, id))),
  });
  const result = new Map(answered.map((r, i) => [r.id, results[i]]));
  const [editing, setEditing] = useState(false);
  // The count of highlights on the tab «Rapport», as the concept's badge (the same query as «Innsikt»).
  const insight = useInsight(id);
  // A page of the client may load before (or without) the insight: no count then.
  const marked = insight.data?.highlights?.length ?? 0;
  const documents = {
    client: id,
    rounds: mine,
    highlights: marked,
    ready: rounds.isSuccess && insight.isSuccess,
    sourceError: rounds.error ?? insight.error,
    retrySources: () => {
      if (rounds.isError) void rounds.refetch();
      if (insight.isError) void insight.refetch();
    },
  };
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
          <div className="rad-profil">
            <Monogram name={client.name} />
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
          </div>
          {!editing &&
            (rapport || compact ? (
              <details key={tab ?? 'oversikt'} className="kunde-handlingar">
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
          <ClientForm key={client.id} client={client} onSaved={() => setEditing(false)} />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (mayLeave('client')) setEditing(false);
            }}
          >
            Avbryt
          </button>
        </section>
      )}
      <Faner
        label="Kundesider"
        items={[
          [
            base,
            <>
              <Icon name="bygg" small />
              Oversikt
            </>,
          ],
          [
            `${base}/innsikt`,
            <>
              <Icon name="graf" small />
              Innsikt
            </>,
          ],
          [
            `${base}/samtalar`,
            <>
              <Icon name="prat" small />
              Samtale
            </>,
          ],
          [
            `${base}/teknisk`,
            <>
              <Icon name="teknisk" small />
              Teknisk
            </>,
          ],
          [
            `${base}/dokument`,
            <>
              <Icon name="mappe" small />
              Dokument
            </>,
          ],
          [
            `${base}/rapport`,
            <>
              <Icon name="dok" small />
              <span className="fane-namn" data-smal="Rapport">
                <span>Samla kunderapport</span>
              </span>
              {marked > 0 && (
                <span className="fane-tal">
                  {marked}
                  <span className="sr-only"> høgdepunkt</span>
                </span>
              )}
            </>,
          ],
          [
            `${base}/tiltaksplan`,
            <>
              <Icon name="tiltak" small />
              Tiltaksplan
            </>,
          ],
          [
            `${base}/til-kunden`,
            <>
              <Icon name="send" small />
              Til kunden
            </>,
          ],
        ]}
        current={tab ? `${base}/${tab}` : base}
      />
      {tab === 'samtalar' ? (
        <KundeSamtalar client={client.id} full />
      ) : tab === 'teknisk' ? (
        <KundeTeknisk key={client.id} client={client.id} asked={params.get('gjennomgang')} />
      ) : tab === 'tiltaksplan' ? (
        params.get('vis') === 'ark' ? (
          <PlanArkSide key={client.id} client={client.id} name={client.name} />
        ) : (
          <KundeTiltaksplan key={client.id} client={client.id} />
        )
      ) : tab === 'til-kunden' ? (
        <TilKunden {...documents} full />
      ) : tab === 'dokument' ? (
        <KundeDokument
          key={client.id}
          client={client.id}
          file={params.get('fil')}
          point={params.get('punkt')}
          insight={insight}
        />
      ) : innsikt ? (
        <KundeInnsikt key={client.id} client={client.id} />
      ) : rapport ? (
        <KundeRapport
          key={client.id}
          client={client.id}
          innsikt={`${base}/innsikt`}
          step={params.get('steg')}
          point={params.get('punkt')}
        />
      ) : (
        <div className="flate">
          {!client.archived_at && <ClientNextStep {...documents} />}
          {!client.archived_at && <KundeOpplegg key={client.id} client={client.id} />}
          <div className="s7 rom-side">
            <KundeSamtalar client={client.id} />
            <section className="kort" aria-labelledby="kunde-tid">
              <div className="kort-hovud">
                <h2 id="kunde-tid">Over tid</h2>
              </div>
              <div className="kort-innhald">
                <ErrorMessage error={rounds.error} />
                {rounds.data && mine.length === 0 && (
                  <p className="under">Kunden har ikkje vore med i ein runde enno.</p>
                )}
                <ol className="tidslinje">
                  {[...mine].reverse().map((r) => (
                    <Steg key={r.id} round={r} data={result.get(r.id)?.data} />
                  ))}
                </ol>
              </div>
            </section>
            <KundeKontaktar key={client.id} client={client} />
          </div>
          <div className="s5 rom-side">
            <TilKunden {...documents} />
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

/** One round on the client's timeline: state, the word of its zone, points or the share of answers
 * with high risk, and the number of answers. Its report is sent from «Til kunden». */
function Steg({ round, data }: { round: Round; data: Dashboard | undefined }) {
  const s = useSprak();
  const [status, chip] = ROUND_STATUS[round.status] ?? ['Avslutta', 'chip'];
  const zones = data?.zones;
  const answers = `${zones?.n ?? '–'} svar`;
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
            <SoneMerke zone={zones.zone} />
            <small>
              {s.poeng ? (
                zones.mean === null ? (
                  '–'
                ) : (
                  <>
                    <b className="tnum">{poeng(zones.mean)}</b> av 100
                  </>
                )
              ) : (
                riskText(zones.critical)
              )}{' '}
              · {answers}
            </small>
          </span>
        ) : data ? (
          <small>Runden har inga samla vurdering.</small>
        ) : null}
      </div>
    </li>
  );
}
