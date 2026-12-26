// «Status» on the client page (2.34, the portal concept of 23.12): what a person needs before a meeting, on one
// page — what waits for this client, how it stands, what was found, how far the plan is, what is planned and
// done, and what matters most now.
import type { ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Dashboard } from './dashboard-models.js';
import { dashboardQuery } from './dashboard-page.js';
import {
  type FindingRound,
  type Findings,
  asking,
  isOpen,
  parts,
  useFindings,
} from './funnliste-models.js';
import { clientTodos, type Pending, type Ting } from './idag-saker.js';
import { Icon, type IconName } from './icons.js';
import { KundeKontaktar } from './kunde-kontaktar.js';
import { KundeTid } from './kunde-tid.js';
import { type DeliveryProps, useNextStep } from './kunde-til-kunden.js';
import type { Client, Round } from './models.js';
import { follow } from './nav.js';
import { kortDag } from './norsk.js';
import { useComing } from './opplegg-models.js';
import { progressQuery } from './progress-page.js';
import { ErrorMessage } from './queries.js';
import { ROUND_STATUS } from './runde-handlingar.js';
import { roundWhen } from './runde-page.js';
import { type ClientInterview, useClientInterviews } from './samtale-models.js';
import type { Seminar } from './seminar-models.js';
import { poeng, riskText } from './sprak.js';
import { NivaMerke, SoneMerke, useSprak } from './sprak-val.js';
import { TingRad } from './ting-rad.js';
import { usePlan, usePlans, useReviews } from './tiltak-models.js';
import './status.css';

export function KundeStatus({
  client,
  rounds,
  seminars,
  documents,
}: {
  client: Client;
  /** The client's rounds, newest first. */
  rounds: Round[];
  seminars: Seminar[];
  documents: DeliveryProps;
}) {
  const funn = useFindings(client.id);
  return (
    <div className="kunde-status">
      {!client.archived_at && (
        <Treng
          client={client.id}
          rounds={rounds}
          documents={documents}
          open={funn.data ? asking(funn.data.rows, !!funn.data.report?.settled) : undefined}
        />
      )}
      <Kort client={client.id} funn={funn.data} error={funn.error} />
      <div className="status-to">
        <KundeTid
          client={client.id}
          coming={seminars
            .filter((s) => s.status === 'planned')
            .map((s) => ({
              key: s.id,
              day: iso(s.starts_at),
              row: <Linje key={s.id} h={kurs(s)} />,
            }))}
          history={
            <Gjort
              client={client.id}
              rounds={rounds}
              seminars={seminars.filter((s) => s.status !== 'planned')}
            />
          }
        />
        <div className="status-side">
          <Viktigast client={client.id} funn={funn.data} />
          <KundeKontaktar key={client.id} client={client} />
        </div>
      </div>
    </div>
  );
}

/** What waits for this client, as «I dag» says it, and the next step when that is something else. */
function Treng({
  client,
  rounds,
  documents,
  open,
}: {
  client: string;
  rounds: Round[];
  documents: DeliveryProps;
  open: number | undefined;
}) {
  const going = rounds.filter((r) => r.status === 'open');
  const progress = useQueries({ queries: going.map((r) => progressQuery(r.id)) });
  const pending = useQuery({
    queryKey: ['innsikt', 'pending-documents'],
    queryFn: () => api<Pending[]>('/api/admin/clients/work/pending'),
  });
  const coming = useComing();
  const plans = usePlans();
  const { step, error: delivery, retry } = useNextStep({ ...documents, open });
  const rows: Ting[] = clientTodos(client, {
    rounds,
    progress: new Map(
      progress.flatMap((p) => p.data?.clients ?? []).map((p) => [p.round_client_id, p]),
    ),
    coming: Array.isArray(coming.data) ? coming.data : [],
    plans: Array.isArray(plans.data?.clients) ? plans.data : null,
    pending: Array.isArray(pending.data) ? pending.data : [],
  });
  // The same page twice says nothing new. Of the client report the step says more: what is left to do with it.
  const page = (to: string | undefined) => to?.split('?')[0];
  const next = step && {
    to: step.to,
    title: step.title,
    text: step.detail,
    act: { word: step.action, to: step.to },
  };
  const same = rows.findIndex(
    (t) => step && (t.key === `opplegg:${step.activity}` || page(t.to) === page(step.to)),
  );
  if (next && same < 0) rows.push({ key: 'neste', nar: 2, icon: 'pil', ...next });
  else if (next && rows[same]!.key === `report${client}`) rows[same] = { ...rows[same]!, ...next };
  // What could not be read is said: an empty list would mean that nothing waits.
  const failed = [pending, coming, plans, ...progress].filter((q) => q.isError);
  const error = documents.sourceError ?? failed[0]?.error ?? delivery;
  if (step === undefined && !error && !rows.length)
    return (
      <p className="under" role="status">
        Hentar det som ventar …
      </p>
    );
  return (
    <section className="status-del" aria-labelledby="status-treng">
      <h2 id="status-treng">{rows.some((t) => t.nar === 0) ? 'Treng deg no' : 'Neste steg'}</h2>
      {rows.length ? (
        <ul className="kort ting-kort">
          {rows.map((t, i) => (
            <li key={t.key}>
              <TingRad t={t} first={i === 0} />
            </li>
          ))}
        </ul>
      ) : (
        !error && <p className="kort tom">Ingenting ventar på deg no.</p>
      )}
      {error && (
        <p role="alert">
          Lista kan vere ufullstendig. {error.message}{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => {
              documents.retrySources();
              retry();
              for (const q of failed) void q.refetch();
            }}
          >
            Prøv igjen
          </button>
        </p>
      )}
    </section>
  );
}

function Kort({
  client,
  funn,
  error,
}: {
  client: string;
  funn: Findings | undefined;
  error: Error | null;
}) {
  const s = useSprak();
  const plan = usePlan(client);
  const base = `/admin/clients/${client}`;
  const { main } = parts(funn?.rows ?? [], !!funn?.report?.settled);
  const must = main.filter((r) => r.level === 'kritisk').length;
  const open = main.filter(isOpen).length;
  // A survey without a score says nothing of how it stands, and a short one with a few points does not take the
  // place of the broad one: the server says which round does.
  const round = funn?.rounds.find((r) => r.id === funn.assessed) ?? funn?.rounds[0];
  const zone = round?.zone.zone ?? null;
  const p = plan.data?.progress;
  const lenkje = (to: string, text: string) => (
    <a className="lenkje" href={to} onClick={(e) => follow(e, to)}>
      {text}
    </a>
  );
  return (
    <section className="status-kort" aria-label="Kort fortalt">
      <div>
        <h2>Siste vurdering</h2>
        {!funn ? (
          <p className="status-tal">–</p>
        ) : round && zone !== null ? (
          <>
            <p className="status-ord">
              <SoneMerke zone={zone} />
            </p>
            {s.poeng && round.zone.mean !== null && (
              <Skala
                now={poeng(round.zone.mean)}
                before={round.change && poeng(round.change.before)}
              />
            )}
            <small>
              {s.poeng && round.zone.mean !== null
                ? `${poeng(round.zone.mean)} av 100`
                : riskText(round.zone.critical)}
              {endring(round, s.poeng)}
            </small>
            <small>
              {round.name}
              {round.respondents !== null && ` · ${round.respondents} svar`}
            </small>
          </>
        ) : (
          <>
            <p className="status-tal">–</p>
            <small>
              {round ? 'Runden har inga samla vurdering' : 'Ingen avslutta undersøking enno'}
            </small>
          </>
        )}
      </div>
      <div>
        <h2>Funn</h2>
        <p className="status-tal">{funn ? main.length : '–'}</p>
        <ErrorMessage error={error} />
        {funn && (
          <small>
            {!main.length
              ? 'Ingen opne funn'
              : [
                  must ? `${must} må følgjast opp.` : '',
                  open ? `${open} er ikkje tekne vidare.` : 'Alle er tekne vidare.',
                ]
                  .filter(Boolean)
                  .join(' ')}
          </small>
        )}
        {main.length > 0 && lenkje(`${base}/funn`, 'Gå gjennom funna')}
      </div>
      <div>
        <h2>Tiltaksplan</h2>
        {p?.total ? (
          <>
            <p className="status-tal">
              {p.done} <span>av {p.total} gjort</span>
            </p>
            <div className="status-strek" aria-hidden="true">
              <i style={{ width: `${(p.done / p.total) * 100}%` }} />
            </div>
            {plan.data?.checks && plan.data.checks.change.count > 0 && (
              <small>
                {plan.data.checks.change.now} av {plan.data.checks.change.count} kontrollpunkt i
                orden,{' '}
                {plan.data.checks.change.now === plan.data.checks.change.before
                  ? 'som før'
                  : `${plan.data.checks.change.now > plan.data.checks.change.before ? 'opp' : 'ned'} frå ${plan.data.checks.change.before}`}
              </small>
            )}
            {plan.data?.plan.next_review_on && (
              <small>Neste statusmøte {kortDag(plan.data.plan.next_review_on)}</small>
            )}
            {lenkje(`${base}/tiltaksplan`, 'Opne planen')}
          </>
        ) : (
          <>
            <p className="status-tal">–</p>
            <small>{plan.data ? 'Ingen tiltak er avtalte' : 'Hentar …'}</small>
          </>
        )}
      </div>
    </section>
  );
}

function endring(round: FindingRound, points: boolean) {
  const c = round.change;
  if (!c) return '';
  const now = poeng(c.now),
    before = poeng(c.before);
  if (now === before) return `, same som i «${c.round}»`;
  return points
    ? `, ${now > before ? 'opp' : 'ned'} frå ${before} i «${c.round}»`
    : `, ${now > before ? 'betre' : 'verre'} enn i «${c.round}»`;
}

/** Where the client stands from 0 to 100, and where it stood. The words beside it say the same. */
function Skala({ now, before }: { now: number; before: number | null }) {
  return (
    <div className="status-skala" aria-hidden="true">
      {before !== null && <i style={{ left: `${before}%` }} />}
      <span style={{ left: `${now}%` }} />
    </div>
  );
}

function Viktigast({ client, funn }: { client: string; funn: Findings | undefined }) {
  if (!funn) return null;
  const top = parts(funn.rows, !!funn.report?.settled)
    .main.filter((r) => r.level === 'kritisk' && !r.plan)
    .slice(0, 3);
  const to = `/admin/clients/${client}/funn`;
  return (
    <section className="status-del" aria-labelledby="status-viktig">
      <h2 id="status-viktig">Viktigast no</h2>
      {top.length ? (
        <ul className="kort status-viktig">
          {top.map((r) => (
            <li key={r.key}>
              <a href={to} onClick={(e) => follow(e, to)}>
                <NivaMerke level={r.level} />
                <b>{r.title}</b>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="kort tom">Ingen alvorlege funn utan tiltak.</p>
      )}
    </section>
  );
}

interface Hending {
  key: string;
  day: string;
  icon: IconName;
  title: string;
  text: string;
  to: string;
  /** Goes on now: stands first under «I dag». */
  going?: boolean;
  round?: string;
}
const iso = (d: string | null | undefined) => d?.slice(0, 10) ?? '';
const kurs = (s: Seminar): Hending => ({
  key: s.id,
  day: iso(s.starts_at),
  icon: 'folk',
  title: s.topic_nn,
  text: `Seminar · ${kortDag(s.starts_at)}`,
  to: `/admin/seminars/${s.id}`,
});

function hendingar(
  client: string,
  rounds: readonly Round[],
  talks: readonly ClientInterview[],
  reviews: readonly { id: string; name: string; held_on: string | null; status: string }[],
  seminars: readonly Seminar[],
): Hending[] {
  return [
    ...rounds.map((r): Hending => {
      const going = r.status === 'open' || r.status === 'draft';
      return {
        key: r.id,
        day: iso(r.closed_at ?? r.opened_at),
        icon: 'flagg',
        title: r.name,
        text: going ? (ROUND_STATUS[r.status]?.[0] ?? '') : roundWhen(r),
        to: `/admin/rounds/${r.id}`,
        going,
        ...(r.has_data && !going ? { round: r.id } : {}),
      };
    }),
    ...talks.map((i): Hending => ({
      key: i.id,
      day: iso(i.held_on),
      icon: 'prat',
      title: 'Samtale med nøkkelpersonar',
      text: [
        i.round.name,
        kortDag(i.held_on),
        i.status === 'done' ? '' : i.status === 'planned' ? 'planlagd' : 'ikkje fullført',
      ]
        .filter(Boolean)
        .join(' · '),
      to:
        i.status === 'planned'
          ? `/admin/samtalar/runde/${i.round.id}`
          : i.status === 'done'
            ? `/admin/samtalar/${i.id}/oppsummering`
            : `/admin/samtalar/${i.id}`,
      going: i.status !== 'done',
    })),
    ...reviews.map((r): Hending => ({
      key: r.id,
      day: iso(r.held_on),
      icon: 'teknisk',
      title: r.name,
      text: ['Teknisk gjennomgang', kortDag(r.held_on), r.status === 'done' ? '' : 'utkast']
        .filter(Boolean)
        .join(' · '),
      to: `/admin/clients/${client}/teknisk?gjennomgang=${r.id}`,
      going: r.status !== 'done',
    })),
    ...seminars.map(kurs),
  ].sort((a, b) => Number(!!b.going) - Number(!!a.going) || b.day.localeCompare(a.day));
}

/** What goes on and what is done, each with its page. A round says how it stood. */
function Gjort({
  client,
  rounds,
  seminars,
}: {
  client: string;
  rounds: Round[];
  seminars: Seminar[];
}) {
  const talks = useClientInterviews(client);
  const reviews = useReviews(client);
  const list = hendingar(
    client,
    rounds,
    Array.isArray(talks.data) ? talks.data : [],
    Array.isArray(reviews.data) ? reviews.data : [],
    seminars,
  );
  const answered = list.flatMap((h) => (h.round ? [h.round] : []));
  const results = useQueries({
    queries: answered.map((id) =>
      dashboardQuery(new URLSearchParams({ round: id, client }).toString()),
    ),
  });
  const result = new Map(answered.map((id, i) => [id, results[i]?.data]));
  const error = talks.error ?? reviews.error;
  if (error)
    return (
      <li className="tid-tom">
        <ErrorMessage error={error} />
      </li>
    );
  if (talks.isPending || reviews.isPending)
    return (
      <li className="tid-tom" role="status">
        Hentar det som er gjort …
      </li>
    );
  if (!list.length) return <li className="tid-tom">Ingenting er gjort for denne kunden enno.</li>;
  return list.map((h) => (
    <Linje key={h.key} h={h}>
      {h.round && <Vurdering data={result.get(h.round)} />}
      {h.going && <span className="chip accent">I gang</span>}
    </Linje>
  ));
}

/** One line of the time: what it is, with its page, and at the end how it stood. */
function Linje({ h, children }: { h: Hending; children?: ReactNode }) {
  return (
    <li>
      <span className="tid-ikon" aria-hidden="true">
        <Icon name={h.icon} small />
      </span>
      <a className="tid-tekst" href={h.to} onClick={(e) => follow(e, h.to)}>
        <b>{h.title}</b>
        <small>{h.text}</small>
      </a>
      {children && <div className="tid-ende">{children}</div>}
    </li>
  );
}

function Vurdering({ data }: { data: Dashboard | undefined }) {
  const s = useSprak();
  const z = data?.zones;
  if (!z || z.zone === null) return null;
  return (
    <span className="tid-vurdering">
      <SoneMerke zone={z.zone} />
      <small>
        {s.poeng ? (z.mean === null ? '–' : `${poeng(z.mean)} av 100`) : riskText(z.critical)} ·{' '}
        {z.n ?? '–'} svar
      </small>
    </span>
  );
}
