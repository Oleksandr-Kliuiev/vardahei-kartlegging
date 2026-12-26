// «Funn» on the client page (2.34, the portal concept of 23.12): everything that was found, whatever found it, in
// one list by how serious it is. Each finding goes into the client report, or into the report and the plan
// with a measure that is read first; many at once is as easy as one. Under the list stands what is put right,
// the themes and what is in order, and the way to each source.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  type FindingRow,
  type Findings,
  isOpen,
  KJELDE,
  parts,
  setInReport,
  useFindings,
} from './funnliste-models.js';
import { FunnRad, RolegRad } from './funn-rad.js';
import { Icon } from './icons.js';
import { dayText, innsiktKey, kWord, unmarkHighlight } from './innsikt-models.js';
import { KundeSamtaleTiltak } from './kunde-samtale-tiltak.js';
import type { Round } from './models.js';
import { follow, goTo, replaceTo } from './nav.js';
import { listText } from './norsk.js';
import { longDate } from './overview.js';
import { useNew, useToast } from './shell.js';
import { Oppfolging, useFollowUp, Utfalne } from './oppfolging.js';
import { type Choice, RapportSporsmal } from './ny-rapport.js';
import { ErrorMessage } from './queries.js';
import { startReport } from './rapport-models.js';
import { rapportStore } from './rapport-lagring.js';
import { Dialog } from './samtale-start.js';
import type { Seminar } from './seminar-models.js';
import { type Skrive, TilPlan } from './til-plan.js';
import { plural } from './tiltak-models.js';
import { Korleis, Seg } from './widgets.js';
import './funnliste.css';

type Filter = 'alle' | 'opne' | keyof typeof KJELDE;

export function KundeFunnliste({
  client,
  name,
  asked,
  focus,
  rounds,
  seminars,
}: {
  client: string;
  name: string;
  /** The round whose survey findings to show (`?runde=` from a seminar); null: the latest. */
  asked: string | null;
  /** Opened from a seminar's findings: the list takes the focus. */
  focus: boolean;
  /** The client's closed rounds with a released result, newest first. */
  rounds: readonly Round[];
  seminars: Seminar[];
}) {
  const query = useFindings(client, asked);
  const queries = useQueryClient();
  const toast = useToast();
  const makeNew = useNew();
  const [filter, setFilter] = useState<Filter>('alle');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [taking, setTaking] = useState<readonly string[] | null>(null);
  const [texts, setTexts] = useState<ReadonlyMap<string, Skrive>>(new Map());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const queue = useRef(Promise.resolve());
  const [deleting, setDeleting] = useState<FindingRow | null>(null);
  /** Waits for «ny rapport, eller den som er send?». */
  const [asking, setAsking] = useState<((c: Choice) => void) | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const data = query.data;
  const follows = useFollowUp(client, (data?.rounds ?? []).map((r) => r.id).join(' '));
  const card = useRef<HTMLElement>(null);
  const ready = !!data;
  useEffect(() => {
    if (!focus || !ready) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    card.current?.focus({ preventScroll: true });
  }, [focus, ready]);
  if (!data)
    return query.error ? <ErrorMessage error={query.error} /> : <p role="status">Hentar funna …</p>;
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });
  const { main, done, good, past } = parts(data.rows, !!data.report.settled);
  const of = (f: Filter) =>
    main.filter((r) => f === 'alle' || (f === 'opne' ? isOpen(r) : r.kind === f));
  const kinds = (Object.keys(KJELDE) as (keyof typeof KJELDE)[]).filter((k) => of(k).length > 0);
  const shown = of(filter);
  const { number, settled, included } = data.report;
  // A new report starts with everything that is urgent, also what the plan has from before.
  const next = !!settled || (number > 1 && !included);
  const urgent = main.filter((r) => r.level === 'kritisk' && (!r.plan || next));
  const byKey = new Map(data.rows.map((r) => [r.key, r]));
  const picked = [...chosen].flatMap((k) => byKey.get(k) ?? []);
  const toPlan = picked.filter((r) => !r.plan || next);
  const toReport = picked.filter((r) => !r.in_report || settled);
  // By the rule in its round: the status may have been given at an older release of the same round.
  const statuses = new Map((follows.data?.rows ?? []).map((r) => [`${r.round}:${r.rule_key}`, r]));
  const dropped = (follows.data?.rows ?? []).filter(
    (r) => r.dropped && data.rounds.some((x) => x.id === r.round),
  );
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (!next.delete(key)) next.add(key);
    setChosen(next);
  };
  /** One change after the other, however fast they are pressed; what is written in the report builder is saved
   * first. */
  function act(key: string, work: () => Promise<unknown>) {
    setBusy((b) => new Set(b).add(key));
    setError(null);
    queue.current = queue.current.then(async () => {
      try {
        if (await rapportStore(client).flush()) await work();
        else toast('Lagre endringane i kunderapporten først.');
      } catch (e) {
        setError(e as Error);
      } finally {
        await refresh();
        setBusy((b) => new Set([...b].filter((k) => k !== key)));
      }
    });
  }
  /** Into the report: a finished one asks first whether this is the next (2.41). */
  function into(key: string, work: (fresh: boolean) => Promise<unknown>) {
    if (!settled) return act(key, () => work(false));
    setAsking(() => (c: Choice) => {
      setAsking(null);
      act(key, async () => {
        if (c === 'ny') await startReport(client, number);
        await work(c === 'ny');
      });
    });
  }
  const report = (row: FindingRow) =>
    row.in_report
      ? act(row.key, () => setInReport(client, row, false))
      : into(row.key, () => setInReport(client, row, true));
  const allToReport = () =>
    into('alle', async (fresh) => {
      const list = fresh ? picked : picked.filter((r) => !r.in_report);
      for (const row of list) await setInReport(client, row, true);
      setChosen(new Set());
      toast(`${plural(list.length, 'funn er', 'funn er')} med i rapporten.`);
    });
  const handling = { client, busy, onReport: report, onDelete: setDeleting };
  // The latest of each survey is what the list is about; an older round can stand in its place.
  const older = rounds.length > data.rounds.length || asked !== null;
  const velRunde = older && (
    <select
      className="input"
      aria-label="Vis funn frå undersøkinga"
      value={asked && rounds.some((r) => r.id === asked) ? asked : ''}
      onChange={(e) =>
        replaceTo(
          `/admin/clients/${client}/funn${e.target.value ? `?runde=${encodeURIComponent(e.target.value)}` : ''}`,
        )
      }
    >
      <option value="">Siste undersøking</option>
      {rounds.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
  return (
    <div className="funn-side">
      <section
        ref={card}
        aria-labelledby="funn-tittel"
        tabIndex={focus ? -1 : undefined}
        className="funn-del"
      >
        <h2 id="funn-tittel" className="sr-only">
          Funn
        </h2>
        {data.round_pending && (
          <p className="funn-merknad">
            {data.round_pending.open
              ? `«${data.round_pending.name}» er open. Funna kjem når runden er avslutta.`
              : `«${data.round_pending.name}» er avslutta, men resultatet er ikkje publisert for kunden enno.`}
          </p>
        )}
        <ErrorMessage error={error ?? follows.error} />
        {main.length > 0 ? (
          <>
            <div className="funn-verktoy">
              <Seg
                label="Vis funn"
                value={filter}
                onChange={setFilter}
                options={[
                  ['alle', `Alle ${main.length}`],
                  ['opne', `Ikkje tekne vidare ${of('opne').length}`],
                  ...kinds.map((k) => [k, `${KJELDE[k]} ${of(k).length}`] as const),
                ]}
              />
              <div className="funn-vel">
                {velRunde}
                {urgent.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setFilter('alle');
                      setChosen(new Set(urgent.map((r) => r.key)));
                    }}
                  >
                    {urgent.length === 1
                      ? 'Vel det som må følgjast opp'
                      : `Vel dei ${urgent.length} som må følgjast opp`}
                  </button>
                )}
              </div>
            </div>
            {shown.length > 0 ? (
              <ul className="kort funn-liste-alle">
                {shown.map((r) => {
                  const status = r.rule && statuses.get(`${r.source.id}:${r.rule}`);
                  return (
                    <FunnRad
                      key={r.key}
                      row={r}
                      {...handling}
                      chosen={chosen.has(r.key)}
                      onChoose={() => toggle(r.key)}
                      onPlan={() => setTaking([r.key])}
                    >
                      {status && (
                        <Oppfolging row={status} text={r.title} seminars={seminars} calm />
                      )}
                    </FunnRad>
                  );
                })}
              </ul>
            ) : (
              <p className="kort tom">Alle funna er tekne vidare.</p>
            )}
          </>
        ) : (
          <div className="kort funn-tomt">
            <b>{done.length ? 'Alt som vart funne, er retta.' : 'Ingen funn enno.'}</b>
            <p>
              Funn kjem frå undersøkingar, samtalar, tekniske gjennomgangar og rapportar du legg
              inn.
            </p>
            <button type="button" className="btn primary" onClick={() => makeNew()}>
              <Icon name="pluss" small />
              Nytt
            </button>
            {velRunde}
          </div>
        )}
        {picked.length > 0 && (
          <div className="funn-valde" role="group" aria-label="Valde funn">
            <b role="status">{picked.length} valde</b>
            <button
              type="button"
              className="btn primary"
              disabled={busy.size > 0 || !toPlan.length}
              onClick={() => setTaking(toPlan.map((r) => r.key))}
            >
              Til rapport og plan
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy.size > 0 || !toReport.length}
              onClick={allToReport}
            >
              Berre til rapporten
            </button>
            <button type="button" className="linkbtn" onClick={() => setChosen(new Set())}>
              Fjern valet
            </button>
          </div>
        )}
      </section>
      {dropped.length > 0 && (
        <section className="kort del">
          <Utfalne rows={dropped} seminars={seminars} />
        </section>
      )}
      {past.length > 0 && settled && (
        <details className="funn-meir">
          <summary>
            I rapporten som {settled.sent ? 'vart send' : 'vart lagra'}{' '}
            {longDate(new Date(settled.at))} ({past.length})
          </summary>
          <p className="under">
            Frå tidlegare undersøkingar og samtalar. Ein ny rapport viser kva som er blitt betre, og
            kva som står att.
          </p>
          <ul className="kort funn-liste-alle">
            {past.map((r) => (
              <RolegRad key={r.key} row={r} {...handling} />
            ))}
          </ul>
        </details>
      )}
      {done.length > 0 && (
        <details className="funn-meir">
          <summary>Retta ({done.length})</summary>
          <ul className="kort funn-liste-alle">
            {done.map((r) => (
              <RolegRad key={r.key} row={r} {...handling} />
            ))}
          </ul>
        </details>
      )}
      {good.length > 0 && (
        <details className="funn-meir">
          <summary>Tema og det som er i orden ({good.length})</summary>
          <p className="under">
            Ta gjerne med noko av det som er bra i rapporten. Grupper under {kWord(data.k)} personar
            blir aldri viste
            {skjult(data)}. <Korleis del="tal" />
          </p>
          <ul className="kort funn-liste-alle">
            {good.map((r) => (
              <RolegRad key={r.key} row={r} {...handling} />
            ))}
          </ul>
        </details>
      )}
      <KundeSamtaleTiltak
        client={client}
        status={(row, text, to) => (
          <Oppfolging row={row} text={text} seminars={seminars} to={to} noun="tiltaket" />
        )}
      />
      <Kjelder data={data} client={client} />
      {taking && (
        <TilPlan
          client={client}
          name={name}
          rows={taking.flatMap((k) => byKey.get(k) ?? [])}
          report={data.report}
          texts={texts}
          onText={(key, said) => setTexts(new Map(texts).set(key, said))}
          onClose={() => setTaking(null)}
          onStale={refresh}
          onDone={async (r) => {
            await refresh();
            // What is chosen or typed for the others stays.
            const sent = new Set(taking);
            setTaking(null);
            setChosen(new Set([...chosen].filter((k) => !sent.has(k))));
            setTexts(new Map([...texts].filter(([k]) => !sent.has(k))));
            toast(lagtTil(r), {
              label: 'Sjå planen',
              run: () => goTo(`/admin/clients/${client}/tiltaksplan`),
            });
          }}
        />
      )}
      {asking && settled && (
        <RapportSporsmal settled={settled} onAnswer={asking} onClose={() => setAsking(null)} />
      )}
      {deleting && (
        <SlettFunn
          row={deleting}
          onClose={() => setDeleting(null)}
          onDelete={() => {
            const row = deleting;
            setDeleting(null);
            act(row.key, async () => {
              await unmarkHighlight(client, row.highlight!, row.saved?.version);
              toast('Punktet er sletta.');
            });
          }}
        />
      )}
    </div>
  );
}

/** What was done, in one sentence for each thing that needs saying. */
function lagtTil({ added, unread, asked }: { added: number; unread: number; asked: number }) {
  const before = asked - added;
  return [
    added && `${plural(added, 'tiltak', 'tiltak')} er i planen, og funna er med i rapporten.`,
    before && `${before} hadde eit tiltak frå før.`,
    unread &&
      `${unread === 1 ? 'Eitt har' : `${unread} har`} ein kommentar du må lese i rapporten.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** «Slett» of a mark: what goes with it is named; what was found stays where it was found. */
function SlettFunn({
  row,
  onClose,
  onDelete,
}: {
  row: FindingRow;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <Dialog
      title="Slette punktet?"
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onDelete();
      }}
      footer={
        <span className="sm-dlg-knappar">
          <button type="button" className="btn" onClick={onClose}>
            Behald
          </button>
          <button className="btn fare">Slett</button>
        </span>
      }
    >
      <p>
        «{row.title}»{' '}
        {row.saved
          ? `har ${row.saved.fields} i kunderapporten. Det blir borte.`
          : 'er ikkje med i kunderapporten.'}{' '}
        {row.kind === 'document' ? 'Dokumentet blir liggjande.' : 'Kjelda blir ikkje endra.'}
      </p>
    </Dialog>
  );
}

/** «: 2 tema og gruppa «Sal» er skjulte», when privacy keeps something back. */
function skjult({ rounds }: Findings) {
  const themes = rounds.reduce((n, r) => n + r.hidden_themes, 0);
  const what = [
    themes ? `${themes} tema` : '',
    ...rounds.flatMap((r) => r.hidden_groups.map((g) => `gruppa «${g.label}»`)),
  ].filter(Boolean);
  return what.length ? `: ${listText(what)} er ikkje med her` : '';
}

/** The way to what the findings come from: the result, the conversation, the reviews and the documents. */
function Kjelder({ data, client }: { data: Findings; client: string }) {
  const base = `/admin/clients/${client}`;
  const rows: [string, string, string][] = [
    ...data.rounds.map((r): [string, string, string] => [
      'Undersøking',
      [r.name, r.respondents !== null && `${r.respondents} svar`].filter(Boolean).join(' · '),
      `/admin/rounds/${r.id}/resultat`,
    ]),
    [
      'Samtalar',
      data.interview
        ? [data.interview.round, dayText(data.interview.held_on)].filter(Boolean).join(' · ')
        : data.interview_pending
          ? `Samtalen i «${data.interview_pending.name}» er ikkje fullført enno.`
          : 'Ingen fullført samtale enno',
      `${base}/samtalar`,
    ],
    ['Teknisk gjennomgang', 'Funn, kontrollpunkt og oppsummering', `${base}/teknisk`],
    [
      'Dokument',
      data.documents ? `${plural(data.documents, 'dokument', 'dokument')}` : 'Ingen dokument enno',
      `${base}/dokument`,
    ],
  ];
  return (
    <section className="funn-kjelder" aria-labelledby="funn-kjelder">
      <h2 id="funn-kjelder">Kjelder</h2>
      <ul className="kort">
        {rows.map(([title, under, to]) => (
          <li key={to}>
            <a href={to} onClick={(e) => follow(e, to)}>
              <b>{title}</b>
              <small>{under}</small>
              <Icon name="chev" small />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
