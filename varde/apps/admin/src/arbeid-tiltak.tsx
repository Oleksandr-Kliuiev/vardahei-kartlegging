// A measure that is due or late (2.35): what became of it, or a new day. What was done is written here, because
// the client reads it in the plan. The rest of a measure is changed in the plan itself.
import { useRef, useState } from 'react';
import { mutate } from './api.js';
import { Avklart, Sagt, useKept, Val, type WorkOf } from './arbeid-delar.js';
import { follow } from './nav.js';
import { todayValue } from './overview.js';
import { Panel } from './panel.js';
import { ErrorMessage } from './queries.js';
import {
  planUrl,
  PLAN_STATUS,
  type PlanAction,
  type PlanStatus,
  usePlan,
  waits,
  who,
} from './tiltak-models.js';
import { kortDag } from './norsk.js';

const CHOICES = ['open', 'doing', 'done'] as const;

export function TiltakPanel({ job, said, finish, turn, onClose, kept }: WorkOf<'measure'>) {
  const plan = usePlan(job.client);
  const [id] = job.ids;
  const action = plan.data?.actions.find((a) => a.id === id);
  const [status, setStatus] = useState<PlanStatus>('done');
  const outcome = useKept(kept, `measure:${id ?? ''}`);
  const [due, setDue] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  // The measure as it was when somebody began to write: a change made on another screen since is refused by the
  // server and shown here, never written over.
  const begun = useRef<PlanAction | undefined>(undefined);
  begun.current ??= action;
  const text = outcome.value ?? action?.outcome ?? '';
  const day = due ?? action?.due_on ?? '';
  const missing = status === 'done' && !text.trim();
  // What somebody else has settled meanwhile is not next.
  const rest = job.ids.slice(1).filter((x) => {
    const other = plan.data?.actions.find((a) => a.id === x);
    return !other || waits(other.status);
  });
  const onward = rest.length ? { ...job, ids: rest } : null;
  const settled = action && !busy && !waits(action.status);
  const to = `/admin/clients/${job.client}/tiltaksplan`;
  async function save() {
    const was = begun.current;
    if (!action || !was) return;
    if (missing) {
      setAsked(true);
      document.getElementById('arb-gjort')?.focus();
      return;
    }
    const put = (version: string, body: object) =>
      mutate<{ version: string }>(`${planUrl(job.client)}/actions/${action.id}`, 'PUT', {
        version,
        ...body,
      });
    setBusy(true);
    setFailed(null);
    try {
      const { version } = await put(
        was.version,
        status === 'done'
          ? { status, outcome: text.trim(), done_on: todayValue() }
          : { status, due_on: day || null },
      );
      await finish(
        {
          text:
            status === 'done'
              ? `«${action.title}» er gjennomført.`
              : `«${action.title}»: ${PLAN_STATUS[status].toLowerCase()}${day ? `, frist ${kortDag(day)}` : ''}.`,
          undo: () =>
            put(version, {
              status: was.status,
              outcome: was.outcome,
              due_on: was.due_on,
              ...(was.done_on ? { done_on: was.done_on } : {}),
            }),
        },
        onward,
      );
      // What was written about how it was done stays until it is done.
      if (status === 'done') outcome.drop();
    } catch (e) {
      setFailed(e as Error);
      // As it is now, on the screen: the next «Lagre» is of that.
      await plan.refetch();
      begun.current = undefined;
      setBusy(false);
    }
  }
  return (
    <Panel
      title={action?.title ?? 'Tiltak'}
      busy={busy}
      still={!!said}
      onClose={onClose}
      footer={
        settled || (plan.data && !action) ? (
          <Avklart
            next={rest.length ? 'neste' : undefined}
            onNext={() => turn(onward!)}
            onClose={onClose}
          >
            {action
              ? `Status er alt sett: ${PLAN_STATUS[action.status].toLowerCase()}.`
              : 'Tiltaket finst ikkje i planen lenger.'}
          </Avklart>
        ) : (
          <>
            <button
              type="button"
              className="btn primary"
              disabled={busy || !action}
              onClick={() => void save()}
            >
              {rest.length ? 'Lagre, vis neste' : 'Lagre'}
            </button>
            {rest.length > 0 && (
              <small className="under">
                {rest.length === 1 ? 'Eitt til' : `${rest.length} til`} hos kunden
              </small>
            )}
            <ErrorMessage error={failed} />
          </>
        )
      }
    >
      <Sagt said={said} />
      <ErrorMessage error={plan.error} />
      {!plan.data && !plan.error && <p role="status">Hentar tiltaket …</p>}
      {action && (
        <>
          <p className="under">
            {[
              plan.data!.client.name,
              who(action),
              action.due_on ? `frist ${kortDag(action.due_on)}` : 'utan frist',
            ].join(' · ')}
          </p>
          {settled ? (
            action.outcome && <p>«{action.outcome}»</p>
          ) : (
            <>
              <fieldset className="arb-gruppe">
                <legend>Status</legend>
                {CHOICES.map((s) => (
                  <Val
                    key={s}
                    name="arb-status"
                    checked={status === s}
                    onChange={() => setStatus(s)}
                  >
                    {PLAN_STATUS[s]}
                  </Val>
                ))}
              </fieldset>
              {status === 'done' ? (
                <label className="arb-felt">
                  <span>Kva vart gjort, og korleis er det kontrollert?</span>
                  <textarea
                    id="arb-gjort"
                    className="input"
                    rows={4}
                    maxLength={2000}
                    value={text}
                    aria-invalid={(asked && missing) || undefined}
                    aria-describedby="arb-gjort-hint"
                    onChange={(e) => outcome.set(e.target.value)}
                  />
                  <small
                    id="arb-gjort-hint"
                    className={asked && missing ? 'felt-feil' : undefined}
                    role={asked && missing ? 'alert' : undefined}
                  >
                    {asked && missing
                      ? 'Skriv kort kva som vart gjort. Kunden ser det i planen.'
                      : 'Kunden ser det i planen.'}
                  </small>
                </label>
              ) : (
                <label className="arb-felt">
                  <span>Frist</span>
                  <input
                    className="input"
                    type="date"
                    value={day}
                    onChange={(e) => setDue(e.target.value)}
                  />
                  {day !== '' && day < todayValue() && (
                    <small>
                      Fristen er over. Set ein ny dag, så er tiltaket ikkje lenger seint.
                    </small>
                  )}
                </label>
              )}
            </>
          )}
          <a className="lenkje" href={to} onClick={(e) => follow(e, to)}>
            Akseptere risikoen, ta tiltaket ut eller endre resten: opne planen
          </a>
        </>
      )}
    </Panel>
  );
}
