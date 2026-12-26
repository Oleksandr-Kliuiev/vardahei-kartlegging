// «Oversikt» (2.21, concept; a tab of the round since 10.11): the finished conversations of one round,
// or of every round («Oversikt over alle»), and those going on when asked. Four tiles, every answer on
// one map (or as a table), the weakest points, the themes, the clients weakest first and the
// conclusions that recur; the CSV of the same choice. The round and «Ta med pågåande samtalar» live in
// the address, so back and reload keep them. Eitt språk (2.28): the portal's words for the ratings, and
// the person's points or words: with «Ord» the most urgent level counts where the points stood.
import { useRef, useState } from 'react';
import { Icon } from './icons.js';
import { follow, goTo } from './nav.js';
import { ErrorMessage } from './queries.js';
import { Fordeling, Mark } from './samtale-felt.js';
import { Kart, SvarTabell, Tips } from './samtale-kart.js';
import { kortDag } from './norsk.js';
import { type Overview, useInterviewRounds, useOverview } from './samtale-models.js';
import { useVurdering } from './samtale-sprak.js';
import { lowestFirst, missing, pct, ratedOf, URGENT, weakest } from './samtale-tal.js';
import { TiltakIgjen } from './samtale-tiltak-oversikt.js';
import { Seg } from './widgets.js';
import './samtale.css';
import './samtale-oversikt.css';

/** The legend of the map, most urgent first as the counts of the summary. */
const SCALE = [...URGENT, 'ikkje_aktuelt', null] as const;
/** «25 %» of the rated answers that are Manglar, or «–» when none are rated. */
const share = (m: number | null) => (m === null ? '–' : `${Math.round(m * 100)} %`);
/** The address of a choice: the round's own tab, or every round, and whether those going on count. */
const addressOf = (round: string | undefined, inProgress: boolean) =>
  `${round ? `/admin/samtalar/runde/${round}/oversikt` : '/admin/samtalar/oversikt'}${inProgress ? '?pagaande=1' : ''}`;

function Flisar({ o }: { o: Overview }) {
  const v = useVurdering();
  const t = o.totals;
  const done = pct(t.done, t.conversations);
  // A level as a tile: how many answers, and their share of the rated ones.
  const level = (r: 'manglar' | 'forbetring') => (
    <div className="sm-flis">
      <span className="sm-flis-namn">{v.word(r)}</span>
      <span className="sm-flis-tal">
        {t.counts[r]} <small>svar</small>
      </span>
      <span className="sm-flis-under">
        {pct(t.counts[r], ratedOf(t.counts))} % av vurderte svar
      </span>
    </div>
  );
  return (
    <div className="sm-flisar">
      <div className="sm-flis">
        <span className="sm-flis-namn">Fullførte samtalar</span>
        <span className="sm-flis-tal">
          {t.done} <small>av {t.conversations}</small>
        </span>
        <span className="sm-maalar" role="img" aria-label={`${done} prosent fullført`}>
          <i style={{ width: `${done}%` }} />
        </span>
      </div>
      {/* «Ord» has no points: the most urgent level takes their place, and the next one follows. */}
      {v.poeng ? (
        <div className="sm-flis">
          <span className="sm-flis-namn">Poeng i snitt</span>
          <span className="sm-flis-tal">
            {t.score ?? '–'} <small>av 100</small>
          </span>
          <span className="sm-flis-under">
            Høgare er betre. Eit spørsmål gir 2 poeng for «{v.word('ivaretatt')}», 1 for «
            {v.word('forbetring')}» og 0 for «{v.word('manglar')}».
          </span>
        </div>
      ) : (
        level('manglar')
      )}
      {v.poeng ? level('manglar') : level('forbetring')}
      <div className="sm-flis">
        <span className="sm-flis-namn">Tiltak skrivne</span>
        <span className="sm-flis-tal">{t.actions}</span>
        <span className="sm-flis-under">
          i {t.shown} {t.shown === 1 ? 'samtale' : 'samtalar'}
        </span>
      </div>
    </div>
  );
}

function Kortet({ o }: { o: Overview }) {
  const v = useVurdering();
  const [order, setOrder] = useState<'svakast' | 'namn'>('svakast');
  const [table, setTable] = useState(false);
  return (
    <section className="kort" aria-labelledby="sm-kart-h">
      <div className="kort-hovud">
        <h2 id="sm-kart-h">Alle svar på eitt kart</h2>
        <div className="sm-kart-val" hidden={o.totals.shown === 0}>
          {!table && (
            <Seg
              label="Sortering"
              value={order}
              options={[
                ['svakast', 'Svakast først'],
                ['namn', 'Namn'],
              ]}
              onChange={setOrder}
            />
          )}
          <button type="button" className="linkbtn" onClick={() => setTable(!table)}>
            {table ? 'Vis som kart' : 'Vis som tabell'}
          </button>
        </div>
      </div>
      <div className="kort-innhald sm-kart-innhald">
        {o.totals.shown === 0 ? (
          <p className="muted">Ingen fullførte samtalar i dette utvalet enno.</p>
        ) : table ? (
          <SvarTabell data={o} />
        ) : (
          <>
            <p className="sm-forklaring">
              {SCALE.map((r) => (
                <span key={r ?? 'none'}>
                  <Mark rating={r} />
                  {v.word(r)}
                </span>
              ))}
            </p>
            <Kart data={o} order={order} />
          </>
        )}
      </div>
    </section>
  );
}

function Punkt({ o }: { o: Overview }) {
  const v = useVurdering();
  const [all, setAll] = useState(false);
  const list = weakest(o.questions);
  return (
    <section className="kort" aria-labelledby="sm-punkt-h">
      <div className="kort-hovud">
        <h2 id="sm-punkt-h" tabIndex={-1}>
          Svakaste punkt
        </h2>
        <p>Sortert etter delen {v.kritiskSom}</p>
      </div>
      <div className="kort-innhald">
        <div className="sm-wp">
          <div className="sm-wp-rad sm-rad-hovud">
            <span />
            <span>Spørsmål</span>
            <span className="sm-rad-b">Fordeling</span>
            <span className="sm-rad-v">Andel</span>
          </div>
          {(all ? list : list.slice(0, 10)).map((q) => {
            return (
              <div key={q.id} className="sm-wp-rad">
                <span className="sm-nr">{q.no}</span>
                <span className="sm-rad-l" title={q.text}>
                  {q.short}
                </span>
                <Fordeling counts={q.counts} label={q.short} tips />
                <span className="sm-rad-v">{share(missing(q.counts))}</span>
              </div>
            );
          })}
        </div>
        {list.length > 10 && (
          <button type="button" className="linkbtn sm-meir-knapp" onClick={() => setAll(!all)}>
            {all ? 'Vis dei 10 svakaste' : `Vis alle ${list.length}`}
          </button>
        )}
      </div>
    </section>
  );
}

function Tema({ o }: { o: Overview }) {
  const v = useVurdering();
  return (
    <section className="kort" aria-labelledby="sm-tema-h">
      <div className="kort-hovud">
        <h2 id="sm-tema-h">Per tema</h2>
        <p>{v.poeng ? 'Svakast øvst' : `Svakast øvst, med delen ${v.kritiskSom}`}</p>
      </div>
      <div className="kort-innhald">
        <div className="sm-wp sm-tema">
          <div className="sm-tema-rad sm-rad-hovud">
            <span>Tema</span>
            <span className="sm-rad-b">Fordeling</span>
            <span className="sm-rad-v">{v.poeng ? 'Poeng' : 'Andel'}</span>
          </div>
          {lowestFirst(o.sections, (s) => s.title).map((s) => (
            <div key={s.title} className="sm-tema-rad">
              <span className="sm-rad-l">{s.title}</span>
              <Fordeling counts={s.counts} label={s.title} tips />
              <span className="sm-rad-v">
                {v.poeng ? (s.score ?? '–') : share(missing(s.counts))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Kundar({ o }: { o: Overview }) {
  const v = useVurdering();
  const kritisk = v.word('manglar');
  return (
    <section className="kort" aria-labelledby="sm-kundar-h">
      <div className="kort-hovud">
        <h2 id="sm-kundar-h">Kundar</h2>
        <p>Svakast først: der vi truleg trengst mest</p>
      </div>
      <div className="kort-innhald">
        <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Kundar, svakast først">
          <table className="sm-tabell sm-kundetabell">
            <thead>
              <tr>
                <th>Kunde</th>
                <th>Runde</th>
                <th>Dato</th>
                {v.poeng && <th className="r">Poeng</th>}
                <th>Fordeling</th>
                <th className="r">{kritisk}</th>
              </tr>
            </thead>
            <tbody>
              {lowestFirst(o.conversations, (r) => r.client.name).map((r) => (
                <tr key={r.id}>
                  <td>
                    <a
                      className="sm-kundelenkje"
                      href={`/admin/clients/${r.client.id}`}
                      onClick={(e) => follow(e, `/admin/clients/${r.client.id}`)}
                    >
                      {r.client.name}
                    </a>
                  </td>
                  <td data-label="Runde" className="sm-kt-runde">
                    {r.round.name}
                  </td>
                  <td data-label="Dato" className="tnum">
                    {kortDag(r.held_on)}
                  </td>
                  {v.poeng && (
                    <td data-label="Poeng" className="r">
                      {r.score ?? '–'}
                    </td>
                  )}
                  <td data-label="Fordeling">
                    <Fordeling counts={r.counts} label={r.client.name} tips />
                  </td>
                  {/* «Ord»: of how many rated points, as «6 av 23 punkt: må følgjast opp». */}
                  <td data-label={kritisk} className="r">
                    {v.poeng || !ratedOf(r.counts)
                      ? r.counts.manglar
                      : `${r.counts.manglar} av ${ratedOf(r.counts)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/** The overview of one round (its «Resultat») or, without `round`, of every round together. */
export function OversiktPage({ round, search }: { round?: string; search: string }) {
  const rounds = useInterviewRounds();
  const q = new URLSearchParams(search);
  const list = rounds.data ?? [];
  const inProgress = q.get('pagaande') === '1';
  const ids = round ? [round] : list.map((r) => r.id);
  const overview = useOverview(ids, inProgress);
  const o = overview.data;
  const root = useRef<HTMLDivElement>(null);
  const dates = o?.conversations.flatMap((r) => (r.held_on ? [r.held_on] : [])).sort() ?? [];
  const csv = `/api/admin/interview-rounds/export.csv?rounds=${ids.join(',')}${inProgress ? '&in_progress=true' : ''}`;
  return (
    <div className="sm-oversikt" ref={root}>
      <ErrorMessage error={rounds.error ?? overview.error} />
      {rounds.data && !list.length && (
        <section className="kort">
          <div className="kort-innhald sm-tomt">
            <h2>Ingen samtalerundar enno</h2>
            <p>Oversikta kjem når de har fullført samtalar i ein samtalerunde.</p>
          </div>
        </section>
      )}
      {ids.length > 0 && (
        <div className="sm-verktoy">
          <label className="sm-med">
            <input
              type="checkbox"
              checked={inProgress}
              onChange={(e) => goTo(addressOf(round, e.target.checked))}
            />
            Ta med pågåande samtalar
          </label>
          <span id="sm-utval" className="under">
            {round ? list.find((r) => r.id === round)?.name : 'Alle rundar'} ·{' '}
            {inProgress ? 'Fullførte og pågåande' : 'Berre fullførte'}
            {dates.length > 0 &&
              ` · ${kortDag(dates[0])}${dates.at(-1) !== dates[0] ? ' – ' + kortDag(dates.at(-1)) : ''}`}
          </span>
          <span className="sm-verktoy-hogre">
            <a className="btn sm" href={csv} aria-describedby="sm-utval" download>
              <Icon name="ned" small />
              Eksporter CSV
            </a>
          </span>
        </div>
      )}
      {ids.length > 0 && !o && !overview.error && <p role="status">Hentar oversikta …</p>}
      {o && (
        <>
          <Flisar o={o} />
          {o.totals.shown > 0 && (
            <button
              className="linkbtn sm-til-punkt"
              type="button"
              onClick={() => {
                const target = document.getElementById('sm-punkt-h');
                target?.focus({ preventScroll: true });
                target?.scrollIntoView?.({ block: 'start' });
              }}
            >
              Gå til svakaste punkt
            </button>
          )}
          <Kortet o={o} />
          {o.totals.shown > 0 && (
            <>
              <div className="sm-duo">
                <Punkt o={o} />
                <Tema o={o} />
              </div>
              <Kundar o={o} />
              <TiltakIgjen o={o} />
            </>
          )}
          <Tips root={root} />
        </>
      )}
    </div>
  );
}
