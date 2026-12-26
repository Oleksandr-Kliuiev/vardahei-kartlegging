// «Sjekklister» (2.30; in «Skjema og lister» since 2.36): the lists Vardahei starts a technical review from — one for a
// hotel, one for a shop, one for Microsoft 365, or none. A review takes a copy, so nothing here changes what
// was looked at before.
import { type FormEvent, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Bibliotek } from './bibliotek.js';
import { useFormDraft } from './form-draft.js';
import { Icon } from './icons.js';
import { mayLeave } from './nav.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import { type CheckList, SjekklisteFelt, useCheckLists } from './sjekkliste-felt.js';
import './tiltak.css';

export function SjekklisterPage() {
  const query = useCheckLists();
  const [open, setOpen] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [asking, ask] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const queries = useQueryClient();
  const toast = useToast();
  const refresh = () => queries.invalidateQueries({ queryKey: ['innsikt', 'check-lists'] });
  const show = (id: string | null, content = '') => {
    if (!mayLeave('sjekkliste')) return;
    setStart(content);
    setOpen(id);
  };
  const saved = (name: string) => {
    void refresh().then(() => {
      setOpen(null);
      toast(`«${name}» er lagra.`);
    });
  };
  const lists = query.data?.lists ?? [];
  return (
    <Bibliotek
      current="/admin/surveys/sjekklister"
      action={
        <button type="button" className="btn primary" onClick={() => show('ny')}>
          <Icon name="pluss" small />
          Ny sjekkliste
        </button>
      }
    >
      <p className="under bib-ingress">
        Punkta ein teknisk gjennomgang kan starte med. Lag så mange lister du treng. Ein gjennomgang
        tek ein kopi, så det du endrar her, endrar ikkje dei som finst.
      </p>
      <section className="kort" aria-labelledby="sl-tittel">
        <div className="kort-hovud">
          <h2 id="sl-tittel">Sjekklister ({lists.length})</h2>
        </div>
        <div className="kort-innhald">
          <ErrorMessage error={query.error ?? error} />
          {query.isPending && <p role="status">Hentar sjekklistene …</p>}
          {query.data && !lists.length && (
            <p className="under tg-ingress">
              Ingen eigne lister enno. Ein gjennomgang kan òg starte utan liste, og punkta kan
              endrast undervegs.
            </p>
          )}
          {open === 'ny' && (
            <ListeSkjema start={start} onClose={() => setOpen(null)} onSaved={saved} />
          )}
          <ul className="sl-liste">
            {lists.map((l) => (
              <li key={l.id}>
                {open === l.id ? (
                  <ListeSkjema list={l} start="" onClose={() => setOpen(null)} onSaved={saved} />
                ) : (
                  <>
                    <div className="tp-tekst">
                      <b>{l.name}</b>
                      <small>
                        {l.points} punkt{l.updated_by && ` · sist endra av ${l.updated_by}`}
                      </small>
                    </div>
                    <div className="tp-knappar">
                      {asking === l.id ? (
                        <>
                          <button
                            type="button"
                            className="btn sm fare"
                            onClick={() => {
                              ask(null);
                              setError(null);
                              mutate(
                                `/api/admin/check-lists/${l.id}?version=${encodeURIComponent(l.version)}`,
                                'DELETE',
                              )
                                .then(() => toast(`«${l.name}» er sletta.`))
                                .catch((e: unknown) => setError(e as Error))
                                .finally(() => void refresh());
                            }}
                          >
                            Slett
                          </button>
                          <button type="button" className="btn sm" onClick={() => ask(null)}>
                            Behald
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn sm"
                            aria-label={`Endre: ${l.name}`}
                            onClick={() => show(l.id)}
                          >
                            Endre
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            aria-label={`Lag kopi av: ${l.name}`}
                            onClick={() => show('ny', l.content)}
                          >
                            Kopier
                          </button>
                          <button
                            type="button"
                            className="ikonknapp"
                            aria-label={`Slett: ${l.name}`}
                            onClick={() => ask(l.id)}
                          >
                            <Icon name="slett" small />
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Bibliotek>
  );
}

function ListeSkjema({
  list,
  start,
  onClose,
  onSaved,
}: {
  list?: CheckList;
  start: string;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // The version it was opened with: a change made elsewhere meanwhile is refused, not written over.
  const [seen] = useState(list);
  const draft = useFormDraft(
    null,
    { name: seen?.name ?? '', content: seen?.content ?? start },
    busy,
    undefined,
    'sjekkliste',
  );
  const v = draft.value;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await mutate(
        `/api/admin/check-lists${seen ? `/${seen.id}` : ''}`,
        seen ? 'PUT' : 'POST',
        seen ? { ...v, version: seen.version } : v,
      );
      draft.finish();
      onSaved(v.name.trim());
    } catch (err) {
      setError(err as Error);
      setBusy(false);
    }
  }
  return (
    <form className="tg-skjema sl-skjema" onSubmit={(e) => void submit(e)}>
      <div className="tp-felt">
        <label htmlFor="sl-namn">Namn</label>
        <input
          id="sl-namn"
          type="text"
          maxLength={120}
          required
          value={v.name}
          placeholder="Hotell, butikk, Microsoft 365"
          onChange={(e) => draft.field('name')(e.target.value)}
        />
      </div>
      <SjekklisteFelt
        id="sl-punkt"
        value={v.content}
        except={seen?.id}
        onChange={draft.field('content')}
      />
      <div className="tg-lagre">
        <button className="btn primary" disabled={busy || !v.name.trim()}>
          Lagre lista
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            if (mayLeave('sjekkliste')) onClose();
          }}
        >
          Avbryt
        </button>
      </div>
      <ErrorMessage error={error} />
    </form>
  );
}
