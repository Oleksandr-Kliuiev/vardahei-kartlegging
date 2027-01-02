// A template is chosen here (2.46): the library to the left, and to the right the one that is chosen as it will be for
// this client, with its findings and its numbers. What the client has nothing of is said, not shown empty.
import { type ReactNode, useMemo, useState } from 'react';
import type { DocNode } from '@varde/schema/report-doc';
import type { MalSlag } from '@varde/schema/report-mal';
import { DokBilete } from './mal-bilete.js';
import { ErrorMessage } from './queries.js';
import { Dialog } from './samtale-start.js';
import { lagDokument, type Mal, manglarTekst, useMalar, useMaterial } from './studio-models.js';
import './samtale.css';
import './mal.css';

export function MalVeljar({
  client,
  kind,
  title,
  action,
  note,
  busy = false,
  error,
  onUse,
  onClose,
}: {
  client: string;
  kind: MalSlag;
  title: string;
  /** What the button says. */
  action: string;
  note?: ReactNode;
  busy?: boolean;
  error?: Error | null;
  onUse: (doc: DocNode, mal: Mal) => void;
  onClose: () => void;
}) {
  const malar = useMalar();
  const material = useMaterial(client);
  const [vald, setVald] = useState<string | null>(null);
  const list = useMemo(
    () => (malar.data?.templates ?? []).filter((t) => t.kind === kind),
    [malar.data, kind],
  );
  const now = list.find((t) => t.id === vald) ?? list[0];
  const made = useMemo(
    () => (now && material.data ? lagDokument(now, material.data) : null),
    [now, material.data],
  );
  const missing = made ? manglarTekst(made.manglar) : '';
  const own = list.filter((t) => !t.standard);
  const group = (name: string, some: readonly Mal[]) =>
    some.length > 0 && (
      <fieldset className="mv-gruppe">
        <legend>{name}</legend>
        {some.map((t) => (
          <label key={t.id}>
            <input
              type="radio"
              name="mal"
              checked={t.id === now?.id}
              onChange={() => setVald(t.id)}
            />
            <span>
              <b>{t.name}</b>
              {t.about && <small>{t.about}</small>}
            </span>
          </label>
        ))}
      </fieldset>
    );
  return (
    <Dialog
      wide
      title={title}
      busy={busy}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (made && now) onUse(made.doc, now);
      }}
      footer={
        <>
          <ErrorMessage error={error ?? null} />
          <span className="sm-dlg-knappar">
            <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy || !made}>
              {action}
            </button>
          </span>
        </>
      }
    >
      <ErrorMessage error={malar.error ?? material.error} />
      <div className="mv">
        <div className="mv-liste">
          {!malar.data && !malar.error && <p role="status">Hentar malane …</p>}
          {own.length > 0 && group('Våre malar', own)}
          {group(
            own.length ? 'Malar frå Varde' : 'Malar',
            list.filter((t) => t.standard),
          )}
        </div>
        <div className="mv-vis">
          <div
            className={`mv-flate ${kind}`}
            tabIndex={0}
            role="img"
            aria-label={now ? `Slik blir «${now.name}»` : undefined}
          >
            {made && <DokBilete client={client} doc={made.doc} kind={kind} all />}
          </div>
          {missing && <p className="under">{missing}</p>}
          {note && <p className="under">{note}</p>}
        </div>
      </div>
    </Dialog>
  );
}
