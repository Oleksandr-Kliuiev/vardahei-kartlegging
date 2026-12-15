import { useState } from 'react';
import { useDraftGuard } from './nav.js';
import { mutate } from './api.js';
import { ErrorMessage } from './queries.js';

export function HandoverForm({ client, company }: { client: string; company: string }) {
  const [reason, setReason] = useState(''),
    [recipient, setRecipient] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const [result, setResult] = useState<{ handover_id: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [attempted, setAttempted] = useState(false);
  useDraftGuard(
    !copied && (busy || !!result || (!attempted && (!!reason.trim() || !!recipient.trim()))),
  );
  async function create() {
    setBusy(true);
    setCopied(false);
    setAttempted(false);
    setResult(null);
    setError(null);
    try {
      setResult(
        await mutate(`/api/admin/clients/${client}/handover`, 'POST', { reason, recipient }),
      );
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Noko gjekk gale.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="handover" aria-labelledby="handover-tittel">
      <h2 id="handover-tittel">Lever data tilbake til kunden</h2>
      <strong>{company} · alle rundar</strong>
      <p>
        Bruk dette ved skriftleg krav frå kunden. Fila inneheld svar frå alle rundar, leiarsvar,
        samtalar med «Eige notat», høgdepunkt, godkjende kommentarar i rapporten, dokumenta i
        rapportbanken og publiserte samla tal.
      </p>
      <label>
        Grunngjeving{' '}
        <textarea
          aria-label="Grunngjeving for utlevering"
          value={reason}
          readOnly={busy || !!result}
          onChange={(e) => {
            setAttempted(false);
            setCopied(false);
            setReason(e.target.value);
          }}
        />
      </label>
      <label>
        Mottakar{' '}
        <input
          aria-label="Mottakar"
          value={recipient}
          readOnly={busy || !!result}
          onChange={(e) => {
            setAttempted(false);
            setCopied(false);
            setRecipient(e.target.value);
          }}
        />
      </label>
      <button
        disabled={busy || !!result || !reason.trim() || !recipient.trim()}
        onClick={() => {
          void create();
        }}
      >
        Lag kryptert fil
      </button>
      <ErrorMessage error={error} />
      {result && (
        <div role="status">
          <p>
            Passordet blir vist berre her: <code>{result.password}</code>. Ta vare på det og send
            det til mottakaren gjennom ein annan kanal.
          </p>
          <p>Fila kan lastast ned éin gong innan ti minutt. Ho kan opnast med 7-Zip.</p>
          <p>Passordet og lenkja forsvinn når du startar nedlastinga.</p>
          <label className="stadfest-passord">
            <input type="checkbox" checked={copied} onChange={(e) => setCopied(e.target.checked)} />
            Eg har teke vare på passordet
          </label>
          {copied && (
            <a
              href={`/api/admin/handover/${result.handover_id}.zip`}
              onClick={(event) => {
                const click = event.nativeEvent;
                setTimeout(() => {
                  if (click.defaultPrevented) return;
                  setResult(null);
                  setAttempted(true);
                }, 0);
              }}
            >
              Last ned kryptert ZIP
            </a>
          )}
        </div>
      )}
      {attempted && (
        <p role="status">
          Fann du ikkje fila i nedlastingane? Lag ei ny kryptert fil og ta vare på det nye
          passordet.
        </p>
      )}
    </section>
  );
}
