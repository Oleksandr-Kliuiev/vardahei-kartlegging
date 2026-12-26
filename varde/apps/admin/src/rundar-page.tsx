// «Rundar» (2.17; one list since 2.36, the portal concept of 23.12): surveys sent out and conversations held, open
// first, each with how far it has come, and the way to a new one of either kind. A round opens its own page.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useFormSlot } from './form-draft.js';
import { Icon, type IconName } from './icons.js';
import { LaunchForm } from './launch-form.js';
import { useListPosition, useListState } from './list-state.js';
import { type Round, unsentReports, type Version, versionNo, versionTitle } from './models.js';
import { follow, goTo, mayLeave, replaceTo, useAskedFor, useTitle } from './nav.js';
import { flatNorsk } from './norsk.js';
import { Sti } from './opne-rundar.js';
import { ErrorMessage, useClients, useRounds, useVersions } from './queries.js';
import { Finn } from './rom-element.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import { roundWhen, useAnswers } from './runde-page.js';
import { NyRunde } from './samtale-dialogar.js';
import {
  framdrift,
  longDate,
  type RoundSummary,
  useGuides,
  useInterviewRounds,
} from './samtale-models.js';
import { useNew } from './shell.js';
import { Seg, useModal } from './widgets.js';
import './bibliotek.css';
import './kundar.css';
import './rundar.css';
import './samtale.css';

type Slag = 'alle' | 'undersokingar' | 'samtalar';
const SLAG: readonly (readonly [Slag, string])[] = [
  ['alle', 'Alle'],
  ['undersokingar', 'Undersøkingar'],
  ['samtalar', 'Samtalar'],
];
const slagOf = (params: URLSearchParams): Slag =>
  SLAG.find(([k]) => k === params.get('slag'))?.[0] ?? 'alle';
const addressOf = (slag: Slag) => `/admin/rounds${slag === 'alle' ? '' : `?slag=${slag}`}`;
/** So many can be read at a glance; the search over everything finds a round too. */
const FEW = 7;
const kundar = (n: number) => `${n} ${n === 1 ? 'kunde' : 'kundar'}`;

/** One round of either kind, as the list shows it. */
interface Rad {
  key: string;
  to: string;
  icon: IconName;
  name: string;
  facts: string[];
  going: boolean;
  /** How far an open round has come; null while that is not known. */
  part?: number | null;
  note?: string;
  chip?: string;
  /** By this it stands among the others, newest first. */
  at: string;
  /** What the search looks through. */
  words: string[];
}

function undersoking(
  r: Round,
  version: Version | undefined,
  answers: ReturnType<typeof useAnswers>,
): Rad {
  const n = r.round_clients.length;
  const open = r.status === 'open';
  const known = r.round_clients.filter((rc) => rc.status !== 'draft');
  // A failed request is never a count of zero.
  const counted =
    open &&
    !answers.pending.has(r.id) &&
    !answers.errors.has(r.id) &&
    known.every((rc) => answers.counts.has(rc.id));
  const reached = known.filter((rc) => (answers.counts.get(rc.id) ?? 0) > 0).length;
  const deadline = open && nextDeadline(r);
  const unsent = unsentReports(r).length;
  const survey = version ? `${versionTitle(version)} · ${versionNo(version)}` : '';
  return {
    key: r.id,
    to: `/admin/rounds/${r.id}`,
    icon: 'flagg',
    name: r.name,
    facts: [
      r.type === 'post_seminar' ? 'Undersøking etter seminar' : 'Undersøking',
      survey,
      counted && n ? `${reached} av ${kundar(n)} med svar` : kundar(n),
      open && answers.errors.has(r.id) ? 'svara er ikkje henta' : '',
      deadline ? deadlineText(deadline) : roundWhen(r),
    ].filter(Boolean),
    going: open || r.status === 'draft',
    ...(open ? { part: counted && n ? reached / n : null } : {}),
    ...(r.status === 'draft' ? { chip: 'Ikkje opna' } : {}),
    ...(unsent
      ? { note: unsent === 1 ? '1 rapport er ikkje send' : `${unsent} rapportar er ikkje sende` }
      : {}),
    at: (open || r.status === 'draft' ? null : r.closed_at) ?? r.created_at ?? '',
    words: [r.name, survey, ...r.round_clients.map((c) => c.client.name)],
  };
}
function samtalar(r: RoundSummary): Rad {
  const open = r.status === 'open';
  const c = r.counts;
  return {
    key: r.id,
    to: `/admin/samtalar/runde/${r.id}`,
    icon: 'prat',
    name: r.name,
    facts: [
      'Samtalar',
      kundar(c.total),
      framdrift(c),
      open ? '' : `oppretta ${longDate(r.created_at)}`,
    ].filter(Boolean),
    going: open,
    ...(open ? { part: c.total ? c.done / c.total : 0 } : {}),
    at: r.created_at,
    words: [r.name, r.guide.title],
  };
}

function RundeRad({ r }: { r: Rad }) {
  return (
    <a className="rad-lenkje runde-rad" href={r.to} onClick={(e) => follow(e, r.to)}>
      <span className="ting-ikon" aria-hidden="true">
        <Icon name={r.icon} small />
      </span>
      <span className="rad-hovud">
        <b>{r.name}</b>
        <small>{r.facts.join(' · ')}</small>
      </span>
      {(r.part != null || r.note || r.chip) && (
        <span className="runde-rad-ende">
          {r.note && <small data-usende>{r.note}</small>}
          {r.chip && <span className="chip">{r.chip}</span>}
          {r.part != null && <Sti part={r.part} />}
        </span>
      )}
      <span className="rad-gaa" aria-hidden="true">
        <Icon name="chev" small />
      </span>
    </a>
  );
}

export function RundarPage({ search = window.location.search }: { search?: string }) {
  useTitle('Rundar');
  const rounds = useRounds(),
    talks = useInterviewRounds(),
    guides = useGuides(),
    clients = useClients(),
    versions = useVersions();
  const queries = useQueryClient();
  const makeNew = useNew();
  // «Start ein runde med v3» (the workshop), «Nytt» and the search ask for a new round in the address.
  const [params, setParams] = useState(() => new URLSearchParams(window.location.search));
  const slag = slagOf(new URLSearchParams(search));
  const asked = params.get('ny');
  // From «Opplegg» (2.32): the clients, the survey and the name are known.
  const asks = params.get('kundar');
  const newest = (key: string | null) =>
    [...(versions.data ?? [])]
      .filter((v) => key !== null && v.template.key === key)
      .sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0))[0]?.id;
  const slot = useFormSlot('round');
  const [making, setMaking] = useState<'undersoking' | 'samtale' | null>(
    asked === null ? null : slag === 'samtalar' ? 'samtale' : 'undersoking',
  );
  // Asked for while the list is on the screen; a wizard somebody is filling in stays as it is.
  useAskedFor((p) => {
    if (making) return;
    setParams(p);
    setMaking(slagOf(p) === 'samtalar' ? 'samtale' : 'undersoking');
  }, true);
  const ready = !!rounds.data && Array.isArray(talks.data);
  useListPosition(ready);
  // The wizard waits once, for the version that was just published. Later fetches leave it standing.
  const [fresh, setFresh] = useState(asked === null);
  if (!fresh && !versions.isFetching && !guides.isFetching) setFresh(true);
  const answers = useAnswers(rounds.data ?? []);
  const [filter, setFilter] = useListState('round-search', '');
  const term = flatNorsk(filter.trim());
  const every: Rad[] = [
    ...(slag === 'samtalar'
      ? []
      : (rounds.data ?? []).map((r) =>
          undersoking(
            r,
            versions.data?.find((v) => v.id === r.template_version_id),
            answers,
          ),
        )),
    ...(slag === 'undersokingar'
      ? []
      : (Array.isArray(talks.data) ? talks.data : []).map(samtalar)),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const list = term ? every.filter((r) => r.words.some((w) => flatNorsk(w).includes(term))) : every;
  const noGuide = Array.isArray(guides.data) && guides.data.length === 0;
  const opener = useRef<HTMLElement | null>(null);
  const talking = making === 'samtale' && fresh && !!guides.data?.length && !!clients.data;
  const add = useRef<HTMLButtonElement>(null);
  // Asked for in the address, nothing was pressed: the focus goes to the button that does the same.
  if (talking) opener.current ??= add.current;
  useModal(talking, opener, '.rundar > :not(.sm-skuff, .sm-slor)');
  /** The address asks for the form no more, so «Ny runde» in the search opens it again. */
  const stop = () => {
    flushSync(() => setMaking(null));
    if (asked !== null) replaceTo(addressOf(slag));
  };
  const start = () => {
    opener.current = document.activeElement as HTMLElement | null;
    if (slot.has() && slag !== 'samtalar') setMaking('undersoking');
    else if (slag === 'alle') makeNew('runde');
    else setMaking(slag === 'samtalar' ? 'samtale' : 'undersoking');
  };
  const group = (title: string, items: Rad[]) =>
    items.length > 0 && (
      <section className="idag-gruppe" aria-label={title}>
        <h2>
          {title} <span className="idag-tal">{items.length}</span>
        </h2>
        <ul className="kort ting-kort">
          {items.map((r) => (
            <li key={r.key}>
              <RundeRad r={r} />
            </li>
          ))}
        </ul>
      </section>
    );
  const none = term
    ? 'Ingen rundar passar. Prøv eit anna ord.'
    : slag === 'samtalar'
      ? 'Ingen samtalar enno. Ein runde er éin samtaleguide og kundane de skal snakke med.'
      : 'Ingen rundar enno. Lag den første med «Ny runde».';
  return (
    <div className="rundar">
      <div className="sidetittel kundar-topp">
        <h1>Rundar</h1>
        {making !== 'undersoking' && (
          <button type="button" className="btn primary" ref={add} onClick={start}>
            <Icon name="pluss" small />
            {slot.has() && slag !== 'samtalar' ? 'Hald fram med runden' : 'Ny runde'}
          </button>
        )}
      </div>
      {making === 'undersoking' && clients.data && versions.data && fresh && (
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
                .then(() => goTo(`/admin/rounds/${id}/kundar`));
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (!mayLeave()) return;
              // The filled-in wizard has no draft of its own; the one kept here is of another round.
              if (!asks) slot.discard();
              stop();
            }}
          >
            Avbryt
          </button>
        </div>
      )}
      <div className="kundar-verktoy">
        <Seg
          label="Slag runde"
          value={slag}
          options={SLAG}
          onChange={(s) => {
            // A wizard that is filled in is asked about, as on any other way out of it; its draft is kept.
            if (s === slag || !mayLeave()) return;
            flushSync(() => setMaking(null));
            replaceTo(addressOf(s), true);
          }}
        />
        {(every.length > FEW || term) && (
          <Finn>
            <input
              className="input kundar-sok"
              type="search"
              placeholder="Finn runde eller kunde"
              aria-label="Finn runde, skjema eller kunde"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </Finn>
        )}
        {slag === 'samtalar' && every.length > 1 && (
          <a
            className="lenkje"
            href="/admin/samtalar/oversikt"
            onClick={(e) => follow(e, '/admin/samtalar/oversikt')}
          >
            Oversikt over alle samtalane
          </a>
        )}
      </div>
      <p className={term ? 'bib-tal' : 'sr-only'} role="status">
        {ready
          ? `${term ? `${list.length} av ` : ''}${every.length} ${every.length === 1 ? 'runde' : 'rundar'}`
          : 'Hentar rundar …'}
      </p>
      <ErrorMessage
        error={rounds.error ?? talks.error ?? guides.error ?? clients.error ?? versions.error}
      />
      {answers.errors.size > 0 && slag !== 'samtalar' && (
        <p role="alert">
          Fekk ikkje henta svara.{' '}
          <button type="button" className="linkbtn" onClick={answers.retry}>
            Prøv igjen
          </button>
        </p>
      )}
      {!ready && !rounds.error && !talks.error && <p>Hentar rundane …</p>}
      {ready && list.length === 0 && <p className="kort tom">{none}</p>}
      {noGuide && (slag === 'samtalar' || making === 'samtale') && (
        <p className="kort tom">
          Ein samtale følgjer ein samtaleguide, og ingen er publisert enno.{' '}
          <a
            href="/admin/surveys/guidar?ny=1"
            onClick={(e) => follow(e, '/admin/surveys/guidar?ny=1')}
          >
            Lag ein samtaleguide
          </a>
        </p>
      )}
      {group(
        'Opne',
        list.filter((r) => r.going),
      )}
      {group(
        'Avslutta',
        list.filter((r) => !r.going),
      )}
      {talking && (
        <NyRunde
          guides={guides.data!}
          clients={clients.data}
          guide={asked}
          chosen={asks?.split(',')}
          onClose={stop}
          onCreated={(id) => {
            setMaking(null);
            void queries.invalidateQueries({ queryKey: ['samtalar'] });
            goTo(`/admin/samtalar/runde/${id}`);
          }}
        />
      )}
    </div>
  );
}
