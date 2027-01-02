// «Mal» over the report (2.46): another layout for it from the library, or this one kept for the next client. A template
// is put in as one step in the editor: the report is saved as after any other change, and «Angre» brings back what was.
import { type RefObject, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Node } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import type { DocNode } from '@varde/schema/report-doc';
import { Icon } from './icons.js';
import { MalLagre } from './mal-lagre.js';
import { MalVeljar } from './mal-veljar.js';
import { goTo } from './nav.js';
import { Nedtrekk } from './nedtrekk.js';
import { json } from './rapport-skjema.js';
import { useToast } from './shell.js';

/** All of the document for another one, as one step. */
export function byt(editor: Editor, doc: DocNode) {
  const next = Node.fromJSON(editor.schema, doc);
  next.check();
  const { state } = editor;
  const tr = closeHistory(state.tr).replaceWith(0, state.doc.content.size, next.content);
  // In the first words, not on the picture over them.
  const start = Selection.findFrom(tr.doc.resolve(0), 1, true);
  if (start) tr.setSelection(start);
  editor.view.dispatch(tr);
}

export function RapportMal({
  client,
  name,
  editor,
  before,
  onUsed,
}: {
  client: string;
  name: string;
  editor: RefObject<Editor | null>;
  /** What is typed is saved first: the template is filled by the server with what stands there. */
  before: () => Promise<boolean>;
  onUsed: (mal: string) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState<'vel' | 'lagre' | null>(null);
  const [doc, setDoc] = useState<DocNode | null>(null);
  const choose = () =>
    void before().then((ok) =>
      ok ? setOpen('vel') : toast('Endringane er ikkje lagra. Sjekk tilkoplinga, og prøv igjen.'),
    );
  return (
    <>
      <Nedtrekk
        label="Mal"
        className="vt vt-ord"
        knapp={
          <>
            <Icon name="mal" small />
            <span className="vt-ordet">Mal</span>
          </>
        }
      >
        {(close) => (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => {
                close();
                choose();
              }}
            >
              <Icon name="mal" small />
              Vel mal …
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                close();
                if (!editor.current) return;
                setDoc(json(editor.current.state.doc));
                setOpen('lagre');
              }}
            >
              <Icon name="pluss" small />
              Lagre som mal …
            </button>
          </>
        )}
      </Nedtrekk>
      {/* Over the whole page: the tools stand in a layer of their own, under the menu. */}
      {open &&
        createPortal(
          <>
            {open === 'vel' && (
              <MalVeljar
                client={client}
                kind="rapport"
                title="Vel mal for rapporten"
                action="Bruk malen"
                note="Funna, tiltaka og tekstane til dei følgjer med. Anna tekst du har lagt til sjølv, blir bytt ut. Du kan angre."
                onClose={() => setOpen(null)}
                onUse={(next, mal) => {
                  setOpen(null);
                  if (!editor.current) return;
                  byt(editor.current, next);
                  onUsed(mal.name);
                }}
              />
            )}
            {open === 'lagre' && doc && (
              <MalLagre
                doc={doc}
                kind="rapport"
                name={name}
                onClose={() => setOpen(null)}
                onDone={(mal) => {
                  setOpen(null);
                  toast(`Malen «${mal.name}» er lagra.`, {
                    label: 'Sjå malane',
                    run: () => goTo('/admin/surveys/malar'),
                  });
                }}
              />
            )}
          </>,
          document.body,
        )}
    </>
  );
}
