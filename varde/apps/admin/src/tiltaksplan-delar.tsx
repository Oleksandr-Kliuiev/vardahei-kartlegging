// The parts of «Tiltaksplan» (2.31): what is ready for the plan, how far it is, what was agreed with the
// client, and one measure.
import { type FormEvent, useState } from 'react';
import { mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { Icon } from './icons.js';
import { ErrorMessage } from './queries.js';
import { areaName } from './rapport-models.js';
import {
  type Plan,
  PLAN_STATUS,
  type PlanAction,
  planDay,
  type PlanStatus,
  planUrl,
  plural,
  PRIORITIES,
  PRIORITY,
  STATUSES,
  who,
} from './tiltak-models.js';
import { useToast } from './shell.js';

/** What can go into the plan, all ticked: the common case is to take them all and set the days afterwards. */
export function Klare({
  plan,
  busy,
  onFill,
}: {
  plan: Plan;
  busy: boolean;
  onFill: (body: { tech: string[]; report: string[] }) => void;
}) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const chosen = plan.candidates.filter((c) => !off.has(c.id));
  const ids = (from: 'tech' | 'report') => chosen.filter((c) => c.from === from).map((c) => c.id);
  return (
    <section className="kort tp-klare" aria-labelledby="tp-klare">
      <div className="kort-hovud">
        <h2 id="tp-klare">Klare for planen ({plan.candidates.length})</h2>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !chosen.length}
          onClick={() => onFill({ tech: ids('tech'), report: ids('report') })}
        >
          Legg til {chosen.length}
        </button>
      </div>
      <div className="kort-innhald">
        <ul className="tp-velje">
          {plan.candidates.map((c) => (
            <li key={c.id}>
              <label>
                <input
                  type="checkbox"
                  checked={!off.has(c.id)}
                  onChange={(e) => {
                    const next = new Set(off);
                    if (e.target.checked) next.delete(c.id);
                    else next.add(c.id);
                    setOff(next);
                  }}
                />
                <span>
                  <b>{c.title}</b>
                  <small>{[c.source, c.reason].filter(Boolean).join(' · ')}</small>
                </span>
              </label>
              <span className={PRIORITY[c.priority][0]}>{PRIORITY[c.priority][1]}</span>
              <small className="tp-frist">Frist {planDay(c.due_on)}</small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Status({ plan }: { plan: Plan }) {
  const p = plan.progress;
  const c = plan.checks;
  const pct = p.total ? Math.round((100 * p.done) / p.total) : 0;
  return (
    <section className="kort s7" aria-labelledby="tp-status">
      <div className="kort-hovud">
        <h2 id="tp-status">Kor langt er de komne?</h2>
        {p.overdue > 0 && <span className="chip danger">{p.overdue} over fristen</span>}
      </div>
      <div className="kort-innhald">
        <p className="tp-stort">
          <b className="tnum">{p.done}</b> av {plural(p.total, 'tiltak', 'tiltak')} gjennomført
        </p>
        <div
          className="tp-spor"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Gjennomførte tiltak"
        >
          <i style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <table className="tp-foretter">
          <thead>
            <tr>
              <th scope="col">Prioritet</th>
              <th scope="col">I planen</th>
              <th scope="col">Står att no</th>
            </tr>
          </thead>
          <tbody>
            {PRIORITIES.map((x) => (
              <tr key={x}>
                <th scope="row">
                  <span className={`tp-prikk ${x}`} aria-hidden="true" />
                  {PRIORITY[x][1]}
                </th>
                <td>{p.all[x]}</td>
                <td>{p.left[x]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {p.accepted > 0 && (
          <p className="under">
            {plural(p.accepted, 'risiko er akseptert', 'risikoar er aksepterte')} av kunden og er
            ikkje rekna som gjort.
          </p>
        )}
        {c && (
          <p className="under">
            Kontrollpunkt i orden:{' '}
            <b>
              {c.now.ok} av {c.now.total}
            </b>
            {c.now.ukjent > 0 && `, ${c.now.ukjent} ikkje kontrollerte`}.
            {c.change.count > 0 &&
              ` Av ${c.change.count} som er kontrollerte fleire gonger, var ${c.change.before} i orden først og ${c.change.now} no.`}
          </p>
        )}
      </div>
    </section>
  );
}

export function Avtale({
  plan,
  client,
  refresh,
}: {
  plan: Plan;
  client: string;
  refresh: () => Promise<unknown>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const p = plan.plan;
  const initial = {
    agreed_on: p.agreed_on ?? '',
    agreed_with: p.agreed_with,
    next_review_on: p.next_review_on ?? '',
  };
  const draft = useFormDraft(null, initial, busy, undefined, 'avtale');
  const v = draft.value;
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  // The version the writing began from: one that came meanwhile is refused, not written over.
  const [from, setFrom] = useState(p.version);
  if (!dirty && !busy && from !== p.version) setFrom(p.version);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let saved = false;
    try {
      await mutate(planUrl(client), 'PUT', {
        version: from,
        agreed_on: v.agreed_on || null,
        agreed_with: v.agreed_with,
        next_review_on: v.next_review_on || null,
      });
      draft.field('agreed_with')(v.agreed_with.trim());
      saved = true;
    } catch (err) {
      setError(err as Error);
    } finally {
      await refresh();
      setBusy(false);
      // Said when the page has it: until then leaving would still ask about unsaved text.
      if (saved) toast('Avtalen er lagra.');
    }
  }
  return (
    <section className="kort s5" aria-labelledby="tp-avtale">
      <div className="kort-hovud">
        <h2 id="tp-avtale">Avtalen med kunden</h2>
      </div>
      <form className="kort-innhald tp-avtale" onSubmit={(e) => void submit(e)}>
        <div className="tp-felt">
          <label htmlFor="ta-med">Avtalt med</label>
          <input
            id="ta-med"
            type="text"
            maxLength={200}
            value={v.agreed_with}
            onChange={(e) => draft.field('agreed_with')(e.target.value)}
          />
        </div>
        <div className="tp-par">
          <div className="tp-felt">
            <label htmlFor="ta-dato">Avtalt dato</label>
            <input
              id="ta-dato"
              type="date"
              value={v.agreed_on}
              onChange={(e) => draft.field('agreed_on')(e.target.value)}
            />
          </div>
          <div className="tp-felt">
            <label htmlFor="ta-neste">Neste statusmøte</label>
            <input
              id="ta-neste"
              type="date"
              value={v.next_review_on}
              onChange={(e) => draft.field('next_review_on')(e.target.value)}
            />
          </div>
        </div>
        <div className="tg-lagre">
          <button className="btn" disabled={busy || !dirty}>
            Lagre
          </button>
          <small>«I dag» minner om statusmøtet.</small>
        </div>
        <ErrorMessage error={error} />
        {error && from !== p.version && (
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              for (const k of ['agreed_on', 'agreed_with', 'next_review_on'] as const)
                draft.field(k)(initial[k]);
              setError(null);
            }}
          >
            Hent det som er lagra
          </button>
        )}
      </form>
    </section>
  );
}

export function Rad({
  a,
  busy,
  onStatus,
  onEdit,
  onRemove,
}: {
  a: PlanAction;
  busy: boolean;
  onStatus: (s: PlanStatus) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [asking, ask] = useState(false);
  return (
    <li id={`tiltak-${a.id}`} aria-busy={busy}>
      <span className={PRIORITY[a.priority][0]}>{PRIORITY[a.priority][1]}</span>
      <div className="tp-tekst">
        <b>{a.title}</b>
        <small>
          {[
            who(a),
            a.status === 'done'
              ? `Gjennomført ${planDay(a.done_on)}`
              : a.due_on
                ? `Frist ${planDay(a.due_on)}`
                : 'Utan frist',
            areaName(a.area),
          ].join(' · ')}
          {a.overdue && <span className="tp-sein"> · Over fristen</span>}
        </small>
        {(a.reason || a.detail || a.outcome || a.note) && (
          <details>
            <summary>Meir om tiltaket</summary>
            {a.reason && (
              <p>
                <span className="tp-ord">Bakgrunn:</span> {a.reason}
              </p>
            )}
            {a.detail && <p>{a.detail}</p>}
            {a.outcome && (
              <p>
                <span className="tp-ord">
                  {a.status === 'accepted' || a.status === 'dropped' ? 'Grunngjeving' : 'Resultat'}:
                </span>{' '}
                {a.outcome}
              </p>
            )}
            {a.note && (
              <p className="tp-notat">
                <span className="tp-ord">Til oss:</span> {a.note}
              </p>
            )}
          </details>
        )}
      </div>
      <div className="tp-knappar">
        {asking ? (
          <>
            <button
              type="button"
              className="btn sm fare"
              disabled={busy}
              onClick={() => {
                ask(false);
                onRemove();
              }}
            >
              Slett
            </button>
            <button type="button" className="btn sm ghost" onClick={() => ask(false)}>
              Behald
            </button>
          </>
        ) : (
          <>
            <select
              aria-label={`Status: ${a.title}`}
              value={a.status}
              disabled={busy}
              onChange={(e) => onStatus(e.target.value as PlanStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PLAN_STATUS[s]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn sm"
              aria-label={`Endre: ${a.title}`}
              onClick={onEdit}
            >
              Endre
            </button>
            <button
              type="button"
              className="ikonknapp"
              aria-label={`Slett: ${a.title}`}
              onClick={() => ask(true)}
            >
              <Icon name="slett" small />
            </button>
          </>
        )}
      </div>
    </li>
  );
}
