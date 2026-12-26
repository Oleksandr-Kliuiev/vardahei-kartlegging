// «Tiltak» (2.31, 2.32): what is planned for the clients and what they have agreed to do, in one place — what is late, what is due in a month, and
// how far each client is. It only shows: a measure is changed on the client's own page, one press away.
import { useState } from 'react';
import { follow } from './nav.js';
import { KvaSomKjem } from './opplegg-kjem.js';
import { ErrorMessage } from './queries.js';
import {
  daysBetween,
  PLAN_STATUS,
  type PlanOverview,
  planDay,
  plural,
  PRIORITY,
  usePlans,
  who,
} from './tiltak-models.js';
import { Seg } from './widgets.js';
import './tiltak.css';

type Filter = 'sein' | 'snart' | 'alle';
const SOON = 30;
/** Rows shown at once: more than this is no list of work any more. */
const PAGE = 50;

export function pendingRows(data: PlanOverview) {
  return data.clients
    .flatMap((c) =>
      c.pending.map((a) => ({
        ...a,
        client: { id: c.id, name: c.name },
        days: a.due_on ? daysBetween(data.today, a.due_on) : null,
      })),
    )
    .sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
}

export function TiltakPage() {
  const query = usePlans();
  const data = query.data;
  if (!data)
    return query.error ? (
      <ErrorMessage error={query.error} />
    ) : (
      <p role="status">Hentar tiltaksplanane …</p>
    );
  return (
    <div className="flate">
      <KvaSomKjem />
      {data.clients.length > 0 && <Planar data={data} />}
    </div>
  );
}

/** The action plans: what is late or due, and how far each client is. */
function Planar({ data }: { data: PlanOverview }) {
  const [chosen, setFilter] = useState<Filter | null>(null);
  const [all, showAll] = useState(false);
  const rows = pendingRows(data);
  const late = rows.filter((r) => r.days !== null && r.days < 0);
  const soon = rows.filter((r) => r.days !== null && r.days >= 0 && r.days <= SOON);
  // Opens on what matters: what is late, else what comes, else everything.
  const filter = chosen ?? (late.length ? 'sein' : soon.length ? 'snart' : 'alle');
  const list = { sein: late, snart: soon, alle: rows }[filter];
  const shown = all ? list : list.slice(0, PAGE);
  return (
    <>
      <section className="kort s7" aria-labelledby="ti-ventar">
        <div className="kort-hovud">
          <h2 id="ti-ventar">Tiltak som ventar</h2>
          <Seg
            label="Vis tiltak"
            value={filter}
            options={[
              ['sein', `Over fristen ${late.length}`],
              ['snart', `Neste ${SOON} dagar ${soon.length}`],
              ['alle', `Alle ${rows.length}`],
            ]}
            onChange={(f) => {
              setFilter(f);
              showAll(false);
            }}
          />
        </div>
        <div className="kort-innhald">
          {!list.length && (
            <p className="tom">
              {filter === 'sein'
                ? 'Ingen tiltak er over fristen.'
                : filter === 'snart'
                  ? `Ingen fristar dei neste ${SOON} dagane.`
                  : 'Alle tiltak er gjennomførte eller avklara.'}
            </p>
          )}
          <ul className="tp-liste">
            {shown.map((r) => {
              const to = `/admin/clients/${r.client.id}/tiltaksplan`;
              return (
                <li key={r.id}>
                  <span className={PRIORITY[r.priority][0]}>{PRIORITY[r.priority][1]}</span>
                  <div className="tp-tekst">
                    <a className="tp-lenkje" href={to} onClick={(e) => follow(e, to)}>
                      {r.title}
                    </a>
                    <small>
                      {[
                        r.client.name,
                        who(r),
                        r.due_on ? `Frist ${planDay(r.due_on)}` : 'Utan frist',
                        PLAN_STATUS[r.status],
                      ].join(' · ')}
                      {r.days !== null && r.days < 0 && (
                        <span className="tp-sein">
                          {' · '}
                          {plural(-r.days, 'dag', 'dagar')} over fristen
                        </span>
                      )}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>
          {shown.length < list.length && (
            <button type="button" className="btn" onClick={() => showAll(true)}>
              Vis alle {list.length}
            </button>
          )}
        </div>
      </section>
      <section className="kort s5" aria-labelledby="ti-kundar">
        <div className="kort-hovud">
          <h2 id="ti-kundar">Kundar med plan ({data.clients.length})</h2>
        </div>
        <div className="kort-innhald">
          <ul className="ti-kundar">
            {data.clients.map((c) => {
              const to = `/admin/clients/${c.id}/tiltaksplan`;
              const p = c.progress;
              const met = c.next_review_on ? daysBetween(data.today, c.next_review_on) : null;
              return (
                <li key={c.id}>
                  <div className="ti-topp">
                    <a className="tp-lenkje" href={to} onClick={(e) => follow(e, to)}>
                      {c.name}
                    </a>
                    <span className="tnum">
                      {p.done} av {p.total}
                    </span>
                  </div>
                  <div className="tp-spor" aria-hidden="true">
                    <i style={{ transform: `scaleX(${p.total ? p.done / p.total : 0})` }} />
                  </div>
                  <small>
                    {p.left.hog > 0
                      ? `${p.left.hog} med høg prioritet står att`
                      : 'Ingen med høg prioritet står att'}
                    {' · '}
                    {met === null
                      ? 'Ikkje avtalt statusmøte'
                      : `Statusmøte ${planDay(c.next_review_on)}`}
                    {met !== null && met < 0 && <span className="tp-sein"> Dato passert</span>}
                  </small>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </>
  );
}
