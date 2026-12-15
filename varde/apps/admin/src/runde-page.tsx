// The page of one round (2.17): everything about it in one place — «Framdrift», «Utsending»,
// «Resultat» and «Rapportar» — so the round is chosen once, by opening it, never again per section.
import { useState, type FormEvent } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { mutate } from './api.js';
import { DashboardRound } from './dashboard-page.js';
import { Icon } from './icons.js';
import { Logg } from './logg.js';
import { versionNo, versionText, versionTitle, type Client, type Round } from './models.js';
import { follow, goTo, replaceTo, useDraftGuard, useTitle } from './nav.js';
import { longDate, todayValue } from './overview.js';
import { progressQuery, ProgressRound } from './progress-page.js';
import { ErrorMessage, useAction, useClients, useRounds, useVersions } from './queries.js';
import { useToast } from './shell.js';
import { RoundReports } from './report-page.js';
import { RoundClientCard } from './round-client.js';
import { Faner, HoldButton } from './widgets.js';
import './dashboard.css';
import './kundar.css';

const TABS = [
  ['framdrift', 'Framdrift'],
  ['utsending', 'Utsending'],
  ['resultat', 'Resultat'],
  ['rapportar', 'Rapportar'],
] as const;
type Tab = (typeof TABS)[number][0];
export const ROUND_STATUS: Record<string, [string, string]> = {
  draft: ['Ikkje opna', 'chip'],
  open: ['Open', 'chip ok'],
  closed: ['Avslutta', 'chip warn'],
  archived: ['Arkivert', 'chip'],
};
const finished = (r: Round) => !['draft', 'open'].includes(r.status);
/** The view that matters most now: sending out before it opens, progress while open, results after. */
const firstTab = (r: Round): Tab =>
  r.status === 'draft' ? 'utsending' : r.status === 'open' ? 'framdrift' : 'resultat';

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

/**
 * The round's name with a pencil beside it (01.12): five rounds of one survey were all called
 * «Tilsettundersøkelse» and could not be told apart. The client reads the name in the report, so the
 * form says so; the version, the links and the answers stay as they are.
 */
function RundeNamn({ round, facts }: { round: Round; facts: string }) {
  const action = useAction();
  const toast = useToast();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(round.name);
  useDraftGuard(naming && name.trim() !== round.name);
  const id = `runde-namn-${round.id}`;
  const close = () => {
    setNaming(false);
    action.reset();
  };
  if (!naming)
    return (
      <div>
        <div className="runde-namn">
          <h1>{round.name}</h1>
          <button
            type="button"
            className="ikonknapp"
            aria-label={`Endre namn på ${round.name}`}
            title="Endre namn"
            onClick={() => {
              setName(round.name);
              setNaming(true);
            }}
          >
            <Icon name="blyant" small />
          </button>
        </div>
        <p>{facts}</p>
      </div>
    );
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = name.trim();
    action.mutate(() => mutate(`/api/admin/rounds/${round.id}/name`, 'PUT', { name: next }), {
      onSuccess: () => {
        toast(`Runden heiter no «${next}».`);
        close();
      },
    });
  };
  return (
    <form
      className="runde-namnskjema"
      aria-label={`Endre namn på ${round.name}`}
      noValidate
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !action.isPending) {
          e.preventDefault();
          close();
        }
      }}
    >
      <label htmlFor={id}>Namn på runden</label>
      <input
        id={id}
        className="input"
        value={name}
        readOnly={action.isPending}
        maxLength={200}
        autoFocus
        aria-describedby={`${id}-hint`}
        onChange={(e) => setName(e.target.value)}
      />
      <p id={`${id}-hint`}>
        Kunden ser namnet i rapporten. Skjema, lenkjer og svar blir ikkje rørte.
      </p>
      <ErrorMessage error={action.error} />
      <div className="runde-namn-knappar">
        <button
          type="submit"
          className="btn sm primary"
          disabled={action.isPending || !name.trim() || name.trim() === round.name}
        >
          Lagre namnet
        </button>
        <button type="button" className="btn sm" disabled={action.isPending} onClick={close}>
          Avbryt
        </button>
      </div>
    </form>
  );
}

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
  const fane: Tab = TABS.find(([k]) => k === tab)?.[0] ?? (round ? firstTab(round) : 'framdrift');
  const label = TABS.find(([k]) => k === fane)![1];
  useTitle(round ? `${label} · ${round.name}` : undefined);
  const back = (
    <a className="rom-tilbake" href="/admin/rounds" onClick={(e) => follow(e, '/admin/rounds')}>
      <Icon name="tilbake" small />
      Alle rundar
    </a>
  );
  if (!round)
    return (
      <div className="rom-topp">
        {back}
        <ErrorMessage error={rounds.error} />
        <p role="status">
          {rounds.data && !rounds.isFetching ? 'Runden finst ikkje.' : 'Hentar runden …'}
        </p>
      </div>
    );
  const version = versions.data?.find((v) => v.id === round.template_version_id);
  const [status, chip] = ROUND_STATUS[round.status] ?? ['Avslutta', 'chip'];
  const base = `/admin/rounds/${round.id}`;
  // Keep the round client across tabs. Only explicit tasks request a message.
  const params = new URLSearchParams(search);
  const target = rc ?? params.get('kunde') ?? params.get('vald');
  const valt = round.round_clients.find((c) => c.id === target);
  const keep = valt ? `?vald=${encodeURIComponent(valt.id)}` : '';
  const resultat = (c: string | undefined) => `${base}/resultat${c ? `?kunde=${c}` : ''}`;
  const href: Record<Tab, string> = {
    framdrift: `${base}/framdrift${keep}`,
    utsending: `${base}/utsending${keep}`,
    resultat: resultat(valt?.id),
    rapportar: `${base}/rapportar${valt?.released ? `/${valt.id}` : keep}`,
  };
  const n = round.round_clients.length;
  const facts = [
    version ? `Skjema: ${versionTitle(version)} · ${versionNo(version)}` : '',
    roundWhen(round),
    n ? `${n} ${n === 1 ? 'kunde' : 'kundar'}` : 'ingen kundar enno',
  ].filter(Boolean);
  return (
    <>
      <div className="rom-topp">
        {back}
        <div className="sidetittel">
          <RundeNamn round={round} facts={facts.join(' · ')} />
          <span className="handlingar">
            {round.type === 'post_seminar' && <span className="chip accent">Etter seminar</span>}
            <span className={chip}>{status}</span>
          </span>
        </div>
      </div>
      {target && !valt && (
        <p role="alert">Denne kunden er ikkje med i runden. Du ser alle kundane.</p>
      )}
      <Faner
        label="Runden"
        items={TABS.map(
          ([k, text]) =>
            [
              href[k],
              <>
                <Icon
                  small
                  name={
                    (
                      {
                        framdrift: 'flagg',
                        utsending: 'send',
                        resultat: 'graf',
                        rapportar: 'dok',
                      } as const
                    )[k]
                  }
                />
                {text}
              </>,
            ] as const,
        )}
        current={href[fane]}
      />
      {fane === 'framdrift' &&
        (round.status === 'draft' ? (
          <section className="del">
            <h2>Framdrift i {round.name}</h2>
            <p className="under">
              Runden er ikkje opna enno. Opne kundane under «Utsending», så kjem framdrifta her.
            </p>
            <div className="handlingar">
              <a
                className="btn primary"
                href={href.utsending}
                onClick={(e) => follow(e, href.utsending)}
              >
                Sjå utsending <Icon name="pil" small />
              </a>
              {round.template_version_id && (
                <a
                  className="btn"
                  target="_blank"
                  rel="noopener"
                  href={`/r?preview=${encodeURIComponent(round.template_version_id)}`}
                >
                  <Icon name="start" small />
                  Prøv skjema<span className="sr-only"> i ny fane</span>
                </a>
              )}
            </div>
          </section>
        ) : (
          <>
            {round.status === 'open' && (
              <details className="runde-avslutt">
                <summary>Sjå kva som skjer når du avsluttar runden</summary>
                <RoundEnd round={round} />
              </details>
            )}
            <ProgressRound round={round} />
          </>
        ))}
      {fane === 'utsending' && (
        <Utsending
          key={search}
          round={round}
          asked={valt?.id ?? null}
          task={
            params.get('oppgave') ??
            (params.get('tekst') === 'invitasjon'
              ? 'invitasjon'
              : params.has('kunde')
                ? 'paminn'
                : '')
          }
        />
      )}
      {fane === 'resultat' &&
        (round.status === 'draft' ? (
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
        ))}
      {fane === 'rapportar' && <RoundReports round={round} rc={rc} />}
    </>
  );
}

function AddClient({ round, clients }: { round: Round; clients: Client[] }) {
  const [selected, setSelected] = useState('');
  const action = useAction();
  const available = clients.filter(
    (c) => !c.archived_at && !round.round_clients.some((rc) => rc.client_id === c.id),
  );
  if (!available.length) return null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    action.mutate(
      () =>
        mutate(`/api/admin/rounds/${round.id}/clients`, 'POST', {
          client_id: form.get('client'),
          deadline: form.get('deadline'),
        }),
      { onSuccess: () => setSelected('') },
    );
  }
  return (
    <form className="knappar" onSubmit={submit} aria-label="Legg til kunde i runden">
      <label>
        Kunde{' '}
        <select
          required
          aria-label="Kunde"
          name="client"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Vel kunde</option>
          {available.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Frist <input required name="deadline" type="date" min={todayValue()} />
      </label>
      <button disabled={action.isPending}>Legg til kunde</button>
      <ErrorMessage error={action.error} />
    </form>
  );
}

/** Opening, deadlines, links, invitation and reminder per client; closing the whole round. */
function Utsending({ round, asked, task }: { round: Round; asked: string | null; task: string }) {
  const clients = useClients();
  const versions = useVersions();
  const action = useAction();
  // While the round is a draft, the form it asks is still a choice, and a round made by mistake
  // and left empty can go (wave B). Once it is opened, both are fixed.
  const draft = round.status === 'draft';
  const progress = useQuery({ ...progressQuery(round.id), enabled: round.status !== 'draft' });
  const done = finished(round);
  const [expanded, setExpanded] = useState(false);
  const group = !asked && !expanded && (task === 'opne' || task === 'invitasjon');
  const clientsToShow = !group
    ? round.round_clients
    : round.round_clients.filter((rc) =>
        task === 'opne'
          ? rc.status === 'draft'
          : rc.status === 'open' &&
            !rc.invitation_sent_at &&
            !rc.reminder_sent_at &&
            progress.data?.clients.some(
              (p) => p.round_client_id === rc.id && p.responses_total === 0,
            ),
      );
  // What a card offers depends on its answers («Ta ut av runden»), and the form below them on the list of
  // clients. Shown before both are known, the buttons moved away under the pointer (14.12). Once shown they
  // stay: the first «Opne» makes the round ask for its answers, and what is typed in the cards must not go.
  const [shown, setShown] = useState(false);
  const known = !progress.isLoading && (done || !clients.isLoading);
  if (!shown && known) setShown(true);
  if (!shown && !known)
    return (
      <section className="del runde" aria-label="Kundar i runden">
        <p role="status">Hentar kundane og svara …</p>
      </section>
    );
  return (
    <>
      <section className="del runde" aria-label="Kundar i runden">
        <div className="runde-topp">
          <h2>Kundar i runden</h2>
        </div>
        <p className="under">
          Opne for svar, set frist og hent invitasjon eller påminning. Varde sender ingenting sjølv:
          leiaren hos kunden sender teksten frå si eiga e-post eller i Teams.
        </p>
        {round.round_clients.length === 0 && (
          <p className="under">Ingen kundar enno. Legg til den første under.</p>
        )}
        {group && (
          <div className="handlingar">
            <span role="status">
              {task === 'opne' ? 'Ikkje opna' : 'Utan svar og sendemerke'} · {clientsToShow.length}
            </span>
            <button className="btn sm" onClick={() => setExpanded(true)}>
              Vis alle kundane
            </button>
          </div>
        )}
        {group && <ErrorMessage error={progress.error} />}
        <div className="kundekort-grid">
          {clientsToShow.map((rc) => (
            <RoundClientCard
              key={`${rc.id}-${asked === rc.id}-${task}`}
              rc={rc}
              round={round.id}
              progress={progress.data?.clients.find((p) => p.round_client_id === rc.id)}
              loading={progress.isLoading}
              reportReady={done && rc.released === true}
              asked={asked === rc.id}
              message={task === 'paminn' ? 'reminder' : task === 'invitasjon' ? 'invitation' : null}
            />
          ))}
        </div>
        {draft && (
          <label className="runde-versjon">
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
        {!done && <AddClient round={round} clients={clients.data ?? []} />}
        {draft && round.round_clients.length === 0 && (
          <HoldButton
            className="fare"
            label="Slett runden"
            hint="Hald inne knappen i over eitt sekund. Runden er tom og blir borte."
            disabled={action.isPending}
            onConfirm={() =>
              action.mutate(async () => {
                await mutate(`/api/admin/rounds/${round.id}`, 'DELETE');
                goTo('/admin/rounds');
              })
            }
          />
        )}
        {round.status === 'open' && <RoundEnd round={round} />}
        <ErrorMessage error={action.error ?? progress.error ?? clients.error} />
      </section>
      <Logg title="Hendingar i runden" round={round.id} />
    </>
  );
}

function RoundEnd({ round }: { round: Round }) {
  const action = useAction();
  const n = (s: string) => round.round_clients.filter((c) => c.status === s).length;
  return (
    <div className="runde-slutt">
      <p>
        <b>{round.name}</b> · {n('open')} opne · {n('draft')} ikkje opna
      </p>
      <p>
        Alle lenkjene sluttar å verke, også for dei som ikkje har svart. Resultata blir publiserte.
        Du kan ikkje opne runden att.
      </p>
      <HoldButton
        className="fare"
        label="Avslutt heile runden"
        hint="Hald inne knappen i over eitt sekund for å avslutte runden. Lenkjene sluttar då å verke."
        disabled={action.isPending}
        onConfirm={() => action.mutate(() => mutate(`/api/admin/rounds/${round.id}/close`))}
      />
      <ErrorMessage error={action.error} />
    </div>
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
