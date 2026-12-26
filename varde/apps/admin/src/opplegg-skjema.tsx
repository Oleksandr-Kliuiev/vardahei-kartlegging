// The dialogs of «Opplegg» (2.32): adding activities — any of the usual ones or something of one's own, for
// one client or many at once — and changing one. The usual ones are a start and not a whole: each has its own
// interval, and none has to be there.
import { type FormEvent, useState } from 'react';
import { mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { Kundeval } from './kundeval.js';
import type { Client } from './models.js';
import { mayLeave } from './nav.js';
import { type ClientActivity, KIND, type Kind, KINDS } from './opplegg-models.js';
import { useSurveys } from './queries.js';
import { Dialog } from './samtale-start.js';
import { plural } from './tiltak-models.js';
import './tiltak.css';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
/** A whole number of months from what was typed; null is once. */
const months = (t: string) => (t.trim() ? Number(t) : null);
const wrong = (t: string) => {
  const n = months(t);
  return n !== null && (!Number.isInteger(n) || n < 1 || n > 120);
};
const MONTHS_ERROR =
  'Skriv talet på månader som eit heilt tal mellom 1 og 120, eller lat feltet stå tomt.';

interface Line {
  kind: Kind;
  title: string;
  months: string;
  first: string;
}
const USUAL: Line[] = [
  { kind: 'runde', title: KIND.runde.title, months: '6', first: '' },
  { kind: 'samtale', title: KIND.samtale.title, months: '12', first: '' },
  { kind: 'teknisk', title: KIND.teknisk.title, months: '12', first: '' },
  { kind: 'rapport', title: KIND.rapport.title, months: '', first: '' },
  { kind: 'anna', title: '', months: '', first: '' },
];

export function LeggTilOpplegg({
  client,
  clients,
  onClose,
  onSaved,
}: {
  /** One client; without it the clients are chosen here. */
  client?: string;
  clients?: readonly Client[];
  onClose: () => void;
  onSaved: (said: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [on, setOn] = useState<ReadonlySet<number>>(new Set());
  const [lines, setLines] = useState(USUAL);
  const surveys = useSurveys();
  const [template, setTemplate] = useState('');
  const change = (i: number, part: Partial<Line>) => {
    setLines(lines.map((l, j) => (i === j ? { ...l, ...part } : l)));
    // Writing in a line is choosing it.
    setOn(new Set([...on, i]));
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    const to = client ? [client] : chosen;
    const picked = lines.filter((_, i) => on.has(i));
    if (!to.length) return setError('Vel minst éin kunde.');
    if (!picked.length) return setError('Vel minst éin aktivitet.');
    if (picked.some((l) => !l.title.trim())) return setError('Skriv kva aktiviteten er.');
    if (picked.some((l) => wrong(l.months))) return setError(MONTHS_ERROR);
    setBusy(true);
    setError('');
    try {
      const out = await mutate<{ added: number; skipped: number }>(
        '/api/admin/activities',
        'POST',
        {
          clients: to,
          activities: picked.map((l) => ({
            kind: l.kind,
            title: l.title,
            every_months: months(l.months),
            next_on: l.first || null,
            template: l.kind === 'runde' ? template || null : null,
          })),
        },
      );
      onSaved(
        `${plural(out.added, 'aktivitet', 'aktivitetar')} lagt til.${
          out.skipped ? ` ${out.skipped} fanst frå før.` : ''
        }`,
      );
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={client ? 'Legg til i opplegget' : 'Planlegg for fleire kundar'}
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      footer={
        <>
          {error && (
            <p className="sm-dlg-feil" role="alert">
              {error}
            </p>
          )}
          <span className="sm-dlg-knappar">
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy}>
              Legg til
            </button>
          </span>
        </>
      }
    >
      {!client && (
        <Kundeval clients={clients ?? []} chosen={chosen} onChange={setChosen} legend="Kundar" />
      )}
      <p className="sm-dlg-hint">
        Vel det som passar. Utan tal på månader er det éin gong. Utan dag tel Varde frå sist det
        vart gjort.
      </p>
      <ul className="op-val">
        {lines.map((l, i) => {
          const name = l.title || KIND[l.kind].word;
          return (
            <li key={i} data-vald={on.has(i)}>
              <label className="op-kva">
                <input
                  type="checkbox"
                  checked={on.has(i)}
                  onChange={(e) => {
                    const next = new Set(on);
                    if (e.target.checked) next.add(i);
                    else next.delete(i);
                    setOn(next);
                  }}
                />
                <b>{KIND[l.kind].word}</b>
              </label>
              <div className="op-felt">
                <input
                  type="text"
                  maxLength={160}
                  aria-label={`Namn: ${KIND[l.kind].word}`}
                  placeholder="Til dømes øving, kurs eller statusmøte"
                  value={l.title}
                  onChange={(e) => change(i, { title: e.target.value })}
                />
                <label>
                  <span>Kvar … månad</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    aria-label={`Kor mange månader mellom: ${name}`}
                    value={l.months}
                    onChange={(e) => change(i, { months: e.target.value })}
                  />
                </label>
                <label>
                  <span>Neste dag</span>
                  <input
                    type="date"
                    aria-label={`Neste dag: ${name}`}
                    value={l.first}
                    onChange={(e) => change(i, { first: e.target.value })}
                  />
                </label>
              </div>
              {l.kind === 'runde' && on.has(i) && (
                <select
                  aria-label="Skjema for undersøkinga"
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  <option value="">Kva skjema som helst</option>
                  {(surveys.data ?? [])
                    .filter((s) => s.audience !== 'interview')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name ?? s.title ?? s.key}
                      </option>
                    ))}
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

export function EndreAktivitet({
  client,
  activity: a,
  onClose,
  onSaved,
}: {
  client: string;
  activity: ClientActivity;
  onClose: () => void;
  onSaved: (said: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, ask] = useState(false);
  const surveys = useSurveys();
  const draft = useFormDraft(
    null,
    {
      title: a.title,
      kind: a.kind,
      template: a.template?.id ?? '',
      months: a.every_months === null ? '' : String(a.every_months),
      next_on: a.next_on ?? '',
      last_on: a.last_on ?? '',
      paused: a.paused,
      note: a.note,
    },
    busy,
    undefined,
    'aktivitet',
  );
  // The version it was opened with: what somebody else saves meanwhile is refused, not written over.
  const [version] = useState(a.version);
  const v = draft.value;
  const url = `/api/admin/clients/${client}/activities/${a.id}`;
  const close = () => {
    if (mayLeave('aktivitet')) onClose();
  };
  async function send(work: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      draft.finish();
      onSaved(said);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.title.trim()) return setError('Skriv kva aktiviteten er.');
    if (wrong(v.months)) return setError(MONTHS_ERROR);
    void send(
      () =>
        mutate(url, 'PUT', {
          version,
          title: v.title,
          kind: v.kind,
          template: v.kind === 'runde' ? v.template || null : null,
          every_months: months(v.months),
          next_on: v.next_on || null,
          last_on: v.last_on || null,
          paused: v.paused,
          note: v.note,
        }),
      'Lagra.',
    );
  }
  return (
    <Dialog
      title="Endre aktiviteten"
      busy={busy}
      onClose={close}
      onSubmit={submit}
      footer={
        <>
          {error && (
            <p className="sm-dlg-feil" role="alert">
              {error}
            </p>
          )}
          <span className="sm-dlg-knappar">
            <button
              type="button"
              className="btn fare op-slett"
              disabled={busy}
              onClick={() => {
                if (!asking) return ask(true);
                void send(
                  () => mutate(`${url}?version=${encodeURIComponent(version)}`, 'DELETE'),
                  'Teken ut av opplegget.',
                );
              }}
            >
              {asking ? 'Ja, ta han ut' : 'Ta ut'}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={close}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy}>
              Lagre
            </button>
          </span>
        </>
      }
    >
      <div className="tp-felt">
        <label htmlFor="oa-tittel">Kva</label>
        <input
          id="oa-tittel"
          type="text"
          maxLength={160}
          value={v.title}
          onChange={(e) => draft.field('title')(e.target.value)}
        />
      </div>
      <div className="tp-par">
        <div className="tp-felt">
          <label htmlFor="oa-mnd">Månader mellom</label>
          <input
            id="oa-mnd"
            type="text"
            inputMode="numeric"
            maxLength={3}
            value={v.months}
            aria-describedby="oa-mnd-hint"
            onChange={(e) => draft.field('months')(e.target.value)}
          />
          <small id="oa-mnd-hint">Tomt: éin gong.</small>
        </div>
        <div className="tp-felt">
          <label htmlFor="oa-neste">Neste dag</label>
          <input
            id="oa-neste"
            type="date"
            value={v.next_on}
            aria-describedby="oa-neste-hint"
            onChange={(e) => draft.field('next_on')(e.target.value)}
          />
          <small id="oa-neste-hint">Tomt: Varde tel frå sist.</small>
        </div>
      </div>
      <div className="tp-par">
        <div className="tp-felt">
          <label htmlFor="oa-slag">Varde ser at det er gjort frå</label>
          <select
            id="oa-slag"
            value={v.kind}
            onChange={(e) => draft.field('kind')(e.target.value as Kind)}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {k === 'anna' ? 'Ingen stad, eg merkar sjølv' : KIND[k].word}
              </option>
            ))}
          </select>
        </div>
        <div className="tp-felt">
          <label htmlFor="oa-sist">Gjort utanom Varde</label>
          <input
            id="oa-sist"
            type="date"
            value={v.last_on}
            onChange={(e) => draft.field('last_on')(e.target.value)}
          />
        </div>
      </div>
      {v.kind === 'runde' && (
        <div className="tp-felt">
          <label htmlFor="oa-skjema">Skjema</label>
          <select
            id="oa-skjema"
            value={v.template}
            onChange={(e) => draft.field('template')(e.target.value)}
          >
            <option value="">Kva skjema som helst</option>
            {(surveys.data ?? [])
              .filter((s) => s.audience !== 'interview')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name ?? s.title ?? s.key}
                </option>
              ))}
          </select>
        </div>
      )}
      <label className="op-pause">
        <input
          type="checkbox"
          checked={v.paused}
          onChange={(e) => draft.field('paused')(e.target.checked)}
        />
        Pause: ikkje minn om dette
      </label>
      <div className="tp-felt">
        <label htmlFor="oa-notat">Til oss</label>
        <textarea
          id="oa-notat"
          rows={2}
          maxLength={2000}
          value={v.note}
          onChange={(e) => draft.field('note')(e.target.value)}
        />
      </div>
    </Dialog>
  );
}
