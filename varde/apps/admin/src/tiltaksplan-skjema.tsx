// One measure of the action plan (2.31) in a dialog: a new one, a change, or the way to a status that has to
// say something — what was done and how it was checked, or why a risk is accepted or a measure taken out.
import { type FormEvent, useState } from 'react';
import { mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { mayLeave } from './nav.js';
import { OmradeVal } from './omrade-val.js';
import { Dialog } from './samtale-start.js';
import {
  PARTIES,
  PARTY,
  PLAN_STATUS,
  type PlanAction,
  type PlanStatus,
  planUrl,
  PRIORITIES,
  PRIORITY,
  STATUSES,
  waits,
} from './tiltak-models.js';

const OUTCOME: Record<'done' | 'accepted' | 'dropped', [label: string, hint: string]> = {
  done: ['Kva vart gjort, og korleis er det kontrollert?', 'Kunden les dette på arket.'],
  accepted: [
    'Kvifor er risikoen akseptert, og av kven?',
    'Må fyllast ut. Kunden les dette på arket.',
  ],
  dropped: ['Kvifor er tiltaket teke ut?', 'Må fyllast ut. Kunden les dette på arket.'],
};
const two = (n: number) => String(n).padStart(2, '0');
const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export function TiltakSkjema({
  client,
  areas,
  action,
  status,
  onClose,
  onSaved,
}: {
  client: string;
  /** Areas in use in the plan. */
  areas: readonly string[];
  action?: PlanAction | undefined;
  /** The status the list was asked to change it to. */
  status?: PlanStatus | undefined;
  onClose: () => void;
  /** What was done, when the list alone does not show it. */
  onSaved: (said?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, ask] = useState(false);
  const draft = useFormDraft(
    null,
    {
      title: action?.title ?? '',
      detail: action?.detail ?? '',
      reason: action?.reason ?? '',
      priority: action?.priority ?? 'middels',
      area: action?.area ?? 'anna',
      party: action?.party ?? 'vardahei',
      person: action?.person ?? '',
      due_on: action?.due_on ?? '',
      status: status ?? action?.status ?? 'open',
      outcome: action?.outcome ?? '',
      done_on: action?.done_on ?? localToday(),
      note: action?.note ?? '',
    },
    busy,
    undefined,
    'tiltak',
  );
  const v = draft.value;
  const now = v.status;
  const close = () => {
    if (mayLeave('tiltak')) onClose();
  };
  const field = (k: keyof typeof v) => ({
    id: `tp-${k}`,
    value: v[k],
    onChange: (e: { target: { value: string } }) => draft.field(k)(e.target.value),
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.title.trim()) return setError('Skriv kva som skal gjerast.');
    if ((now === 'accepted' || now === 'dropped') && !v.outcome.trim())
      return setError(
        now === 'accepted'
          ? 'Skriv kvifor risikoen er akseptert, og av kven.'
          : 'Skriv kvifor tiltaket er teke ut av planen.',
      );
    setBusy(true);
    setError('');
    const { status: s, outcome, done_on, due_on, ...fields } = v;
    try {
      if (action)
        await mutate(`${planUrl(client)}/actions/${action.id}`, 'PUT', {
          version: action.version,
          ...fields,
          due_on: due_on || null,
          status: s,
          outcome,
          ...(s === 'done' ? { done_on: done_on || null } : {}),
        });
      else
        await mutate(`${planUrl(client)}/actions`, 'POST', { ...fields, due_on: due_on || null });
      draft.finish();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Noko gjekk gale. Prøv igjen.');
      setBusy(false);
    }
  }
  async function remove(a: PlanAction) {
    setBusy(true);
    setError('');
    try {
      await mutate(
        `${planUrl(client)}/actions/${a.id}?version=${encodeURIComponent(a.version)}`,
        'DELETE',
      );
      draft.finish();
      onSaved('Tiltaket er sletta.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Noko gjekk gale. Prøv igjen.');
      setBusy(false);
    }
  }
  const said = waits(now) ? null : OUTCOME[now];
  // Asked to change the status only: the rest of the measure stands folded under it.
  const rest = (
    <>
      <div className="tp-felt">
        <label htmlFor="tp-title">Kva skal gjerast?</label>
        <input type="text" maxLength={200} {...field('title')} />
      </div>
      <div className="tp-par">
        <div className="tp-felt">
          <label htmlFor="tp-party">Ansvarleg</label>
          <select {...field('party')}>
            {PARTIES.map((p) => (
              <option key={p} value={p}>
                {PARTY[p]}
              </option>
            ))}
          </select>
        </div>
        <div className="tp-felt">
          <label htmlFor="tp-person">Person</label>
          <input type="text" maxLength={120} {...field('person')} />
        </div>
        <div className="tp-felt">
          <label htmlFor="tp-due_on">Frist</label>
          <input type="date" {...field('due_on')} />
        </div>
        <div className="tp-felt">
          <label htmlFor="tp-priority">Prioritet</label>
          <select {...field('priority')}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY[p][1]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="tp-felt">
        <label htmlFor="tp-area">Område</label>
        <OmradeVal id="tp-area" value={v.area} known={areas} onChange={draft.field('area')} />
      </div>
      <details className="tp-meir" open={!!(action?.reason || action?.detail)}>
        <summary>Bakgrunn og skildring</summary>
        <div>
          <div className="tp-felt">
            <label htmlFor="tp-reason">Bakgrunn</label>
            <textarea rows={2} maxLength={1000} {...field('reason')} />
          </div>
          <div className="tp-felt">
            <label htmlFor="tp-detail">Skildring</label>
            <textarea rows={3} maxLength={4000} {...field('detail')} />
          </div>
        </div>
      </details>
      <div className="tp-felt">
        <label htmlFor="tp-note">Til oss</label>
        <textarea rows={2} maxLength={4000} aria-describedby="tp-note-hint" {...field('note')} />
        <small id="tp-note-hint">Kjem aldri med på arket til kunden.</small>
      </div>
    </>
  );
  return (
    <Dialog
      title={action ? (status ? action.title : 'Endre tiltaket') : 'Nytt tiltak'}
      busy={busy}
      onClose={close}
      onSubmit={(e) => void submit(e)}
      footer={
        <>
          {error && (
            <p className="sm-dlg-feil" role="alert">
              {error}
            </p>
          )}
          {asking && <p>Tiltaket blir borte frå planen og frå arket til kunden.</p>}
          <span className="sm-dlg-knappar">
            {action && !status && (
              <button
                type="button"
                className="btn fare op-slett"
                disabled={busy}
                onClick={() => (asking ? void remove(action) : ask(true))}
              >
                {asking ? 'Ja, slett tiltaket' : 'Slett'}
              </button>
            )}
            <button type="button" className="btn" disabled={busy} onClick={close}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy}>
              {action ? 'Lagre' : 'Legg til'}
            </button>
          </span>
        </>
      }
    >
      {action && (
        <div className={now === 'done' ? 'tp-par' : undefined}>
          <div className="tp-felt">
            <label htmlFor="tp-status">Status</label>
            <select {...field('status')}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PLAN_STATUS[s]}
                </option>
              ))}
            </select>
          </div>
          {now === 'done' && (
            <div className="tp-felt">
              <label htmlFor="tp-done_on">Gjennomført dato</label>
              <input type="date" max={localToday()} {...field('done_on')} />
            </div>
          )}
        </div>
      )}
      {action && said && (
        <div className="tp-felt">
          <label htmlFor="tp-outcome">{said[0]}</label>
          <textarea
            rows={3}
            maxLength={2000}
            aria-describedby="tp-outcome-hint"
            {...field('outcome')}
          />
          <small id="tp-outcome-hint">{said[1]}</small>
        </div>
      )}
      {status ? (
        <details className="tp-meir">
          <summary>Resten av tiltaket</summary>
          <div>{rest}</div>
        </details>
      ) : (
        rest
      )}
    </Dialog>
  );
}
