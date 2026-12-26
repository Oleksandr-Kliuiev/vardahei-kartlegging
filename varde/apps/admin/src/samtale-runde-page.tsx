// The page of one round of conversations (10.11), laid out as a round of surveys (2.36): «Kundar» to find the
// client at the table and start or go on, «Resultat» across its finished conversations; the name, the end of the
// round and its deletion at the top. A finished conversation shows its points, or with «Ord» how many points must
// be followed up, in the portal's words (2.28).
import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { Tilstand } from './kunde-samtalar.js';
import { follow, goTo, useTitle } from './nav.js';
import { byNorsk, kortDag } from './norsk.js';
import { ErrorMessage, useClients } from './queries.js';
import { RundeTopp, UtanRunde } from './runde-topp.js';
import { LeggTilKundar } from './samtale-dialogar.js';
import { Fordeling } from './samtale-felt.js';
import {
  framdrift,
  type InterviewRow,
  peopleText,
  rated,
  type RoundSummary,
  type RoundView,
  type Status,
  useInterviewRound,
  useInterviewRounds,
} from './samtale-models.js';
import { OversiktPage } from './samtale-oversikt.js';
import { useVurdering } from './samtale-sprak.js';
import { Dialog, StartSamtale } from './samtale-start.js';
import { talText } from './samtale-tal.js';
import { useToast } from './shell.js';
import { Faner, HoldButton, Seg, useModal } from './widgets.js';
import './samtale.css';

const TABS = [
  ['kundar', 'Kundar'],
  ['oversikt', 'Resultat'],
] as const;
type Tab = (typeof TABS)[number][0];

/** Going on first (the one you came back for), then not started by name, then finished, newest first. */
const ORDER: Record<Status, number> = { in_progress: 0, planned: 1, done: 2 };
const sorted = (rows: readonly InterviewRow[]) =>
  [...rows].sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      (a.status === 'planned'
        ? byNorsk(a.client.name, b.client.name)
        : a.status === 'done'
          ? (b.done_at ?? '').localeCompare(a.done_at ?? '')
          : b.updated_at.localeCompare(a.updated_at)),
  );

/** Where a round of conversations lies in the API, and where its page is. */
const api = (id: string) => `/api/admin/interview-rounds/${id}`;
const side = (id: string) => `/admin/samtalar/runde/${id}`;

export function SamtaleRundePage({
  id,
  tab,
  search,
}: {
  id: string;
  tab: string | undefined;
  search: string;
}) {
  const queries = useQueryClient();
  const rounds = useInterviewRounds();
  const clients = useClients();
  const summary = rounds.data?.find((r) => r.id === id);
  // Read only while the round is in the list: a round just deleted is not asked for again (a 404).
  const view = useInterviewRound(summary ? id : undefined);
  const fane: Tab = TABS.find(([k]) => k === tab)?.[0] ?? 'kundar';
  const label = TABS.find(([k]) => k === fane)![1];
  const [asked, ask] = useState<null | 'legg-til' | 'avslutt' | 'slett'>(null);
  const opener = useRef<HTMLElement | null>(null);
  useModal(asked === 'legg-til', opener, '.sm-runde > :not(.sm-skuff, .sm-slor)');
  useTitle(summary ? `${label} · ${summary.name}` : undefined);
  if (!summary)
    return <UtanRunde error={rounds.error} gone={!!rounds.data && !rounds.isFetching} />;
  const refresh = () => void queries.invalidateQueries({ queryKey: ['samtalar'] });
  const add = () => {
    opener.current = document.activeElement as HTMLElement | null;
    ask('legg-til');
  };
  const guide = view.data?.guide;
  const open = summary.status === 'open';
  const known = new Set((view.data?.interviews ?? []).map((r) => r.client.id));
  const left = summary.counts.total - summary.counts.done;
  return (
    <div className="sm-runde">
      <RundeTopp
        round={summary}
        facts={[
          `${summary.guide.title} · ${summary.guide.label}`,
          guide && `${guide.question_count} spørsmål`,
          framdrift(summary.counts),
        ]}
        url={api(summary.id)}
        hint="Kunden ser namnet i referatet. Samtalane blir ikkje rørte."
        onSaved={refresh}
        chips={!open && <span className="chip">Avslutta</span>}
        more={(close) => (
          <button
            type="button"
            className="btn fare"
            onClick={() => {
              close();
              ask('slett');
            }}
          >
            <Icon name="slett" small />
            Slett runden
          </button>
        )}
      >
        {open && (
          <button type="button" className="btn" disabled={!view.data} onClick={add}>
            <Icon name="pluss" small />
            Legg til kundar
          </button>
        )}
        {open ? (
          <button
            type="button"
            // Every conversation is held: to end the round is what is left to do.
            className={summary.counts.total && !left ? 'btn primary' : 'btn'}
            onClick={() => ask('avslutt')}
          >
            Avslutt runden
          </button>
        ) : (
          <OpneAtt round={summary} onDone={refresh} />
        )}
      </RundeTopp>
      <Faner
        label="Runden"
        items={TABS.map(([k, text]) => [`${side(summary.id)}/${k}`, text] as const)}
        current={`${side(summary.id)}/${fane}`}
      />
      {fane === 'kundar' ? (
        <Kundar
          key={summary.id}
          summary={summary}
          view={view.data}
          error={view.error}
          onAdd={add}
        />
      ) : (
        <OversiktPage round={summary.id} search={search} />
      )}
      {asked === 'legg-til' && view.data && (
        <LeggTilKundar
          round={summary}
          clients={(clients.data ?? []).filter((c) => !c.archived_at && !known.has(c.id))}
          onClose={() => ask(null)}
          onDone={() => {
            ask(null);
            refresh();
          }}
        />
      )}
      {asked === 'avslutt' && (
        <Avslutt round={summary} onClose={() => ask(null)} onDone={refresh} />
      )}
      {asked === 'slett' && <SlettRunde round={summary} onClose={() => ask(null)} />}
    </div>
  );
}

type Filter = 'alle' | Status;

/** The clients of the round: found by name, filtered by state, each with the one thing to do next. */
function Kundar({
  summary,
  view,
  error,
  onAdd,
}: {
  summary: RoundSummary;
  view: RoundView | undefined;
  error: Error | null;
  /** More clients for the round. */
  onAdd: () => void;
}) {
  const queries = useQueryClient();
  const key = ['work', 'interview-list', summary.id];
  const last = queries.getQueryData<{ find: string; filter: Filter }>(key);
  const [find, setFind] = useState(last?.find ?? '');
  const [filter, setFilter] = useState<Filter>(last?.filter ?? 'alle');
  const remember = (next: string, status: Filter) => {
    setFind(next);
    setFilter(status);
    queries.setQueryData(key, { find: next, filter: status });
  };
  const [panel, setPanel] = useState<null | InterviewRow | { slett: InterviewRow }>(null);
  const me = queries.getQueryData<{ name: string | null }>(['session'])?.name ?? null;
  const v = useVurdering();
  const rows = useMemo(() => sorted(view?.interviews ?? []), [view]);
  const isOpen = summary.status === 'open';
  const total = view?.guide.question_count ?? 0;
  const words = find.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (filter === 'alle' || r.status === filter) &&
      (!words || r.client.name.toLowerCase().includes(words)),
  );
  const count = (s: Status) => rows.filter((r) => r.status === s).length;
  const refresh = () => void queries.invalidateQueries({ queryKey: ['samtalar'] });

  const row = (r: InterviewRow) => {
    // A finished conversation opens on its summary: after the meeting that is what is wanted, not
    // question 1 behind locked fields.
    const position = queries.getQueryData<{ index: number }>(['work', 'interview', r.id]);
    const to =
      r.status === 'done' ? `/admin/samtalar/${r.id}/oppsummering` : `/admin/samtalar/${r.id}`;
    const meta =
      r.status === 'planned'
        ? ''
        : [
            total
              ? `${rated(r.counts)} av ${total} vurderte${r.status === 'done' && r.counts.none ? ' · førebels' : ''}`
              : '',
            // «Ord» has no points column: the words stand under the name.
            r.status === 'done' && !v.poeng ? talText(r.counts, r.score, false, v.ordsett) : '',
            peopleText(r.interviewees),
          ]
            .filter(Boolean)
            .join(' · ');
    return (
      <li key={r.id} className="sm-kunderad">
        <span className="sm-rundnamn">
          <b>{r.client.name}</b>
          {meta && <span>{meta}</span>}
        </span>
        <span className="sm-kunderad-status">
          <Tilstand status={r.status} />
        </span>
        <span className="sm-kunderad-fordeling">
          {r.status !== 'planned' && <Fordeling counts={r.counts} label={r.client.name} />}
        </span>
        <span className="sm-kunderad-dato tnum">
          {r.held_on && (
            <>
              <span className="sr-only">Dato </span>
              {kortDag(r.held_on)}
            </>
          )}
        </span>
        <span className="sm-kunderad-poeng tnum">
          {r.status === 'done' && v.poeng && r.score !== null && (
            <>
              <span className="sr-only">Poeng </span>
              <b>{r.score}</b>
              <span className="sr-only"> av 100</span>
            </>
          )}
        </span>
        <span className="sm-kunderad-gjer">
          {r.status === 'planned' ? (
            // A closed round takes no new conversation, so the press is not offered either.
            <button type="button" className="btn sm" disabled={!isOpen} onClick={() => setPanel(r)}>
              Start samtale
            </button>
          ) : (
            <a
              className={r.status === 'in_progress' ? 'btn sm primary' : 'btn sm'}
              href={to}
              onClick={(e) => follow(e, to)}
            >
              {r.status === 'in_progress'
                ? position && total
                  ? `Hald fram med spørsmål ${position.index + 1} av ${total}`
                  : 'Hald fram'
                : 'Opne'}
            </a>
          )}
          <button
            type="button"
            className="ikonknapp sm-slett"
            aria-label={`Slett samtalen med ${r.client.name}`}
            title="Slett samtalen"
            onClick={() => setPanel({ slett: r })}
          >
            <Icon name="slett" small />
          </button>
        </span>
      </li>
    );
  };

  return (
    <div className="sm-rundeside">
      <ErrorMessage error={error} />
      {!isOpen && (
        <p className="under" role="status">
          Runden er avslutta. Du kan ikkje starte nye samtalar eller leggje til kundar før du opnar
          han att.
        </p>
      )}
      {view && rows.length > 0 && (
        <div className="sm-verktoy">
          <Seg
            label="Status"
            value={filter}
            options={[
              ['alle', `Alle ${rows.length}`],
              ['in_progress', `Pågår ${count('in_progress')}`],
              ['planned', `Ikkje starta ${count('planned')}`],
              ['done', `Fullførte ${count('done')}`],
            ]}
            onChange={(v) => remember(find, v)}
          />
          <label className="sm-finn">
            <span className="sr-only">Finn kunde</span>
            <Icon name="sok" small />
            <input
              className="input"
              type="search"
              value={find}
              placeholder="Finn kunde"
              onChange={(e) => remember(e.target.value, filter)}
            />
          </label>
        </div>
      )}
      {view && rows.length > 0 && (
        <section className="kort sm-gruppekort" aria-label="Kundane i runden">
          <div className="sm-kunderad sm-kunderad-hovud" aria-hidden="true">
            <span>Kunde</span>
            <span>Status</span>
            <span>Fordeling</span>
            <span>Dato</span>
            <span>{v.poeng ? 'Poeng' : ''}</span>
            <span />
          </div>
          {shown.length ? (
            <ul className="sm-rundliste">{shown.map(row)}</ul>
          ) : (
            <p className="muted sm-ingen-treff" role="status">
              {words
                ? `Ingen kundar i runden passar til «${find.trim()}».`
                : 'Ingen kundar med denne statusen.'}
            </p>
          )}
        </section>
      )}
      {view && !rows.length && (
        <section className="kort sm-gruppekort">
          <div className="kort-innhald sm-tomt">
            <h2>Ingen kundar i runden enno</h2>
            {isOpen ? (
              <>
                <p>Legg til kundane de skal snakke med.</p>
                <button type="button" className="btn primary" onClick={onAdd}>
                  <Icon name="pluss" small />
                  Legg til kundar
                </button>
              </>
            ) : (
              <p>Runden er avslutta, så du kan ikkje leggje til fleire.</p>
            )}
          </div>
        </section>
      )}
      {!view && !error && <p role="status">Hentar kundane i runden …</p>}
      {panel && 'slett' in panel && (
        <SlettSamtale
          row={panel.slett}
          onClose={() => setPanel(null)}
          onDone={() => {
            setPanel(null);
            refresh();
          }}
        />
      )}
      {panel && !('slett' in panel) && (
        <StartSamtale
          row={panel}
          guide={view?.guide ?? null}
          names={rows.flatMap((r) => r.interviewers ?? [])}
          me={me}
          onClose={() => setPanel(null)}
          onDone={() => {
            setPanel(null);
            refresh();
            goTo(`/admin/samtalar/${panel.id}`);
          }}
        />
      )}
    </div>
  );
}

/**
 * Deleting one conversation (10.11): a client taken off the round, or a conversation held on the wrong
 * client or for practice. Nothing written in a planned one, so a plain press does it; once anything is
 * written the press has to be held, and the page says what goes with it.
 */
function SlettSamtale({
  row,
  onClose,
  onDone,
}: {
  row: InterviewRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const planned = row.status === 'planned';
  const remove = () => {
    setBusy(true);
    setError(null);
    mutate(`/api/admin/interviews/${row.id}`, 'DELETE')
      .then(() => {
        toast(
          planned
            ? `${row.client.name} er teken ut av runden.`
            : `Samtalen med ${row.client.name} er sletta.`,
        );
        onDone();
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err : new Error('Noko gjekk gale.'));
        setBusy(false);
      });
  };
  return (
    <Dialog
      title={`Slett samtalen med ${row.client.name}?`}
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => e.preventDefault()}
      footer={
        <div className="sm-dlg-knappar">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Avbryt
          </button>
          {planned ? (
            <button type="button" className="btn fare" disabled={busy} onClick={remove}>
              <Icon name="slett" small />
              Slett samtalen
            </button>
          ) : (
            <HoldButton
              className="fare"
              label="Slett samtalen"
              hint="Hald inne knappen i over eitt sekund. Alt som er skrive i samtalen blir borte."
              disabled={busy}
              onConfirm={remove}
            />
          )}
        </div>
      }
    >
      <p className="sm-dlg-tekst">
        {planned
          ? 'Samtalen er ikkje starta, så det er ingenting skrive i han. Kunden blir teken ut av runden, og du kan leggje han til att seinare.'
          : `${row.status === 'done' ? 'Samtalen er fullført.' : 'Samtalen er i gang.'} Svara, vurderingane, tiltaka, notata og referatet blir sletta for godt, og samtalen forsvinn frå oversikta og kundesida. Ein rapport kunden alt har fått, blir ståande som han er. Det kan ikkje angrast.`}
      </p>
      <ErrorMessage error={error} />
    </Dialog>
  );
}

/** One request at a time from a button or a dialog, with what went wrong. */
function useSend() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const send = async (work: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      done();
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Noko gjekk gale.'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send };
}

/** A round of conversations that is over can go on: ending it deletes nothing. */
function OpneAtt({ round, onDone }: { round: RoundSummary; onDone: () => void }) {
  const { busy, error, send } = useSend();
  const toast = useToast();
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={() =>
          void send(
            () => mutate(`${api(round.id)}/reopen`, 'POST'),
            () => {
              toast('Runden er open att.');
              onDone();
            },
          )
        }
      >
        Opne runden att
      </button>
      <ErrorMessage error={error} />
    </>
  );
}

/** The end of the round, and what is left in it. It can be opened again. */
function Avslutt({
  round,
  onClose,
  onDone,
}: {
  round: RoundSummary;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, send } = useSend();
  const toast = useToast();
  const c = round.counts;
  const left = c.total - c.done;
  return (
    <Dialog
      title={`Avslutt «${round.name}»?`}
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        void send(
          () => mutate(`${api(round.id)}/close`, 'POST'),
          () => {
            toast('Runden er avslutta.');
            onDone();
            onClose();
          },
        );
      }}
      footer={
        <div className="sm-dlg-knappar">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Avbryt
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            Avslutt runden
          </button>
        </div>
      }
    >
      <p className="sm-dlg-tekst">
        {left > 0 &&
          `${left} av ${c.total} ${c.total === 1 ? 'samtale er ikkje fullført' : 'samtalar er ikkje fullførte'}: ${c.in_progress} i gang, ${c.planned} ikkje starta. `}
        Du kan korkje leggje til kundar eller starte nye samtalar. Samtalar som er i gang, gjer du
        ferdig som før, og ingenting blir sletta. Du kan opne runden att når som helst.
      </p>
      <ErrorMessage error={error} />
    </Dialog>
  );
}

/** The round and every conversation in it, for good: the press has to be held. */
function SlettRunde({ round, onClose }: { round: RoundSummary; onClose: () => void }) {
  const queries = useQueryClient();
  const { busy, error, send } = useSend();
  const c = round.counts;
  // Nobody has sat down in it yet.
  const untouched = c.done === 0 && c.in_progress === 0;
  const written = [
    c.done ? `${c.done} fullførte` : '',
    c.in_progress ? `${c.in_progress} i gang` : '',
  ]
    .filter(Boolean)
    .join(' og ');
  return (
    <Dialog
      title={`Slett «${round.name}»?`}
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => e.preventDefault()}
      footer={
        <div className="sm-dlg-knappar">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Avbryt
          </button>
          <HoldButton
            className="fare"
            label="Slett runden"
            hint={
              untouched
                ? 'Hald inne knappen i over eitt sekund. Runden er tom og blir borte.'
                : 'Hald inne knappen i over eitt sekund. Runden og alle samtalane i han blir borte.'
            }
            disabled={busy}
            onConfirm={() =>
              void send(
                () => mutate(api(round.id), 'DELETE'),
                () => {
                  // Out of the list at once: a refetch alone would ask the server for the round that is gone
                  // and answer itself with a 404 on the way to the page without it.
                  queries.setQueryData<RoundSummary[]>(['samtalar', 'rounds'], (old) =>
                    (old ?? []).filter((r) => r.id !== round.id),
                  );
                  queries.removeQueries({ queryKey: ['samtalar', 'round', round.id] });
                  goTo('/admin/rounds?slag=samtalar');
                  void queries.invalidateQueries({ queryKey: ['samtalar'] });
                },
              )
            }
          />
        </div>
      }
    >
      <p className="sm-dlg-tekst">
        {!c.total
          ? 'Runden er tom og blir borte. Det kan ikkje angrast.'
          : untouched
            ? `Ingen har sett seg ned i runden enno, så runden og ${
                c.total === 1 ? 'den planlagde samtalen' : `dei ${c.total} planlagde samtalane`
              } blir borte for godt. Det kan ikkje angrast.`
            : `Runden og ${
                c.total === 1 ? 'samtalen' : `alle dei ${c.total} samtalane`
              } i han blir sletta for godt, også det som er skrive: ${written}. Svar, referat og tala i oversikta forsvinn òg. Det kan ikkje angrast. Vil du berre rydde, avslutt runden i staden.`}
      </p>
      <ErrorMessage error={error} />
    </Dialog>
  );
}
