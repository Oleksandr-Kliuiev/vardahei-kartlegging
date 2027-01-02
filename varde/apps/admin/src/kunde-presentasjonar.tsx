// The presentations of a client on «Til kunden» (2.47): what there is, and a new one from a template.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DocNode } from '@varde/schema/report-doc';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { DokBilete } from './mal-bilete.js';
import { MalVeljar } from './mal-veljar.js';
import { follow, goTo } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { decksUrl, type Mal, type Presentasjon, usePresentasjonar } from './studio-models.js';
import './kunde-til-kunden.css';

export function KundePresentasjonar({ client }: { client: string }) {
  const read = usePresentasjonar(client);
  const queries = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const to = (id: string) => `/admin/clients/${client}/presentasjon/${id}`;
  async function make(doc: DocNode, mal: Mal) {
    setBusy(true);
    setError(null);
    try {
      const title = mal.standard && mal.id === 'tom' ? 'Ny presentasjon' : mal.name;
      const made = await mutate<Presentasjon>(decksUrl(client), 'POST', { title, doc });
      void queries.invalidateQueries({ queryKey: innsiktKey(client) });
      goTo(to(made.id));
    } catch (e) {
      setError(e as Error);
      setBusy(false);
    }
  }
  const decks = read.data?.decks ?? [];
  return (
    <section className="kp" aria-labelledby="kunde-presentasjonar">
      <div className="kp-topp">
        <h2 id="kunde-presentasjonar">Presentasjonar</h2>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <Icon name="pluss" small />
          Ny presentasjon
        </button>
      </div>
      <ErrorMessage error={read.error} />
      {read.data && !decks.length && (
        <p className="under">
          Lysbilete til statusmøtet, med funna, tiltaka og tala til kunden på plass.
        </p>
      )}
      {decks.length > 0 && (
        <ul className="kp-liste">
          {decks.map((d) => (
            <li key={d.id}>
              <a href={to(d.id)} onClick={(e) => follow(e, to(d.id))}>
                <DokBilete client={client} doc={d.doc} kind="presentasjon" />
                <span className="kp-om">
                  <b>{d.title}</b>
                  <small>
                    {d.slides} lysbilete · endra {shortDate(d.updated_at)}
                  </small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <MalVeljar
          client={client}
          kind="presentasjon"
          title="Ny presentasjon"
          action={busy ? 'Lagar …' : 'Lag presentasjonen'}
          busy={busy}
          error={error}
          onUse={(doc, mal) => void make(doc, mal)}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}
