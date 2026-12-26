// The way out of the report (2.24, one approval since 2.43): «Eg har lese gjennom rapporten», «Lagre som PDF», and
// whether it has gone to the client, with «Merk som sendt» and «Angre», as the round report has it (sendt.tsx).
// Varde sends nothing itself.
import { Icon } from './icons.js';
import { longDate } from './overview.js';

export interface Sending {
  /** The report has been saved as PDF at least once: only then can it be marked as sent. */
  exported: boolean;
  version: number | null;
  sent: { by: string | null; at: string } | null;
  /** The day an earlier version went, when this one has not. */
  previous: string | null;
  onSent: (sent: boolean) => void;
}

export function Klar({
  notes,
  read,
  busy,
  sending,
  onRead,
  onPdf,
  onText,
}: {
  /** How many things there are to look at: said, never in the way. */
  notes: number;
  read: boolean;
  busy: boolean;
  sending: Sending;
  onRead: (v: boolean) => void;
  onPdf: () => void;
  /** Copies the words for the e-mail (2.42). */
  onText: () => void;
}) {
  const sent = sending.sent;
  return (
    <section tabIndex={-1} className="kort klar" aria-label="Klar til sending">
      <label className="hake">
        <input type="checkbox" checked={read} onChange={(e) => onRead(e.target.checked)} />
        <span>
          Eg har lese gjennom rapporten
          {notes > 0 && !read && (
            <small>
              {notes === 1
                ? 'Éin ting er verd å sjå på først.'
                : `${notes} ting er verde å sjå på først.`}
            </small>
          )}
        </span>
      </label>
      <button
        type="button"
        className="btn primary"
        disabled={!read || busy}
        title={read ? undefined : 'Hak av at du har lese gjennom, så kan du lagre.'}
        onClick={onPdf}
      >
        <Icon name="ned" small />
        Lagre som PDF
      </button>
      {sending.previous && !sent && (
        <p className="under klar-hint">
          Kunden har versjonen du sende {sending.previous}. Det du har endra sidan, får dei når du
          lagrar og sender ein ny.
        </p>
      )}
      {(sending.exported || sent) && (
        <div className="klar-sendt">
          <span role="status" className={sent ? 'chip ok' : 'chip warn'}>
            {sent && <Icon name="hake" small />}
            {sending.version && `Versjon ${sending.version} · `}
            {sent ? `sendt ${longDate(new Date(sent.at))}` : 'ikkje sendt'}
          </span>
          <span className="klar-knappar">
            {!sent && (
              <button type="button" className="btn sm" onClick={onText}>
                Kopier e-posttekst
              </button>
            )}
            {/* One button that changes its word, so the focus stays where it was. */}
            <button
              type="button"
              className={sent ? 'linkbtn' : 'btn sm'}
              disabled={busy}
              aria-label={sent ? 'Angre at rapporten er sendt' : undefined}
              onClick={() => sending.onSent(!sent)}
            >
              {sent ? 'Angre' : 'Merk som sendt'}
            </button>
          </span>
        </div>
      )}
    </section>
  );
}
