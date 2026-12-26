// «klar» under the report builder (2.24, the concept's `teiknKlar`): three lines, «Eg har lese gjennom
// rapporten», «Lagre som PDF». After an export (2.29): whether the report has gone to the client, with
// «Merk som sendt» and «Angre», as the round report has it (sendt.tsx). Varde sends nothing itself.
import { Icon } from './icons.js';
import { longDate } from './overview.js';
import type { klar } from './rapport-models.js';

export interface Sending {
  /** The report has been saved as PDF at least once: only then can it be marked as sent. */
  exported: boolean;
  version?: number | null;
  sent: { by: string | null; at: string } | null;
  busy: boolean;
  onSent: (sent: boolean) => void;
}

export function Klar({
  gate,
  read,
  busy,
  sending,
  onRead,
  onPdf,
  onText,
  onNext,
}: {
  gate: ReturnType<typeof klar>;
  read: boolean;
  busy: boolean;
  sending: Sending;
  onRead: (v: boolean) => void;
  onPdf: () => void;
  /** Copies the words for the e-mail (2.42). */
  onText: () => void;
  onNext: () => void;
}) {
  const line = (ok: boolean, text: string) => (
    <li key={text}>
      <span className={ok ? 'ok' : 'mangel'}>
        <Icon name={ok ? 'hake' : 'varsel'} small />
      </span>
      <span>{text}</span>
    </li>
  );
  const sent = sending.sent;
  const approved = gate.count - gate.drafts - gate.missing;
  return (
    <section tabIndex={-1} className="kort klar" aria-label="Klar til sending">
      <div className="kort-innhald">
        {gate.count > 0 && (
          <div className="klar-steg" aria-live="polite">
            <span>Godkjende kommentarar</span>
            <b>
              {approved} av {gate.count}
            </b>
            <span className="klar-spor" aria-hidden="true">
              <i style={{ transform: `scaleX(${approved / gate.count})` }} />
            </span>
          </div>
        )}
        <ul className="sjekk">
          {line(gate.count > 0, `${gate.count} funn er med i rapporten`)}
          {gate.count > 0 &&
            line(
              !gate.missing,
              gate.missing ? `${gate.missing} manglar kommentar` : 'Alle har kommentar',
            )}
          {gate.count > 0 &&
            line(
              !gate.drafts,
              gate.drafts
                ? `${gate.drafts} utkast er ikkje ${gate.drafts === 1 ? 'godkjent' : 'godkjende'}`
                : 'Ingen utkast ventar',
            )}
        </ul>
        <div className="klar-rad">
          <label className="hake">
            <input
              type="checkbox"
              checked={read}
              disabled={!gate.ready || busy}
              onChange={(e) => onRead(e.target.checked)}
            />
            <span>Eg har lese gjennom rapporten</span>
          </label>
          <button
            type="button"
            className="btn primary"
            disabled={!gate.ready || !read || busy}
            onClick={onPdf}
          >
            <Icon name="ned" small />
            Lagre som PDF
          </button>
        </div>
        {!(gate.ready && read) && (
          <p className="muted klar-hint">
            {gate.ready ? (
              'Hak av at du har lese gjennom, så kan du lagre.'
            ) : (
              <button type="button" className="linkbtn" onClick={onNext}>
                {!gate.count
                  ? 'Vel minst eitt funn'
                  : gate.missing
                    ? 'Gå til den første kommentaren som manglar'
                    : 'Gå til det første utkastet'}
              </button>
            )}
          </p>
        )}
        {(sending.exported || sent) && (
          <div className="klar-rad klar-sendt">
            {sending.version && <strong>Versjon {sending.version}</strong>}
            <span role="status" className={sent ? 'chip ok' : 'chip warn'}>
              {sent && <Icon name="hake" small />}
              {sent ? `Sendt ${longDate(new Date(sent.at))}` : 'Ikkje sendt'}
            </span>
            <div className="klar-knappar">
              {!sent && (
                <button type="button" className="btn sm" onClick={onText}>
                  Kopier e-posttekst
                </button>
              )}
              {/* One button that changes its word, so the focus stays where it was. */}
              <button
                type="button"
                className={sent ? 'linkbtn' : 'btn sm'}
                disabled={sending.busy}
                aria-label={sent ? 'Angre at rapporten er sendt' : undefined}
                onClick={() => sending.onSent(!sent)}
              >
                {sent ? 'Angre' : 'Merk som sendt'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
