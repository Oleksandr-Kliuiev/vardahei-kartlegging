// The parts of «Tiltaksplan» (2.31): how far it is, what is ready for the plan, one measure, and folded under them the
// figures and what was agreed with the client.
import { type FormEvent, useState } from 'react';
import { mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { ErrorMessage } from './queries.js';
import { kortDag } from './norsk.js';
import { Merke } from './sprak-val.js';
import {
  type Plan,
  PLAN_STATUS,
  type PlanAction,
  type PlanStatus,
  planUrl,
  plural,
  PRIORITIES,
  PRIORITY,
  PRIORITY_MARK,
  type Priority,
  STATUSES,
  who,
} from './tiltak-models.js';
import { useToast } from './shell.js';
import { Meir } from './widgets.js';

const Prioritet = ({ p }: { p: Priority }) => (
  <Merke cls={PRIORITY_MARK[p]}>
    {PRIORITY[p][1]}
    <span className="sr-only"> prioritet</span>
  </Merke>
);

/** «2 av 10 gjennomførte» with its line; nothing while there is nothing to do. */
export function Framgang({ plan }: { plan: Plan }) {
  const p = plan.progress;
  if (!p.total) return <p className="plan-framgang">Kva som skal gjerast, av kven og når.</p>;
  const pct = Math.round((100 * p.done) / p.total);
  return (
    <div className="plan-framgang">
      <p>
        <b>
          {p.done} av {p.total}
        </b>{' '}
        {p.total === 1 ? 'gjennomført' : 'gjennomførte'}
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
      {p.overdue > 0 && <span className="chip danger">{p.overdue} over fristen</span>}
    </div>
  );
}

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
    <section aria-labelledby="tp-klare">
      <div className="plan-hovud">
        <h2 id="tp-klare">
          Klare for planen <span className="tal">{plan.candidates.length}</span>
        </h2>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !chosen.length}
          onClick={() => onFill({ tech: ids('tech'), report: ids('report') })}
        >
          Legg til {chosen.length}
        </button>
      </div>
      <ul className="kort tp-velje">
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
            <Prioritet p={c.priority} />
            <small className="tp-frist">Frist {kortDag(c.due_on)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Tala({ plan }: { plan: Plan }) {
  const p = plan.progress;
  const c = plan.checks;
  return (
    <Meir title="Kor langt er de komne?" facts={`${p.total - p.done - p.accepted} står att`}>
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
                <Merke cls={PRIORITY_MARK[x]}>{PRIORITY[x][1]}</Merke>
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
    </Meir>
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
  const facts =
    [
      (p.agreed_with || p.agreed_on) &&
        ['Avtalt', p.agreed_with && `med ${p.agreed_with}`, p.agreed_on && kortDag(p.agreed_on)]
          .filter(Boolean)
          .join(' '),
      p.next_review_on && `Neste statusmøte ${kortDag(p.next_review_on)}`,
    ]
      .filter(Boolean)
      .join(' · ') || 'Ikkje avtalt enno';
  return (
    <Meir title="Avtalen med kunden" facts={dirty ? 'Ikkje lagra' : facts} start={dirty} keep>
      <form className="tp-avtale" onSubmit={(e) => void submit(e)}>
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
    </Meir>
  );
}

/** One measure: its name opens all of it, and how far it is can be said right here. */
export function Rad({
  a,
  busy,
  onStatus,
  onEdit,
}: {
  a: PlanAction;
  busy: boolean;
  onStatus: (s: PlanStatus) => void;
  onEdit: () => void;
}) {
  const facts = (
    <small>
      {[
        who(a),
        a.status === 'done'
          ? `gjort ${kortDag(a.done_on)}`
          : a.due_on
            ? `frist ${kortDag(a.due_on)}`
            : 'utan frist',
      ].join(' · ')}
      {a.overdue && <span className="tp-sein"> · Over fristen</span>}
    </small>
  );
  return (
    <li id={`tiltak-${a.id}`} aria-busy={busy}>
      <Prioritet p={a.priority} />
      <div className="tp-tekst">
        <button
          type="button"
          className="tp-namn"
          aria-label={`Endre: ${a.title}`}
          title="Opne tiltaket"
          onClick={onEdit}
        >
          {a.title}
        </button>
        {a.reason || a.detail || a.outcome || a.note ? (
          <details>
            <summary title="Meir om tiltaket">{facts}</summary>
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
        ) : (
          facts
        )}
      </div>
      <span className="plan-status" data-status={a.status}>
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
      </span>
    </li>
  );
}
