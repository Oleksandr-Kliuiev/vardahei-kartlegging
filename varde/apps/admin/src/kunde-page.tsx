// The page of one client (2.17; four tabs since 2.34, the portal concept of 23.12): «Status» before a meeting,
// «Funn» of every source in one list, «Tiltaksplan», and «Til kunden» with what is sent. The pages of the
// sources (conversations, technical reviews, documents) lie under «Funn», the builder of the client report
// under «Til kunden». Round numbers come from the same aggregate channel as «Resultat»; the contacts only on
// request, through privacy.
import { type ReactNode, Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { ClientForm } from './clients-form.js';
import { parts, useFindings } from './funnliste-models.js';
import { Icon } from './icons.js';
import { useInsight } from './innsikt-models.js';
import { roundsOf } from './kundar-page.js';
import { ArkiverKunde } from './kunde-arkiv.js';
import { KundeDokument } from './kunde-dokument.js';
import { KundeFunnliste } from './kunde-funnliste.js';
import { KundeSamtalar } from './kunde-samtalar.js';
import { SlettKunde } from './kunde-slett.js';
import { KundeStatus } from './kunde-status.js';
import { KundeTeknisk } from './kunde-teknisk.js';
import { type DeliveryProps, TilKunden, useUnsent } from './kunde-til-kunden.js';
import { KundeTiltaksplan } from './kunde-tiltaksplan.js';
import { Meny } from './meny.js';
import { pageOnDemand } from './on-demand.js';
import { Merkelappar } from './merkelappar.js';
import { follow, goTo, mayLeave, useTitle } from './nav.js';
import { ErrorMessage, useClients, useRounds } from './queries.js';
import type { SeminarList } from './seminar-models.js';
import { useNew } from './shell.js';
import { usePlan } from './tiltak-models.js';
import { PlanArkSide } from './tiltaksplan-ark.js';
import { Faner } from './widgets.js';
import './dashboard.css';

// The editor of the report is as large as the rest of the page together: it comes when a report is opened.
const KundeRapport = pageOnDemand(async () => (await import('./kunde-rapport.js')).KundeRapport);
const RapportVersjon = pageOnDemand(
  async () => (await import('./rapport-versjon.js')).RapportVersjon,
);
const hentar = <p role="status">Hentar rapporten …</p>;

/** The views of a client in the tab title, named as the tabs on the page name them. */
const SECTION: Record<string, string> = {
  funn: 'Funn',
  samtalar: 'Samtalar',
  teknisk: 'Teknisk gjennomgang',
  dokument: 'Dokument',
  rapport: 'Samla kunderapport',
  tiltaksplan: 'Tiltaksplan',
  'til-kunden': 'Til kunden',
};

/** The four tabs, and the page of a source or of the report under the one it belongs to. */
const UNDER: Record<string, 'funn' | 'til-kunden'> = {
  samtalar: 'funn',
  teknisk: 'funn',
  dokument: 'funn',
  rapport: 'til-kunden',
};
const TILBAKE = { funn: 'Funn', 'til-kunden': 'Til kunden' } as const;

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
  const seminars = useQuery({
    enabled: !tab || tab === 'funn',
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const client = clients.data?.find((c) => c.id === id);
  useTitle(client ? `${SECTION[tab ?? ''] ?? 'Status'} · ${client.name}` : undefined);
  const mine = roundsOf(rounds.data, id);
  const [editing, setEditing] = useState(false);
  const makeNew = useNew();
  const insight = useInsight(id, tab === 'dokument');
  // On the way to the report: its file is there when it is opened.
  useEffect(() => {
    if (tab === 'funn' || tab === 'til-kunden') void KundeRapport.load().catch(() => undefined);
  }, [tab]);
  const funn = useFindings(id);
  const plan = usePlan(id);
  // What somebody has chosen for the report, or a version saved before (2.41): without any there is no report to
  // speak of.
  const marked =
    funn.data?.rows.filter((r) => r.highlight && !r.ended).length ||
    funn.data?.report?.versions ||
    0;
  const documents: DeliveryProps = {
    client: id,
    rounds: mine,
    highlights: marked,
    ready: rounds.isSuccess && funn.isSuccess,
    sourceError: rounds.error ?? funn.error,
    retrySources: () => {
      if (rounds.isError) void rounds.refetch();
      if (funn.isError) void funn.refetch();
    },
  };
  const unsent = useUnsent(documents);
  const back = (
    <a className="rom-tilbake" href="/admin/clients" onClick={(e) => follow(e, '/admin/clients')}>
      <Icon name="tilbake" small />
      Kundar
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
  const parent = UNDER[tab ?? ''];
  const found = funn.data ? parts(funn.data.rows, !!funn.data.report?.settled).main.length : 0;
  const p = plan.data?.progress;
  const tal = (text: string, n: ReactNode) =>
    n ? (
      <>
        {text} <span className="tal">{n}</span>
      </>
    ) : (
      text
    );
  return (
    <>
      <div className="rom-topp">
        {back}
        <div className="sidetittel">
          <div className="rom-namn">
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
          {!editing && (
            <div className="rom-handlingar">
              {!client.archived_at && (
                <button type="button" className="btn rom-nytt" onClick={() => makeNew()}>
                  <Icon name="pluss" small />
                  Nytt
                </button>
              )}
              <Meny label="Meir om kunden">
                {(close) => (
                  <>
                    <button type="button" className="btn" onClick={() => setEditing(true)}>
                      <Icon name="blyant" small />
                      Endre kunden
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        close();
                        if (tab) goTo(base);
                        requestAnimationFrame(() =>
                          document.getElementById('kunde-kontaktar')?.scrollIntoView?.(),
                        );
                      }}
                    >
                      <Icon name="folk" small />
                      Kontaktar
                    </button>
                    <ArkiverKunde key={`arkiv-${client.id}`} client={client} />
                    <SlettKunde key={client.id} client={client} />
                  </>
                )}
              </Meny>
            </div>
          )}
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
          [base, 'Status'],
          [`${base}/funn`, tal('Funn', found)],
          [`${base}/tiltaksplan`, tal('Tiltaksplan', p?.total ? `${p.done} av ${p.total}` : 0)],
          [`${base}/til-kunden`, tal('Til kunden', unsent)],
        ]}
        current={parent ? `${base}/${parent}` : tab ? `${base}/${tab}` : base}
      />
      {parent && (
        <a
          className="rom-tilbake"
          href={`${base}/${parent}`}
          onClick={(e) => follow(e, `${base}/${parent}`)}
        >
          <Icon name="tilbake" small />
          {TILBAKE[parent]}
        </a>
      )}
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
        <TilKunden {...documents} />
      ) : tab === 'dokument' ? (
        <KundeDokument
          key={client.id}
          client={client.id}
          file={params.get('fil')}
          point={params.get('punkt')}
          insight={insight}
        />
      ) : tab === 'funn' ? (
        <KundeFunnliste
          key={client.id}
          client={client.id}
          name={client.name}
          asked={asked}
          focus={params.has('fokus')}
          rounds={mine.filter(
            (r) =>
              ['closed', 'archived'].includes(r.status) &&
              r.round_clients.some((c) => c.client_id === id && c.released),
          )}
          seminars={own}
        />
      ) : tab === 'rapport' && Number(params.get('versjon')) > 0 ? (
        <Suspense fallback={hentar}>
          <RapportVersjon
            key={`${client.id}-${params.get('versjon')}`}
            client={client.id}
            version={Number(params.get('versjon'))}
          />
        </Suspense>
      ) : tab === 'rapport' ? (
        <Suspense fallback={hentar}>
          <KundeRapport
            key={client.id}
            client={client.id}
            innsikt={`${base}/funn`}
            step={params.get('steg')}
            point={params.get('punkt')}
          />
        </Suspense>
      ) : (
        <KundeStatus
          key={client.id}
          client={client}
          rounds={mine}
          seminars={own}
          documents={documents}
        />
      )}
    </>
  );
}
