// A saved version of the client's report (2.41), as the client was given it: read it, print it again, and mark it
// as sent when somebody remembers that it was. Nothing in it changes with the sources.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { RapportDokument } from './rapport-dokument.js';
import { markVersion, useVersion } from './rapport-models.js';
import './innsikt.css';
import './rapport-dokument.css';
import './kunde-rapport.css';

export function RapportVersjon({ client, version }: { client: string; version: number }) {
  const kept = useVersion(client, version);
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const v = kept.data;
  if (!v)
    return kept.error ? (
      <ErrorMessage error={kept.error} />
    ) : (
      <p role="status">Hentar rapporten …</p>
    );
  const day = v.exported.at.slice(0, 10);
  async function mark(sent: boolean) {
    setBusy(true);
    setError(null);
    try {
      await markVersion(client, version, sent);
      await queries.invalidateQueries({ queryKey: innsiktKey(client) });
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  function print() {
    const before = document.title;
    // The title becomes the suggested file name.
    document.title = `Rapport ${v!.client.name} ${day}`;
    try {
      window.print();
    } finally {
      document.title = before;
    }
  }
  return (
    <>
      <section className="rapport-versjon" aria-labelledby="versjon-tittel">
        <div className="versjon-topp">
          <div>
            <h2 id="versjon-tittel">Rapporten frå {longDate(new Date(v.exported.at))}</h2>
            <p className="under">
              Slik kunden fekk han. Han endrar seg ikkje når nye svar eller funn kjem.
            </p>
          </div>
          <div className="versjon-val-knappar">
            {v.sent ? (
              <span className="chip ok">
                <Icon name="hake" small />
                Sendt {longDate(new Date(v.sent.at))}
              </span>
            ) : (
              <span className="chip">Ikkje merkt som sendt</span>
            )}
            <button
              type="button"
              className={v.sent ? 'linkbtn' : 'btn'}
              disabled={busy}
              aria-label={v.sent ? 'Angre at rapporten er sendt' : undefined}
              onClick={() => void mark(!v.sent)}
            >
              {v.sent ? 'Angre' : 'Merk som sendt'}
            </button>
            <button type="button" className="btn primary" onClick={print}>
              <Icon name="ned" small />
              Lagre som PDF
            </button>
          </div>
        </div>
        <ErrorMessage error={error} />
        <div className="versjon-ark">
          <RapportDokument client={client} doc={v.sheet.doc} />
        </div>
      </section>
      <div className="rapport-utskrift" aria-hidden="true">
        <RapportDokument client={client} doc={v.sheet.doc} />
      </div>
    </>
  );
}
