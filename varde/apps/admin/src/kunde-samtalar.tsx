// «Samtalar» on the client page (2.20), as in the concept: per round the day and the state, the bar of
// the scale with the number and the counts, and the way into the conversation (or to its round before
// it starts). Newest round first. With two finished ones, a line says how the latest compares (3.2).
// Eitt språk (2.28): points, or how many of the rated points must be followed up, as the person chose,
// and the counts in the portal's words, most urgent first. The referat is sent from «Til kunden».
import { ErrorMessage } from './queries.js';
import { follow } from './nav.js';
import { Icon } from './icons.js';
import { Fordeling } from './samtale-felt.js';
import { ForEtterLinje } from './samtale-for-etter.js';
import { kortDag } from './norsk.js';
import { type Counts, type Status, STATUS, useClientInterviews } from './samtale-models.js';
import type { Level } from './sprak.js';
import { useSprak } from './sprak-val.js';
import './samtale.css';

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** The counts of a conversation by level, most urgent first (the concept's `teljing`). */
const BY_LEVEL: readonly [Level, 'manglar' | 'forbetring' | 'ivaretatt'][] = [
  ['kritisk', 'manglar'],
  ['bor', 'forbetring'],
  ['ok', 'ivaretatt'],
];

/** «54 av 100», or «6 av 23 punkt: må følgjast opp» (the concept's `samtaleTal`), then the counts. */
function SamtaleTal({ counts, score }: { counts: Counts; score: number | null }) {
  const s = useSprak();
  const rated = counts.ivaretatt + counts.forbetring + counts.manglar;
  return (
    <p className="sm-kunde-tal">
      <span>
        {rated + counts.ikkje_aktuelt} av {rated + counts.ikkje_aktuelt + counts.none} vurderte
        {counts.none > 0 && ' · førebels'}
      </span>
      {s.poeng ? (
        <span>
          <b>{score ?? '–'}</b>
          {score !== null && ' av 100'}
        </span>
      ) : (
        <span>
          <b>{counts.manglar}</b> av {rated} punkt: {lower(s.ord('kritisk'))}
        </span>
      )}
      {BY_LEVEL.map(([level, key]) => (
        <span key={level}>
          {s.ord(level)} <b>{counts[key]}</b>
        </span>
      ))}
    </p>
  );
}

/** The state of one conversation: going on shows the live dot, finished the tick. */
export function Tilstand({ status }: { status: Status }) {
  if (status === 'done')
    return (
      <span className="sm-status sm-status-ok">
        <Icon name="hake" small />
        {STATUS.done}
      </span>
    );
  if (status === 'in_progress')
    return (
      <span className="sm-status sm-status-pagar">
        <span className="live-dot" aria-hidden="true" />
        {STATUS.in_progress}
      </span>
    );
  return <span className="sm-status">{STATUS.planned}</span>;
}

export function KundeSamtalar({ client, full = false }: { client: string; full?: boolean }) {
  const q = useClientInterviews(client);
  const list = Array.isArray(q.data) ? q.data : [];
  return (
    <section
      className={full ? 'kort samtalar-hos-kunden' : 'kort'}
      aria-labelledby="kunde-samtalar"
    >
      <div className="kort-hovud">
        <h2 id="kunde-samtalar">Samtalar</h2>
        {full && (
          <a
            className="btn sm"
            href="/admin/rounds?slag=samtalar"
            onClick={(e) => follow(e, '/admin/rounds?slag=samtalar')}
          >
            Alle samtalerundar
            <Icon name="pil" small />
          </a>
        )}
      </div>
      <div className="kort-innhald">
        {full && (
          <>
            <ErrorMessage error={q.error} />
            {q.isLoading && <p role="status">Hentar samtalar …</p>}
            {list.length > 0 && (
              <p className="under">
                {list.filter((i) => i.status === 'done').length} av {list.length} fullførte
              </p>
            )}
          </>
        )}
        {q.data && !list.length && <p className="muted">Ingen samtalar med nøkkelpersonar enno.</p>}
        <ForEtterLinje list={list} />
        <ul className="sm-kundesamtalar">
          {list.map((i) => {
            const planned = i.status === 'planned';
            // A finished conversation opens on its summary (10.11), one going on at its questions.
            const to = planned
              ? `/admin/samtalar/runde/${i.round.id}`
              : i.status === 'done'
                ? `/admin/samtalar/${i.id}/oppsummering`
                : `/admin/samtalar/${i.id}`;
            return (
              <li key={i.id}>
                <p className="sm-kunde-linje">
                  <b>{i.round.name}</b>
                  {i.held_on && <span>{kortDag(i.held_on)}</span>}
                  <Tilstand status={i.status} />
                </p>
                {!planned && (
                  <>
                    <Fordeling counts={i.counts} tall label={`Fordeling, ${i.round.name}`} />
                    <SamtaleTal counts={i.counts} score={i.score} />
                  </>
                )}
                <span className="handlingar">
                  <a
                    className={planned ? 'btn sm' : 'btn sm primary'}
                    href={to}
                    onClick={(e) => follow(e, to)}
                  >
                    {planned ? 'Til runden' : 'Opne samtalen'}
                  </a>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
