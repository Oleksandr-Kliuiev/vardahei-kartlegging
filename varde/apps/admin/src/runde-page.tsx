// The page of one round (2.17; one table since 2.36, the portal concept of 23.12): «Kundar» with what is done for
// each, and «Resultat». What is done with the whole round stands at the top. The report of one client is a page
// below it. Tabs until 2.36 — «Framdrift», «Utsending», «Rapportar» — lead here (routes.tsx).
import { type ReactNode, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { mutate } from './api.js';
import { useArbeid } from './arbeid.js';
import { DashboardRound } from './dashboard-page.js';
import type { Job } from './idag-saker.js';
import { Logg } from './logg.js';
import { type Round, versionNo, versionText, versionTitle } from './models.js';
import { replaceTo, useAskedFor, useTitle } from './nav.js';
import { isDone as finished, longDate } from './overview.js';
import { progressQuery, ProgressRound } from './progress-page.js';
import { ErrorMessage, useAction, useRounds, useVersions } from './queries.js';
import { RoundReports } from './report-page.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import { RundeHovud } from './runde-handlingar.js';
import { RundeTabell } from './runde-tabell.js';
import { TilRundar, UtanRunde } from './runde-topp.js';
import { Faner } from './widgets.js';
import './dashboard.css';
import './kundar.css';

/** «Opna 12. oktober», «Avslutta 3. oktober» or «Oppretta 1. oktober». */
export function roundWhen(r: Round): string {
  const at = (iso: string | null | undefined, text: string) =>
    iso ? `${text} ${longDate(new Date(iso))}` : '';
  return finished(r)
    ? at(r.closed_at, 'Avslutta') || at(r.opened_at, 'Opna')
    : r.status === 'open'
      ? at(r.opened_at, 'Opna')
      : at(r.created_at, 'Oppretta');
}

/** What an address can ask for on top of the table: the panel of one client (`?vald=…&gjer=…`). */
const JOBS: Record<string, (rc: string) => Job> = {
  invitasjon: (rc) => ({ type: 'message', kind: 'invitation', rc }),
  paminning: (rc) => ({ type: 'message', kind: 'reminder', rc }),
};

export function RundePage({
  id,
  tab,
  rc,
  search,
}: {
  id: string;
  tab: string | undefined;
  rc: string | undefined;
  search: string;
}) {
  const rounds = useRounds(),
    versions = useVersions();
  const round = rounds.data?.find((r) => r.id === id);
  // Keep the client across the tabs, in the address: a reload and a shared link show the same.
  const params = new URLSearchParams(search);
  const target = rc ?? params.get('kunde') ?? params.get('vald');
  const valt = round?.round_clients.find((c) => c.id === target);
  const report = tab === 'rapportar' && !!valt;
  const fane = tab === 'resultat' ? 'resultat' : 'kundar';
  const title = report
    ? `Rapport til ${valt.client.name}`
    : fane === 'resultat'
      ? 'Resultat'
      : 'Kundar';
  useTitle(round ? `${title} · ${round.name}` : undefined);
  if (!round) return <UtanRunde error={rounds.error} gone={!!rounds.data && !rounds.isFetching} />;
  const base = `/admin/rounds/${round.id}`;
  if (report)
    return (
      <>
        <div className="rom-topp">
          <TilRundar to={`${base}/kundar?vald=${valt.id}`}>{round.name}</TilRundar>
          <div className="sidetittel">
            <h1>{title}</h1>
          </div>
        </div>
        <RoundReports round={round} rc={valt.id} />
      </>
    );
  const version = versions.data?.find((v) => v.id === round.template_version_id);
  const n = round.round_clients.length;
  const deadline = round.status === 'open' && nextDeadline(round);
  const resultat = (c: string | undefined) => `${base}/resultat${c ? `?kunde=${c}` : ''}`;
  return (
    <>
      <RundeHovud
        round={round}
        facts={[
          version && `${versionTitle(version)} · ${versionNo(version)}`,
          round.type === 'post_seminar' && 'etter seminar',
          deadline ? deadlineText(deadline) : roundWhen(round),
          n ? `${n} ${n === 1 ? 'kunde' : 'kundar'}` : 'ingen kundar enno',
        ]}
      />
      {target && !valt && (
        <p role="alert" className="runde-manglar">
          Denne kunden er ikkje med i runden. Du ser alle kundane.
        </p>
      )}
      <Faner
        label="Runden"
        items={[
          [`${base}/kundar${valt ? `?vald=${valt.id}` : ''}`, 'Kundar'],
          [resultat(valt?.id), 'Resultat'],
        ]}
        current={
          fane === 'resultat'
            ? resultat(valt?.id)
            : `${base}/kundar${valt ? `?vald=${valt.id}` : ''}`
        }
      />
      {fane === 'kundar' ? (
        <Kundar round={round} vald={valt?.id} follow={params.get('vis') === 'framdrift'} />
      ) : round.status === 'draft' ? (
        <section className="del">
          <h2>Resultat</h2>
          <p className="under">
            Runden er ikkje opna enno. Resultatet kjem her når dei første har svart.
          </p>
        </section>
      ) : (
        <DashboardRound
          key={round.id}
          round={round.id}
          clients={round.round_clients}
          client={valt?.client_id ?? ''}
          onClient={(client) =>
            replaceTo(resultat(round.round_clients.find((c) => c.client_id === client)?.id))
          }
        />
      )}
    </>
  );
}

/** What is looked up now and then, under the table: read first when it is opened. */
function Meir({
  title,
  start = false,
  children,
}: {
  title: string;
  start?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(start);
  return (
    <section className="del fold runde-meir">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <h2>{title}</h2>
        </summary>
        <div className="fold-innhald">{open && children}</div>
      </details>
    </section>
  );
}

/** Every client with what is to do, and under it how the answers come. */
function Kundar({
  round,
  vald,
  follow: following,
}: {
  round: Round;
  vald: string | undefined;
  /** An old address asked for «Framdrift». */
  follow: boolean;
}) {
  const versions = useVersions();
  const action = useAction();
  const { open } = useArbeid();
  const draft = round.status === 'draft';
  const progress = useQuery({ ...progressQuery(round.id), enabled: !draft });
  const answers = new Map((progress.data?.clients ?? []).map((p) => [p.round_client_id, p]));
  // What can be done with a client depends on its answers. Shown before they are known, the buttons moved away
  // under the pointer (14.12). Once shown the table stays: the first «Opne for svar» asks for them again.
  const [shown, setShown] = useState(false);
  if (!shown && !progress.isLoading) setShown(true);
  // From «Invitasjon» on another page: the panel opens over the line it is about.
  useAskedFor(
    (p) => {
      const job = JOBS[p.get('gjer')!];
      const rc = round.round_clients.find((c) => c.id === vald && c.status === 'open');
      if (job && rc) open(job(rc.id), document.querySelector('main h1') ?? document.body);
    },
    false,
    'gjer',
  );
  return (
    <>
      <ErrorMessage error={progress.error ?? action.error} />
      {round.round_clients.length === 0 ? (
        <p className="kort tom">
          Ingen kundar enno. Legg til den første med «Legg til kunde», og opne for svar etterpå.
        </p>
      ) : shown || !progress.isLoading ? (
        <RundeTabell round={round} progress={answers} vald={vald} />
      ) : (
        <p role="status">Hentar kundane og svara …</p>
      )}
      {draft && (
        <label className="runde-versjon del">
          Skjema for runden
          <select
            value={round.template_version_id ?? ''}
            disabled={action.isPending}
            onChange={(e) => {
              if (e.target.value)
                action.mutate(() =>
                  mutate(`/api/admin/rounds/${round.id}`, 'PATCH', {
                    template_version_id: e.target.value,
                  }),
                );
            }}
          >
            <option value="">Vel publisert versjon</option>
            {(versions.data ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {versionText(v, versions.data)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!draft && round.round_clients.length > 0 && (
        <Meir title="Framdrift" start={following}>
          <ProgressRound round={round} />
        </Meir>
      )}
      <Meir title="Hendingar i runden">
        <Logg title="Hendingar i runden" round={round.id} bare />
      </Meir>
    </>
  );
}

/** Progress for each round. A failed request must never become a count of zero. */
export function useAnswers(rounds: Round[]) {
  const open = rounds.filter((r) => r.status === 'open');
  const progress = useQueries({ queries: open.map((r) => progressQuery(r.id)) });
  return {
    counts: new Map(
      progress
        .flatMap((p) => p.data?.clients ?? [])
        .map((p) => [p.round_client_id, p.responses_total]),
    ),
    pending: new Set(open.filter((_, i) => progress[i]?.isLoading).map((r) => r.id)),
    errors: new Set(open.filter((_, i) => progress[i]?.isError).map((r) => r.id)),
    retry: () =>
      progress.forEach((p) => {
        if (p.isError) void p.refetch();
      }),
  };
}
