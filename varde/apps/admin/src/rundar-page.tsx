// «Rundar» (2.17): every round with its state, and the one wizard to start a new one. A round opens
// its own page with «Framdrift», «Utsending», «Resultat» and «Rapportar».
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Finn } from './rom-element.js';
import { Icon } from './icons.js';
import { LaunchForm } from './launch-form.js';
import { unsentReports, versionNo, versionTitle, type Round, type Version } from './models.js';
import { useFormSlot } from './form-draft.js';
import { useListPosition, useListState } from './list-state.js';
import { follow, goTo, mayLeave, replaceTo, useAskedFor } from './nav.js';
import { flatNorsk } from './norsk.js';
import { ErrorMessage, useClients, useRounds, useVersions } from './queries.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import { ROUND_STATUS, roundWhen, useAnswers } from './runde-page.js';
import './bibliotek.css';

function RundeRad({
  round,
  version,
  answers,
}: {
  round: Round;
  version: Version | undefined;
  answers: ReturnType<typeof useAnswers>;
}) {
  const to = `/admin/rounds/${round.id}`;
  const [status, chip] = ROUND_STATUS[round.status] ?? ['Avslutta', 'chip'];
  const n = round.round_clients.length;
  const open = round.status === 'open';
  const known = round.round_clients.filter((rc) => rc.status !== 'draft');
  const svar = known.every((rc) => answers.counts.has(rc.id))
    ? known.reduce((s, rc) => s + answers.counts.get(rc.id)!, 0)
    : null;
  const ready = svar !== null && !answers.pending.has(round.id) && !answers.errors.has(round.id);
  const reached = known.filter((rc) => (answers.counts.get(rc.id) ?? 0) > 0).length;
  const deadline = open && nextDeadline(round);
  const unsent = unsentReports(round).length;
  const facts = [
    version ? `${versionTitle(version)} · ${versionNo(version)}` : '',
    `${n} ${n === 1 ? 'kunde' : 'kundar'}`,
    roundWhen(round),
  ].filter(Boolean);
  return (
    <a className="rad-lenkje" href={to} onClick={(e) => follow(e, to)}>
      <span className="rad-profil">
        <span className="rad-symbol" data-farge={round.status} aria-hidden="true">
          <Icon name={open ? 'flagg' : round.status === 'draft' ? 'blyant' : 'hake'} />
        </span>
        <span className="rad-hovud">
          <b>{round.name}</b>
          <small>{facts.join(' · ')}</small>
          {open && ready && n > 0 && (
            <span className="rundar-spor">
              <span className="svar-stolpe" aria-hidden="true">
                <i style={{ transform: `scaleX(${reached / n})` }} />
              </span>
              <small>
                {reached} av {n} {n === 1 ? 'kunde' : 'kundar'} med svar
              </small>
            </span>
          )}
        </span>
      </span>
      <span className="rad-tal">
        {deadline && (
          <small className="rundar-frist">
            <Icon name="kalender" small />
            {deadlineText(deadline)}
          </small>
        )}
        {round.status === 'open' && (
          <small>
            {answers.pending.has(round.id)
              ? 'Hentar svar …'
              : answers.errors.has(round.id) || svar === null
                ? 'Svar ikkje tilgjengelege'
                : `${svar} svar`}
          </small>
        )}
        {unsent > 0 && (
          <small data-usende>
            {unsent === 1 ? '1 rapport ikkje send' : `${unsent} rapportar ikkje sende`}
          </small>
        )}
        {round.type === 'post_seminar' && <span className="chip accent">Etter seminar</span>}
        <span className={chip}>{status}</span>
      </span>
      <span className="rad-gaa" aria-hidden="true">
        <Icon name="chev" small />
      </span>
    </a>
  );
}

export function RundarPage() {
  const rounds = useRounds(),
    clients = useClients(),
    versions = useVersions();
  const queries = useQueryClient();
  // «Start ein runde med v3» (the workshop) and «Start ein runde» («I dag») open the wizard.
  const [params, setParams] = useState(() => new URLSearchParams(window.location.search));
  const asked = params.get('ny');
  // From «Opplegg» (2.32): the clients, the survey and the name are known.
  const asks = params.get('kundar');
  const newest = (key: string | null) =>
    [...(versions.data ?? [])]
      .filter((v) => key !== null && v.template.key === key)
      .sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0))[0]?.id;
  const slot = useFormSlot('round');
  // Asked for while the list is on the screen; a wizard somebody is filling in stays as it is.
  useAskedFor((p) => {
    if (making) return;
    setParams(p);
    setMaking(true);
  }, true);
  useListPosition(!!rounds.data);
  const [making, setMaking] = useState(asked !== null);
  // The wizard waits once, for the version that was just published. Later fetches leave it standing.
  const [fresh, setFresh] = useState(asked === null);
  if (!fresh && !versions.isFetching) setFresh(true);
  const list = rounds.data ?? [];
  const answers = useAnswers(list);
  const versionOf = (r: Round) => versions.data?.find((v) => v.id === r.template_version_id);
  const [filter, setFilter] = useListState('round-search', '');
  const term = flatNorsk(filter.trim());
  const visible = term
    ? list.filter((r) => {
        const version = versionOf(r);
        return [
          r.name,
          version ? versionTitle(version) : '',
          ...r.round_clients.map((c) => c.client.name),
        ].some((s) => flatNorsk(s).includes(term));
      })
    : list;
  const active = visible.filter((r) => ['draft', 'open'].includes(r.status));
  const done = visible.filter((r) => !['draft', 'open'].includes(r.status));
  const group = (title: string, items: Round[], empty: string) => (
    <section className="del rad-liste rundar-liste" aria-label={title}>
      <h2>{title}</h2>
      {rounds.data && items.length === 0 && (
        <p className="under">{term ? 'Ingen treff.' : empty}</p>
      )}
      <ul>
        {items.map((r) => (
          <li key={r.id}>
            <RundeRad round={r} version={versionOf(r)} answers={answers} />
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <>
      {answers.errors.size > 0 && (
        <p role="alert">
          Fekk ikkje henta svara.{' '}
          <button type="button" className="linkbtn" onClick={answers.retry}>
            Prøv igjen
          </button>
        </p>
      )}
      <div className="bib-topp">
        <div className="rundar-sok">
          <Finn>
            <input
              className="input"
              type="search"
              placeholder="Søk etter runde, skjema eller kunde"
              aria-label="Søk etter runde, skjema eller kunde"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </Finn>
          <p className="bib-tal" role="status">
            {rounds.data
              ? term
                ? `${visible.length} av ${list.length}`
                : `${list.length} ${list.length === 1 ? 'runde' : 'rundar'}`
              : 'Hentar rundar …'}
          </p>
        </div>
        {!making && (
          <button type="button" className="btn primary" onClick={() => setMaking(true)}>
            <Icon name="pluss" small />
            {slot.has() ? 'Hald fram med runden' : 'Start ein runde'}
          </button>
        )}
      </div>
      <ErrorMessage error={rounds.error ?? clients.error ?? versions.error} />
      {making && clients.data && versions.data && fresh && (
        <div className="rom-ny">
          <LaunchForm
            clients={clients.data}
            versions={versions.data}
            version={asked && asked !== '1' ? asked : newest(params.get('skjema'))}
            preset={
              asks
                ? { clients: asks.split(','), name: (params.get('namn') ?? '').slice(0, 200) }
                : undefined
            }
            onCreated={(id) => {
              void queries
                .invalidateQueries({ queryKey: ['rounds'] })
                .then(() => goTo(`/admin/rounds/${id}/utsending`));
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (mayLeave()) {
                // The filled-in wizard has no draft of its own; the one kept here is of another round.
                if (!asks) slot.discard();
                flushSync(() => setMaking(false));
                // The address asks for the wizard no more, so «Ny runde» in the search opens it again.
                if (asked !== null) replaceTo('/admin/rounds');
              }
            }}
          >
            Avbryt
          </button>
        </div>
      )}
      {group('Opne og nye', active, 'Ingen rundar er opne no.')}
      {group('Avslutta', done, 'Ingen avslutta rundar enno.')}
    </>
  );
}
