// A presentation is written here (2.47), slide by slide, on the slide itself: the strip to the left, the one that is
// worked on in the middle, and under it what only the one who holds it sees. The same editor makes the templates of the
// library (2.46), with places for the report where a client's own words would stand.
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Editor, getSchema } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { DocNode } from '@varde/schema/report-doc';
import { type Flett, hentDel, type Material } from '@varde/schema/report-mal';
import { BlokkEigne, harEigne } from './blokk-eigne.js';
import { useGrafRute } from './graf-rute.js';
import { Icon, type IconName } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import {
  blokkI,
  endreLys,
  flyttBlokk,
  LysBlokker,
  lysNo,
  nytt,
  settInn,
  slettBlokk,
} from './presentasjon-blokk.js';
import {
  BAKGRUNN,
  FRA_RAPPORTEN,
  LYS_SLAG,
  NYE_LYS,
  type NyttLys,
  OPPSETT,
} from './presentasjon-oppsett.js';
import { Stripe } from './presentasjon-stripe.js';
import { lapp } from './rapport-lapp.js';
import { json, utvidingar } from './rapport-skjema.js';
import { lastOpp } from './rapport-sett-inn.js';
import type { StudioLagring } from './studio-lagring.js';
import { ALT } from './tast.js';
import { TekstVerktoy, useEditorState } from './tekst-verktoy.js';
import './rapport-dokument.css';
import './lysbilete.css';
import './kunde-rapport.css';
import './presentasjon.css';

const picture = (files: FileList | undefined | null) =>
  [...(files ?? [])].find((f) => f.type.startsWith('image/'));
const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>) =>
  a.size === b.size && [...a].every((n) => b.has(n));

/** The slides with more on them than there is room for, or with a chart that is pressed flat. */
function fulle(editor: Editor): Set<number> {
  const out = new Set<number>();
  editor.view.dom.querySelectorAll<HTMLElement>(':scope > .ls').forEach((el, i) => {
    const flate = el.querySelector<HTMLElement>('.ls-flate');
    if (!flate?.clientHeight) return;
    const room = flate.clientHeight;
    const flat = [...flate.querySelectorAll<SVGElement>('.graf svg')].some((s) => {
      const r = s.getBoundingClientRect();
      return r.width > 0 && r.height < room * 0.16;
    });
    if (flate.scrollHeight > room + 2 || flat) out.add(i);
  });
  return out;
}

export function LysRedaktor({
  client,
  store,
  material,
  editorRef,
  onError,
}: {
  /** Null: a template. */
  client: string | null;
  store: StudioLagring;
  material: Material | undefined;
  editorRef: RefObject<Editor | null>;
  onError: (message: string) => void;
}) {
  const mal = client === null;
  /** The numbers a template is shown with: the same all the time it is open. */
  const [eksempel] = useState(() => (mal ? (material?.grafar ?? {}) : null));
  const host = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [broken, setBroken] = useState(false);
  const [full, setFull] = useState<ReadonlySet<number>>(new Set());
  const failed = useRef(onError);
  const put = (nodes: Node[]) => {
    if (!editor) return;
    editor.view.dispatch(settInn(editor.state, nodes));
    editor.view.focus();
  };
  const graf = useGrafRute({
    editor,
    client,
    ...(mal && material ? { eksempel: material.grafar } : {}),
    onPut: (node) => put([node]),
  });
  const endre = useRef(graf.endre);
  useLayoutEffect(() => {
    failed.current = onError;
    endre.current = graf.endre;
  });
  useEffect(() => {
    const extensions = utvidingar(client ?? '', 'presentasjon', eksempel);
    // An editor that does not know a block empties the whole of it, and saves that: then rather none.
    try {
      Node.fromJSON(getSchema(extensions), store.local.doc).check();
    } catch {
      setBroken(true);
      return;
    }
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (made.isDestroyed) return;
        const now = fulle(made);
        setFull((was) => (sameSet(was, now) ? was : now));
      });
    };
    const add = (f: File) =>
      void (client ? lastOpp(client, f) : Promise.reject(new Error(INGEN_BILETE))).then(
        (id) => {
          if (made.isDestroyed) return;
          const node = made.schema.nodes['bilete']!.create({ bilete: id, breidd: 100 });
          made.view.dispatch(settInn(made.state, [node]));
        },
        (e: Error) => failed.current(e.message),
      );
    const made: Editor = new Editor({
      element: host.current!,
      extensions: [...extensions, LysBlokker],
      content: store.local.doc,
      injectCSS: false,
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': mal ? 'Lysbileta i malen' : 'Lysbileta i presentasjonen',
          lang: 'nn',
          spellcheck: 'true',
        },
        handleDoubleClickOn: (_, __, node) => {
          if (node.type.name !== 'graf') return false;
          requestAnimationFrame(() => endre.current());
          return true;
        },
        handlePaste: (_, e) => {
          const f = picture(e.clipboardData?.files);
          if (!f || e.clipboardData?.getData('text/plain')) return false;
          add(f);
          return true;
        },
        handleDrop: (_, e) => {
          const f = picture(e.dataTransfer?.files);
          if (!f) return false;
          e.preventDefault();
          add(f);
          return true;
        },
        // The slides lie on each other: the browser must not scroll to one that is not seen.
        handleScrollToSelection: () => true,
      },
      onUpdate: ({ editor: now, transaction }) => {
        measure();
        if (!transaction.getMeta('lapp')) store.edit({ doc: json(now.state.doc) });
      },
    });
    const detach = store.attach((doc) => {
      const tr = lapp(made.state, Node.fromJSON(made.schema, doc));
      if (tr) made.view.dispatch(tr);
      measure();
    });
    editorRef.current = made;
    setEditor(made);
    measure();
    void document.fonts?.ready.then(measure);
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    seen?.observe(host.current!);
    return () => {
      cancelAnimationFrame(frame);
      seen?.disconnect();
      detach();
      editorRef.current = null;
      made.destroy();
      setEditor(null);
    };
  }, [client, mal, eksempel, store, editorRef]);

  const nyttLys = (slag: NyttLys) => {
    if (!editor) return;
    const make = NYE_LYS.find(([k]) => k === slag)![3];
    editor.view.dispatch(nytt(editor.state, make(), lysNo(editor.state).index));
    editor.view.focus();
    if (slag === 'graf') graf.ny();
    if (slag === 'bilete') file.current?.click();
  };
  return (
    <>
      {broken && (
        <p role="alert" className="felt-feil">
          Lysbileta kan ikkje visast i denne utgåva av Varde. Last sida på nytt.
        </p>
      )}
      {editor && (
        <Verktoy
          editor={editor}
          mal={mal}
          material={material}
          onPut={put}
          onGraf={() => graf.ny()}
          onEndreGraf={graf.endre}
          onBilete={() => file.current?.click()}
        />
      )}
      {graf.rute}
      <div className="pres-rom">
        <div className="pres-side">
          {editor && <Stripe editor={editor} full={full} />}
          <Nedtrekk
            label="Nytt lysbilete"
            className="btn pres-nytt"
            disabled={!editor}
            knapp={
              <>
                <Icon name="pluss" small />
                Nytt lysbilete
              </>
            }
          >
            {(close) =>
              NYE_LYS.filter(([k]) => !mal || k !== 'bilete').map(([k, name, icon]) => (
                <button
                  key={k}
                  type="button"
                  className="btn"
                  onClick={() => {
                    close();
                    nyttLys(k);
                  }}
                >
                  <Icon name={icon} small />
                  {name}
                </button>
              ))
            }
          </Nedtrekk>
        </div>
        <div className="pres-flate">
          <div className="ls-arbeid" ref={host} />
          {editor && <Under editor={editor} full={full} />}
        </div>
      </div>
      <input
        ref={file}
        type="file"
        className="sr-only"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Vel eit bilete"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f || !editor || !client) return;
          void lastOpp(client, f).then(
            (bilete) =>
              !editor.isDestroyed &&
              put([editor.schema.nodes['bilete']!.create({ bilete, breidd: 100 })]),
            (x: Error) => onError(x.message),
          );
        }}
      />
    </>
  );
}
const INGEN_BILETE = 'Ein mal har ikkje bilete. Set dei inn i presentasjonen til kunden.';

/** What stands under the slide: that it is too full, and the note. */
function Under({ editor, full }: { editor: Editor; full: ReadonlySet<number> }) {
  useEditorState(editor);
  const { index, node } = lysNo(editor.state);
  const tett = !!node.attrs['tett'];
  return (
    <>
      {full.has(index) && (
        <p className="pres-full" role="status">
          <Icon name="varsel" small />
          <span>
            Innhaldet får ikkje plass på lysbiletet.{' '}
            {tett ? 'Kort det ned, eller del det på to.' : 'Kort det ned, eller vel mindre tekst.'}
          </span>
          {!tett && (
            <button
              type="button"
              className="btn sm"
              onClick={() => editor.view.dispatch(endreLys(editor.state, index, { tett: true }))}
            >
              Mindre tekst
            </button>
          )}
        </p>
      )}
      <label className="pres-notat">
        <span>Notat til den som viser · står ikkje på lysbiletet</span>
        <textarea
          // Another slide is another note.
          key={String(node.attrs['key'])}
          rows={2}
          maxLength={4000}
          value={(node.attrs['notat'] as string | null) ?? ''}
          onChange={(e) =>
            editor.view.dispatch(endreLys(editor.state, index, { notat: e.target.value || null }))
          }
        />
      </label>
    </>
  );
}

function Verktoy({
  editor,
  mal,
  material,
  onPut,
  onGraf,
  onEndreGraf,
  onBilete,
}: {
  editor: Editor;
  mal: boolean;
  material: Material | undefined;
  onPut: (nodes: Node[]) => void;
  onGraf: () => void;
  onEndreGraf: () => void;
  onBilete: () => void;
}) {
  useEditorState(editor);
  const { state } = editor;
  const slide = lysNo(state);
  const b = blokkI(state);
  const from = (doc: DocNode) => editor.schema.nodeFromJSON(doc);
  const val = (
    key: string,
    name: string,
    icon: IconName,
    run: (() => void) | null,
    close: () => void,
  ) => (
    <button
      key={key}
      type="button"
      className="btn"
      disabled={!run}
      onClick={() => {
        close();
        run?.();
      }}
    >
      <Icon name={icon} small />
      {name}
    </button>
  );
  const fra = (kva: Flett, maks: number) =>
    mal
      ? [{ type: 'flett', attrs: { kva, ...(maks ? { maks } : {}) } }]
      : material
        ? hentDel(material, kva, maks)
        : [];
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
  const set = (attrs: object) => editor.view.dispatch(endreLys(editor.state, slide.index, attrs));
  return (
    <div className="verktoylinje">
      <TekstVerktoy editor={editor} label="Verktøy for lysbiletet">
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
              {val('graf', 'Graf', 'graf', onGraf, close)}
              {!mal && val('bilete', 'Bilete', 'bilete', onBilete, close)}
              {LYS_SLAG.map(([k, name, icon, make]) =>
                val(k, name, icon, () => onPut([from(make())]), close),
              )}
            </div>
          )}
        </Nedtrekk>
        <Nedtrekk
          label="Frå rapporten"
          className="vt vt-ord"
          knapp={
            <>
              <Icon name="dok" small />
              Frå rapporten
            </>
          }
        >
          {(close) =>
            FRA_RAPPORTEN.map(([kva, name, maks]) => {
              const blocks = fra(kva, maks);
              return val(
                kva,
                name,
                'pluss',
                blocks.length ? () => onPut(blocks.map(from)) : null,
                close,
              );
            })
          }
        </Nedtrekk>
      </TekstVerktoy>
      <div className="vt-rad to" role="group" aria-label="Lysbiletet">
        <b className="vt-namn">
          {slide.index + 1} av {state.doc.childCount}
        </b>
        <select
          aria-label="Oppsett"
          title="Oppsett"
          value={slide.node.attrs['oppsett'] as string}
          onChange={(e) => set({ oppsett: e.target.value })}
        >
          {OPPSETT.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Bakgrunn"
          title="Bakgrunn"
          value={slide.node.attrs['bakgrunn'] as string}
          onChange={(e) => set({ bakgrunn: e.target.value })}
        >
          {BAKGRUNN.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn sm"
          aria-pressed={!!slide.node.attrs['tett']}
          onClick={() => set({ tett: slide.node.attrs['tett'] ? null : true })}
        >
          Mindre tekst
        </button>
        {b && (
          <span className="vt-gruppe vt-blokk pres-blokk">
            {act('Flytt opp på lysbiletet', 'oppover', flyttBlokk(state, -1), `${ALT}↑`)}
            {act('Flytt ned på lysbiletet', 'nedover', flyttBlokk(state, 1), `${ALT}↓`)}
            {act('Slett det som er merkt', 'slett', slettBlokk(state))}
          </span>
        )}
        {harEigne(editor) && <BlokkEigne editor={editor} onGraf={onEndreGraf} />}
      </div>
    </div>
  );
}
