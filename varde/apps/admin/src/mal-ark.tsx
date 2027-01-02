// A template of a report is written here (2.46): a sheet with places for the parts of the report, and what somebody
// wants to say to every client between them. The same schema and the same tools as the report itself.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Editor, getSchema } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { FLETT, type Material } from '@varde/schema/report-mal';
import { BlokkEigne, harEigne } from './blokk-eigne.js';
import { useGrafRute } from './graf-rute.js';
import { Icon, type IconName } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import { Blokker, blokkNo, flyttSteg, namn, slett, vald } from './rapport-blokk.js';
import { put, setInnSlag, SLAG } from './rapport-sett-inn.js';
import { FLETT_NAMN, json, utvidingar } from './rapport-skjema.js';
import type { StudioLagring } from './studio-lagring.js';
import { ALT } from './tast.js';
import { TekstVerktoy, useEditorState } from './tekst-verktoy.js';
import './rapport-dokument.css';
import './kunde-rapport.css';
import './lysbilete.css';

export function MalArk({ store, material }: { store: StudioLagring; material: Material }) {
  const host = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [broken, setBroken] = useState(false);
  const graf = useGrafRute({
    editor,
    client: null,
    eksempel: material.grafar,
    onPut: (node) => editor && put(editor, node),
  });
  const endre = useRef(graf.endre);
  useLayoutEffect(() => {
    endre.current = graf.endre;
  });
  useEffect(() => {
    const extensions = utvidingar('', 'rapport', material.grafar);
    try {
      Node.fromJSON(getSchema(extensions), store.local.doc).check();
    } catch {
      setBroken(true);
      return;
    }
    const made = new Editor({
      element: host.current!,
      extensions: [...extensions, Blokker],
      content: store.local.doc,
      injectCSS: false,
      editorProps: {
        attributes: {
          class: 'kr-ark',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': 'Malen',
          lang: 'nn',
          spellcheck: 'true',
        },
        handleDoubleClickOn: (_, __, node) => {
          if (node.type.name !== 'graf') return false;
          requestAnimationFrame(() => endre.current());
          return true;
        },
      },
      onUpdate: ({ editor: now }) => store.edit({ doc: json(now.state.doc) }),
    });
    setEditor(made);
    return () => {
      made.destroy();
      setEditor(null);
    };
  }, [store, material]);
  return (
    <div className="redaktor mal-ark">
      {broken && (
        <p role="alert" className="felt-feil">
          Malen kan ikkje visast i denne utgåva av Varde. Last sida på nytt.
        </p>
      )}
      {editor && <Verktoy editor={editor} onGraf={() => graf.ny()} onEndreGraf={graf.endre} />}
      {graf.rute}
      <div className="ark-plass">
        <div ref={host} />
      </div>
    </div>
  );
}

function Verktoy({
  editor,
  onGraf,
  onEndreGraf,
}: {
  editor: Editor;
  onGraf: () => void;
  onEndreGraf: () => void;
}) {
  useEditorState(editor);
  const b = blokkNo(editor.state);
  const here = new Set<string>();
  editor.state.doc.descendants((n) => {
    if (n.type.name === 'flett') here.add(String(n.attrs['kva']));
  });
  const act = (name: string, icon: IconName, tr: Transaction | null, keys = '') => (
    <button
      type="button"
      className="vt"
      aria-label={name}
      title={keys ? `${name} (${keys})` : name}
      disabled={!tr}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (tr) editor.view.dispatch(tr);
        editor.view.focus();
      }}
    >
      <Icon name={icon} small />
    </button>
  );
  const what = b ? namn(b) : '';
  return (
    <div className="verktoylinje">
      <TekstVerktoy editor={editor} label="Verktøy for malen">
        <Nedtrekk
          label="Set inn"
          className="vt vt-ord"
          knapp={
            <>
              <Icon name="pluss" small />
              Set inn
            </>
          }
        >
          {(close) => (
            <div className="sett-inn">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  close();
                  onGraf();
                }}
              >
                <Icon name="graf" small />
                Graf
              </button>
              {SLAG.map(([k, name, icon]) => (
                <button
                  key={k}
                  type="button"
                  className="btn"
                  onClick={() => {
                    close();
                    setInnSlag(editor, k);
                  }}
                >
                  <Icon name={icon} small />
                  {name}
                </button>
              ))}
            </div>
          )}
        </Nedtrekk>
        <Nedtrekk
          label="Del av rapporten"
          className="vt vt-ord"
          knapp={
            <>
              <Icon name="dok" small />
              Del av rapporten
            </>
          }
        >
          {(close) =>
            FLETT.map((kva) => (
              <button
                key={kva}
                type="button"
                className="btn"
                // A part is in one place: the report follows it there.
                disabled={here.has(kva)}
                onClick={() => {
                  close();
                  put(editor, editor.schema.nodes['flett']!.create({ kva }));
                }}
              >
                <Icon name={here.has(kva) ? 'hake' : 'pluss'} small />
                {FLETT_NAMN[kva][0]}
              </button>
            ))
          }
        </Nedtrekk>
      </TekstVerktoy>
      <div className="vt-rad to">
        {b && vald(editor.state) ? (
          <>
            <span className="vt-gruppe vt-blokk">
              {act(`Flytt ${what} opp`, 'oppover', flyttSteg(editor.state, b, -1), `${ALT}↑`)}
              {act(`Flytt ${what} ned`, 'nedover', flyttSteg(editor.state, b, 1), `${ALT}↓`)}
              {act(`Slett ${what}`, 'slett', slett(editor.state, b))}
            </span>
            {harEigne(editor) && <BlokkEigne editor={editor} onGraf={onEndreGraf} />}
          </>
        ) : (
          <p className="vt-hint">
            Dei stipla felta blir fylte med rapporten til kunden. Skriv {'{{kunde}}'} der namnet
            skal stå.
          </p>
        )}
      </div>
    </div>
  );
}
