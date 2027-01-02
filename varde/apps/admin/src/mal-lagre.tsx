// «Lagre som mal» (2.46): what somebody has made for one client becomes a template for the next. What Varde writes, the
// numbers, the pictures and the name of the client stay behind; the text somebody has written goes along, so it is shown
// here to be looked over.
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { type DocNode, plain, walk } from '@varde/schema/report-doc';
import { malAv, type MalSlag } from '@varde/schema/report-mal';
import { mutate } from './api.js';
import { ErrorMessage } from './queries.js';
import { Dialog } from './samtale-start.js';
import { type Mal, malarKey, malUrl } from './studio-models.js';
import './samtale.css';
import './mal.css';

/** The own words that go along: each paragraph and heading once. */
function words(doc: DocNode): string[] {
  const out = new Set<string>();
  for (const n of walk(doc))
    if (n.type === 'paragraph' || n.type === 'heading') {
      const t = plain(n).trim();
      if (t) out.add(t);
    } else if (typeof n.attrs?.notat === 'string') out.add(`Notat: ${n.attrs.notat}`);
  return [...out];
}

export function MalLagre({
  doc,
  kind,
  name,
  onDone,
  onClose,
}: {
  doc: DocNode;
  kind: MalSlag;
  /** The client: its name becomes {{kunde}}. */
  name: string;
  onDone: (mal: Mal) => void;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const [title, setTitle] = useState('');
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const mal = useMemo(() => malAv(doc, kind, { kunde: name }), [doc, kind, name]);
  const said = useMemo(() => words(mal), [mal]);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      const made = await mutate<Mal>(malUrl(), 'POST', {
        ...{ kind, name: title.trim(), about: about.trim(), doc: mal },
      });
      await queries.invalidateQueries({ queryKey: malarKey });
      onDone(made);
    } catch (e) {
      setError(e as Error);
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Lagre som mal"
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (title.trim() && !busy) void save();
      }}
      footer={
        <>
          <ErrorMessage error={error} />
          <span className="sm-dlg-knappar">
            <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy || !title.trim()}>
              {busy ? 'Lagrar …' : 'Lagre malen'}
            </button>
          </span>
        </>
      }
    >
      <div className="ml-felt">
        <label htmlFor="ml-namn">Namn</label>
        <input
          id="ml-namn"
          type="text"
          maxLength={120}
          autoFocus
          placeholder={kind === 'rapport' ? 'Rapport til hotell' : 'Statusmøte, kort'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="ml-felt">
        <label htmlFor="ml-om">Når passar han? (valfritt)</label>
        <input
          id="ml-om"
          type="text"
          maxLength={300}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
        />
      </div>
      <p className="sm-dlg-tekst">
        Oppsettet og grafane blir med. Funna, tala, bileta og namnet på kunden blir ikkje med.
      </p>
      {said.length > 0 && (
        <div className="ml-tekst">
          <b>Denne teksten blir med. Sjå til at han ikkje handlar om kunden.</b>
          <ul>
            {said.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
