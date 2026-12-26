// The rows and the texts of a technical review (2.30): a finding or a recommended step with what can be done
// with it, and the four texts of the summary in one form.
import { useRef, useState } from 'react';
import { ApiError } from './api.js';
import { useFormDraft } from './form-draft.js';
import { Icon } from './icons.js';
import { ErrorMessage } from './queries.js';
import { areaName } from './rapport-models.js';
import { type FindingRow, PRIORITY, type Review } from './tiltak-models.js';

export function Rader({
  list,
  locked,
  busy,
  onEdit,
  onRemove,
}: {
  list: FindingRow[];
  locked: boolean;
  busy: boolean;
  onEdit: (row: FindingRow) => void;
  onRemove: (row: FindingRow) => void;
}) {
  const [asking, ask] = useState<string | null>(null);
  return (
    <ul className="tp-liste">
      {list.map((f) => {
        const [cls, word] = PRIORITY[f.priority];
        const advice = f.advice.trim() === f.title.trim() ? '' : f.advice;
        return (
          <li key={f.id}>
            <span className={cls}>{word}</span>
            <div className="tp-tekst">
              <b>{f.title}</b>
              <small>{[areaName(f.area), f.place].filter(Boolean).join(' · ')}</small>
              {f.detail && <p>{f.detail}</p>}
              {advice ? (
                <p>
                  <span className="tp-ord">Tilråding:</span> {advice}
                </p>
              ) : (
                !f.advice && (
                  <p className="tp-manglar">Manglar tilråding, så det blir ikkje eit tiltak.</p>
                )
              )}
              {(f.highlight || f.in_plan) && (
                <span className="tp-merke">
                  {f.highlight && <span className="chip accent">I rapporten</span>}
                  {f.in_plan && <span className="chip accent">I planen</span>}
                </span>
              )}
            </div>
            {!locked && (
              <div className="tp-knappar">
                {asking === f.id ? (
                  <>
                    <button
                      type="button"
                      className="btn sm fare"
                      disabled={busy}
                      onClick={() => {
                        ask(null);
                        onRemove(f);
                      }}
                    >
                      Slett
                    </button>
                    <button type="button" className="btn sm ghost" onClick={() => ask(null)}>
                      Behald
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={`Endre: ${f.title}`}
                      onClick={() => onEdit(f)}
                    >
                      Endre
                    </button>
                    <button
                      type="button"
                      className="ikonknapp"
                      aria-label={`Slett: ${f.title}`}
                      onClick={() => ask(f.id)}
                    >
                      <Icon name="slett" small />
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const TEXTS = [
  ['summary', 'Samandrag', 'Det viktigaste i to–tre setningar.'],
  [
    'in_order',
    'Dette er i orden',
    'Det kunden gjer bra, eitt punkt per linje. Står i kunderapporten.',
  ],
  [
    'unchecked',
    'Ikkje kontrollert og opne spørsmål',
    'Eitt punkt per linje. Står i kunderapporten.',
  ],
  ['scope', 'Kva de såg på, og korleis', 'Skanning, samtale, verktøy og dato.'],
] as const;

type TextKey = (typeof TEXTS)[number][0];
interface Conflict {
  field: TextKey;
  current: string;
  message: string;
}

/** The four texts in one form: a review read from a report has most of them already. Each is saved against
 * what it said when the writing began; when somebody else was first, both texts are shown, and the person
 * chooses. */
export function Tekstar({
  review: r,
  locked,
  save,
  refresh,
}: {
  review: Review;
  locked: boolean;
  save: (fields: object) => Promise<unknown>;
  refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  // What a text said when the writing began, for the ones that are being written.
  const began = useRef<Partial<Record<TextKey, string>>>({});
  const initial = {
    summary: r.summary,
    in_order: r.in_order,
    unchecked: r.unchecked,
    scope: r.scope,
  };
  const draft = useFormDraft(null, initial, busy, undefined, 'tekstar');
  const changed = TEXTS.map(([k]) => k).filter((k) => draft.value[k] !== initial[k]);
  function write(k: TextKey, value: string) {
    if (draft.value[k] === initial[k]) began.current[k] = initial[k];
    draft.field(k)(value);
  }
  async function send() {
    setBusy(true);
    setError(null);
    setConflict(null);
    const values = Object.fromEntries(changed.map((k) => [k, draft.value[k].trim()]));
    try {
      await save({
        ...values,
        expect: Object.fromEntries(changed.map((k) => [k, began.current[k] ?? initial[k]])),
      });
      // As the server keeps them, so the form does not go on saying that something is unsaved.
      for (const k of changed) draft.field(k)(values[k] ?? '');
      began.current = {};
      await refresh();
    } catch (err) {
      const other = err instanceof ApiError ? (err.body as Partial<Conflict> | null) : null;
      if (other?.field && typeof other.current === 'string')
        setConflict({
          field: other.field,
          current: other.current,
          message: (err as Error).message,
        });
      else setError(err as Error);
    } finally {
      setBusy(false);
    }
  }
  if (locked && !TEXTS.some(([k]) => r[k])) return null;
  return (
    <section className="kort" aria-labelledby="tg-tekst">
      <div className="kort-hovud">
        <h2 id="tg-tekst">Oppsummering</h2>
      </div>
      <div className="kort-innhald">
        {locked ? (
          <dl className="tg-tekstar">
            {TEXTS.filter(([k]) => r[k]).map(([k, label]) => (
              <div key={k}>
                <dt>{label}</dt>
                <dd>{r[k]}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <form
            className="tg-skjema"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {TEXTS.map(([k, label, hint]) => (
              <div className="tp-felt" key={k}>
                <label htmlFor={`tg-${k}`}>{label}</label>
                <textarea
                  id={`tg-${k}`}
                  rows={4}
                  maxLength={4000}
                  value={draft.value[k]}
                  aria-describedby={`tg-${k}-hint`}
                  onChange={(e) => write(k, e.target.value)}
                />
                <small id={`tg-${k}-hint`}>{hint}</small>
                {conflict?.field === k && (
                  <div className="tg-konflikt" role="alert">
                    <p>{conflict.message} No står det:</p>
                    <blockquote>{conflict.current || 'Ingenting'}</blockquote>
                    <span className="sm-dlg-knappar">
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          draft.field(k)(conflict.current);
                          delete began.current[k];
                          setConflict(null);
                          void refresh();
                        }}
                      >
                        Bruk denne
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          began.current[k] = conflict.current;
                          void send();
                        }}
                      >
                        Behald min
                      </button>
                    </span>
                  </div>
                )}
              </div>
            ))}
            <div className="tg-lagre">
              <button className="btn primary" disabled={busy || !changed.length}>
                Lagre tekstane
              </button>
              <small role="status">{changed.length ? 'Ikkje lagra enno.' : 'Lagra.'}</small>
            </div>
            <ErrorMessage error={error} />
          </form>
        )}
      </div>
    </section>
  );
}
