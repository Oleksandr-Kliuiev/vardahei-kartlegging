// «Til rapport og plan» (2.34, decision 3 of 23.12): the measures of the chosen findings, read and changed
// before they go on. Reading them here is the approval: the same words stand in the client report and in the
// plan. A measure nobody has words for yet has to be written; what was typed stays when the panel closes.
import { useState } from 'react';
import { type FindingRow, takeOn } from './funnliste-models.js';
import { Panel } from './panel.js';
import { ErrorMessage } from './queries.js';
import { NivaMerke } from './sprak-val.js';
import { kortDag } from './norsk.js';
import { plural } from './tiltak-models.js';

/** What is typed for a finding, and the words it was typed over. */
export interface Skrive {
  text: string;
  from: string;
}

export function TilPlan({
  client,
  name,
  rows,
  texts,
  onText,
  onClose,
  onDone,
  onStale,
}: {
  client: string;
  name: string;
  rows: readonly FindingRow[];
  texts: ReadonlyMap<string, Skrive>;
  onText: (key: string, said: Skrive) => void;
  onClose: () => void;
  /** The list is new when it answers, so the panel closes over rows that say what they are now. */
  onDone: (r: { added: number; unread: number; asked: number }) => Promise<void>;
  /** Something had changed: the rows are read again, with what is typed kept. */
  onStale: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [asked, setAsked] = useState(false);
  const textOf = (r: FindingRow) => texts.get(r.key)?.text ?? r.advice;
  const empty = rows.filter((r) => !textOf(r).trim());
  async function send() {
    if (empty[0]) {
      setAsked(true);
      document.getElementById(`tiltak-${empty[0].key}`)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onDone(
        await takeOn(
          client,
          rows.map((row) => ({ row, text: textOf(row) })),
        ),
      );
    } catch (e) {
      setError(e as Error);
      await onStale();
      setBusy(false);
    }
  }
  return (
    <Panel
      title={`${plural(rows.length, 'tiltak', 'tiltak')} til ${name}`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void send()}>
            {busy ? 'Legg til …' : `Legg til ${rows.length} i rapport og plan`}
          </button>
          <ErrorMessage error={error} />
        </>
      }
    >
      <p>Les gjennom tiltaka. Kunden ser desse orda i planen og i rapporten.</p>
      <ul className="til-plan">
        {rows.map((r) => {
          const id = `tiltak-${r.key}`;
          const missing = asked && !textOf(r).trim();
          const typed = texts.get(r.key);
          return (
            <li key={r.key}>
              <NivaMerke level={r.level} />
              <label htmlFor={id}>
                {r.title}
                {r.place && ` (${r.place})`}
              </label>
              {r.detail && <small>{r.detail}</small>}
              <textarea
                id={id}
                className="input"
                rows={2}
                maxLength={4000}
                placeholder="Kva skal gjerast?"
                value={textOf(r)}
                aria-invalid={missing || undefined}
                aria-describedby={missing ? `${id}-feil` : undefined}
                onChange={(e) =>
                  onText(r.key, { text: e.target.value, from: typed?.from ?? r.advice })
                }
              />
              {typed && typed.from !== r.advice && r.advice && (
                <small>I rapporten står det no: «{r.advice}»</small>
              )}
              {missing && (
                <small className="felt-feil" id={`${id}-feil`}>
                  Skriv kva som skal gjerast.
                </small>
              )}
              <small>Vardahei IT · frist {kortDag(r.due_on)}</small>
            </li>
          );
        })}
      </ul>
      <p className="under">Kven og når kan du endre i tiltaksplanen etterpå.</p>
    </Panel>
  );
}
