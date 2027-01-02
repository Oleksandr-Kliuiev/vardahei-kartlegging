// «Rapportmalar» (2.46, in «Skjema og lister»): the library of templates for reports and presentations. Each is shown as
// it looks for a firm that does not exist. Those that come with Varde are copied before they are changed; a template is
// used by copying it, so nothing here changes what a client has.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Bibliotek } from './bibliotek.js';
import { Icon } from './icons.js';
import { DokBilete } from './mal-bilete.js';
import { EKSEMPEL } from './mal-eksempel.js';
import { follow, goTo } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { Dialog } from './samtale-start.js';
import { useToast } from './shell.js';
import { lagDokument, type Mal, malarKey, malUrl, useMalar } from './studio-models.js';
import './tiltak.css';
import './samtale.css';
import './mal.css';

const DELAR = [
  ['rapport', 'Rapportar'],
  ['presentasjon', 'Presentasjonar'],
] as const;

export const malTo = (id: string) => `/admin/surveys/malar/${id}`;
/** «Standardrapport (kopi)», and the next number when there is one. */
export function kopiNamn(name: string, taken: readonly string[]): string {
  const base = `${name.replace(/ \(kopi(?: \d+)?\)$/, '').slice(0, 108)} (kopi`;
  for (let n = 1; ; n++) {
    const next = `${base}${n > 1 ? ` ${n}` : ''})`;
    if (!taken.includes(next)) return next;
  }
}

export function MalarPage() {
  const read = useMalar();
  const queries = useQueryClient();
  const toast = useToast();
  const [shown, setShown] = useState<Mal | null>(null);
  const [asking, ask] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const all = read.data?.templates ?? [];
  const refresh = () => queries.invalidateQueries({ queryKey: malarKey });
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e as Error);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const copy = (t: Mal) =>
    run(async () => {
      const name = kopiNamn(
        t.name,
        all.filter((x) => x.kind === t.kind).map((x) => x.name),
      );
      const made = await mutate<Mal>(malUrl(), 'POST', {
        ...{ kind: t.kind, name, about: t.about, doc: t.doc },
      });
      goTo(malTo(made.id));
    });
  const remove = (t: Mal) =>
    run(async () => {
      ask(null);
      await mutate(`${malUrl(t.id)}?version=${encodeURIComponent(t.updated_at!)}`, 'DELETE');
      toast(`«${t.name}» er sletta.`, {
        label: 'Angre',
        run: () =>
          void run(async () => {
            const { kind, name, about, doc } = t;
            await mutate(malUrl(), 'POST', { kind, name, about, doc });
          }),
      });
    });
  const kort = (t: Mal) => {
    const { doc } = lagDokument(t, EKSEMPEL);
    return (
      <li key={t.id} className="mal-kort">
        <button
          type="button"
          className={`mal-bilete ${t.kind}`}
          aria-label={`Sjå malen «${t.name}»`}
          onClick={() => setShown(t)}
        >
          <DokBilete client="" doc={doc} kind={t.kind} />
        </button>
        <div className="mal-om">
          <h3>{t.name}</h3>
          <p>
            {t.about || (t.updated_at ? `Endra ${shortDate(t.updated_at)} av ${t.updated_by}` : '')}
          </p>
        </div>
        <div className="mal-gjer">
          {asking === t.id ? (
            <>
              <button type="button" className="btn sm fare" onClick={() => void remove(t)}>
                Slett
              </button>
              <button type="button" className="btn sm" onClick={() => ask(null)}>
                Behald
              </button>
            </>
          ) : (
            <>
              {!t.standard && (
                <a
                  className="btn sm"
                  href={malTo(t.id)}
                  aria-label={`Endre: ${t.name}`}
                  onClick={(e) => follow(e, malTo(t.id))}
                >
                  Endre
                </a>
              )}
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                aria-label={`Lag kopi av: ${t.name}`}
                onClick={() => void copy(t)}
              >
                {t.standard ? 'Lag min eigen' : 'Kopier'}
              </button>
              {!t.standard && (
                <button
                  type="button"
                  className="ikonknapp"
                  aria-label={`Slett: ${t.name}`}
                  onClick={() => ask(t.id)}
                >
                  <Icon name="slett" small />
                </button>
              )}
            </>
          )}
        </div>
      </li>
    );
  };
  return (
    <Bibliotek current="/admin/surveys/malar">
      <p className="under bib-ingress">
        Oppsett for rapportar og presentasjonar. Vel ein mal i rapporten til kunden eller under «Til
        kunden», så kjem funna, tiltaka og tala på plass av seg sjølv. Her er dei viste med tal frå
        ei oppdikta verksemd.
      </p>
      <ErrorMessage error={read.error ?? error} />
      {read.isPending && <p role="status">Hentar malane …</p>}
      {read.data &&
        DELAR.map(([kind, name]) => (
          <section key={kind} aria-labelledby={`malar-${kind}`}>
            <h2 className="mal-del" id={`malar-${kind}`}>
              {name}
            </h2>
            <ul className="mal-nett">{all.filter((t) => t.kind === kind).map(kort)}</ul>
          </section>
        ))}
      {shown && (
        <Dialog
          wide
          title={shown.name}
          onClose={() => setShown(null)}
          onSubmit={(e) => {
            e.preventDefault();
            void copy(shown);
          }}
          footer={
            <span className="sm-dlg-knappar">
              <button type="button" className="btn ghost" onClick={() => setShown(null)}>
                Lukk
              </button>
              {shown.standard ? (
                <button className="btn primary" disabled={busy}>
                  Lag min eigen
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => goTo(malTo(shown.id))}>
                  Endre malen
                </button>
              )}
            </span>
          }
        >
          {shown.about && <p className="sm-dlg-tekst">{shown.about}</p>}
          <div
            className={`mv-flate ${shown.kind}`}
            tabIndex={0}
            role="img"
            aria-label="Malen med eksempel"
          >
            <DokBilete client="" doc={lagDokument(shown, EKSEMPEL).doc} kind={shown.kind} all />
          </div>
        </Dialog>
      )}
    </Bibliotek>
  );
}
