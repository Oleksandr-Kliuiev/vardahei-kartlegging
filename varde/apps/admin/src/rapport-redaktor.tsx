// The report on its sheet, written in directly (2.43). The editor holds the document while the page is open; the store
// saves it and hands over what the server changes. Everything that can be done is in the tools over the sheet, in the
// handle beside a block, and on the keyboard.
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Editor, getSchema } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { Blokker, punktNo } from './rapport-blokk.js';
import type { DokLagring } from './rapport-dok-lagring.js';
import { Handtak } from './rapport-handtak.js';
import type { SaveState } from './rapport-lagring.js';
import { lapp } from './rapport-lapp.js';
import type { ArkVal } from './rapport-mengd.js';
import { useGrafRute } from './graf-rute.js';
import { put, setInnBilete, setInnSlag } from './rapport-sett-inn.js';
import { json, utvidingar } from './rapport-skjema.js';
import { type SettInn, Verktoy } from './rapport-verktoy.js';

const picture = (files: FileList | undefined | null) =>
  [...(files ?? [])].find((f) => f.type.startsWith('image/'));

/** Shows a finding on the sheet and puts the cursor in it; `title`: with its title chosen, to be written over. */
export function visPunkt(editor: Editor, item: string, title = false): boolean {
  const pos = stad(editor.state.doc, item);
  if (pos < 0) return false;
  const { tr, doc } = editor.state;
  const start = doc.resolve(pos + 2);
  const end = title ? doc.resolve(start.end()) : start;
  editor.view.dispatch(tr.setSelection(TextSelection.between(start, end)));
  vis(editor, pos);
  editor.view.focus();
  return true;
}
/** Shows a finding where it stands, and leaves the cursor alone. */
export function peik(editor: Editor, item: string, type?: 'funn' | 'rad') {
  const pos = stad(editor.state.doc, item, type);
  if (pos >= 0) vis(editor, pos);
}
/** Shows a block, with the cursor at its start. */
export function visBlokk(editor: Editor, key: string) {
  editor.state.doc.forEach((n, pos) => {
    if (n.attrs['key'] !== key) return;
    const sel = TextSelection.near(editor.state.doc.resolve(pos + 1), 1);
    editor.view.dispatch(editor.state.tr.setSelection(sel));
    vis(editor, pos);
    editor.view.focus();
  });
}
function vis(editor: Editor, pos: number) {
  const el = editor.view.nodeDOM(pos);
  if (!(el instanceof HTMLElement)) return;
  const { top, bottom } = el.getBoundingClientRect();
  if (top < 120 || bottom > window.innerHeight - 40) el.scrollIntoView?.({ block: 'center' });
  el.classList.remove('vis');
  // Drawn anew, so the same finding asked for twice is shown twice.
  void el.offsetWidth;
  el.classList.add('vis');
}
/** Where a finding stands: its text, or its measure when there is no more of it; or the one of them that is asked for. */
function stad(doc: Node, item: string, type = 'funn'): number {
  let pos = -1;
  doc.forEach((n, at) => {
    if (n.attrs['item'] === item && (pos < 0 || n.type.name === type)) pos = at;
  });
  return pos;
}

const KLART = { top: 116, right: 5, bottom: 96, left: 5 };

export function Redaktor({
  client,
  store,
  editorRef,
  val,
  state,
  onItem,
  onEdit,
  onPunkt,
  onReset,
  onError,
  mal,
  children,
}: {
  client: string;
  store: DokLagring;
  /** For the panel beside it, which shows a finding on the sheet. */
  editorRef: RefObject<Editor | null>;
  /** The findings behind the sheet, and whether all of it is saved: for the tools. */
  val: ArkVal;
  state: SaveState;
  /** The finding the cursor stands in now. */
  onItem: (item: string | null) => void;
  /** Somebody has written something. */
  onEdit: () => void;
  /** «Eige punkt»: made on the server, for it is a finding like the others. */
  onPunkt: () => void;
  onReset: (keys: string[]) => void;
  onError: (message: string) => void;
  /** The button of the templates, among the tools. */
  mal?: ReactNode;
  /** Between the tools and the sheet: when the text is not saved. */
  children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const plass = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  /** Where the picture that is being chosen goes. */
  const where = useRef<number | undefined>(undefined);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [broken, setBroken] = useState(false);
  const failed = useRef(onError);
  const graf = useGrafRute({
    editor,
    client,
    onPut: (node, index) => editor && put(editor, node, index),
  });
  const endre = useRef(graf.endre);
  const stood = useRef(onItem);
  const wrote = useRef(onEdit);
  useLayoutEffect(() => {
    failed.current = onError;
    stood.current = onItem;
    wrote.current = onEdit;
    endre.current = graf.endre;
  });
  useEffect(() => {
    const add = (made: Editor, f: File) =>
      void setInnBilete(made, client, f).catch((e: Error) => failed.current(e.message));
    // An editor that does not know a block empties the whole sheet, and saves that: then rather none.
    try {
      Node.fromJSON(getSchema(utvidingar(client)), store.doc).check();
    } catch {
      setBroken(true);
      return;
    }
    const made: Editor = new Editor({
      element: host.current!,
      extensions: [...utvidingar(client), Blokker],
      content: store.doc,
      injectCSS: false,
      editorProps: {
        // The words being written stay clear of the tools over them, and of the menu at the foot of a phone.
        scrollMargin: KLART,
        scrollThreshold: KLART,
        attributes: {
          class: 'kr-ark',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': 'Rapporten til kunden',
          lang: 'nn',
          spellcheck: 'true',
        },
        // The arrows bring the cursor in by the browser's own rule, which does not know of the tools over the sheet.
        handleKeyDown: (view, e) => {
          if (/^(Arrow|Page|Home|End)/.test(e.key))
            requestAnimationFrame(() => {
              if (view.isDestroyed) return;
              const { top, bottom } = view.coordsAtPos(view.state.selection.head);
              const under = window.innerHeight - KLART.bottom;
              if (top < KLART.top) window.scrollBy(0, top - KLART.top);
              else if (bottom > under) window.scrollBy(0, bottom - under);
            });
          return false;
        },
        // The first press has chosen it.
        handleDoubleClickOn: (_, __, node) => {
          if (node.type.name !== 'graf') return false;
          requestAnimationFrame(() => endre.current());
          return true;
        },
        handlePaste: (_, e) => {
          const f = picture(e.clipboardData?.files);
          // Text from a document often brings a picture of itself along: the text is what was meant.
          if (!f || e.clipboardData?.getData('text/plain')) return false;
          add(made, f);
          return true;
        },
        handleDrop: (_, e) => {
          const f = picture(e.dataTransfer?.files);
          if (!f) return false;
          e.preventDefault();
          add(made, f);
          return true;
        },
      },
      onSelectionUpdate: ({ editor: now }) => stood.current(punktNo(now.state)),
      onUpdate: ({ editor: now, transaction }) => {
        if (transaction.getMeta('lapp')) return;
        store.edit(json(now.state.doc));
        wrote.current();
      },
    });
    const detach = store.attach({
      read: () => json(made.state.doc),
      show: (doc, step) => {
        const [item, place] = [punktNo(made.state), made.state.selection.$from.pos];
        // Its measure and its text are two places: the cursor stays in the one it is in.
        const type = made.state.doc.maybeChild(made.state.selection.$from.index(0))?.type.name;
        const start = item ? stad(made.state.doc, item, type) : -1;
        const tr = lapp(made.state, Node.fromJSON(made.schema, doc), step);
        if (!tr) return;
        made.view.dispatch(tr);
        // A finding whose level or time is changed may stand somewhere else now: the cursor, and the eye, go with it.
        if (!item || punktNo(made.state) === item || start < 0) return;
        const now = stad(made.state.doc, item, type);
        if (now < 0) return;
        const at = Math.min(now + place - start, made.state.doc.content.size);
        const sel = TextSelection.near(made.state.doc.resolve(at), 1);
        made.view.dispatch(made.state.tr.setSelection(sel).setMeta('lapp', true));
        // Only what is chosen here moves the page: a drag has shown where it went.
        if (step) vis(made, now);
      },
    });
    // The cursor starts in the first words, not on the picture over them.
    const start = made.state.tr.setSelection(
      Selection.findFrom(made.state.doc.resolve(0), 1, true) ?? made.state.selection,
    );
    made.view.dispatch(start.setMeta('lapp', true));
    editorRef.current = made;
    setEditor(made);
    return () => {
      detach();
      editorRef.current = null;
      made.destroy();
      setEditor(null);
    };
  }, [client, store, editorRef]);

  const inn = (index?: number): SettInn => ({
    onSlag: (slag) => editor && setInnSlag(editor, slag, index),
    onBilete: () => {
      where.current = index;
      file.current?.click();
    },
    onGraf: () => graf.ny(index),
    onEndreGraf: graf.endre,
    onPunkt,
  });
  const own = store.facts?.own ?? [];
  return (
    <div className="redaktor">
      {broken && (
        <p role="alert" className="felt-feil">
          Rapporten kan ikkje visast i denne utgåva av Varde. Last sida på nytt.
        </p>
      )}
      {editor && (
        <Verktoy
          editor={editor}
          own={own}
          onReset={onReset}
          val={val}
          state={state}
          mal={mal}
          {...inn()}
        />
      )}
      {children}
      {graf.rute}
      <div className="ark-plass" ref={plass}>
        <div ref={host} />
        {editor && (
          <Handtak editor={editor} plass={plass} own={own} val={val} onReset={onReset} inn={inn} />
        )}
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
          if (f && editor)
            void setInnBilete(editor, client, f, where.current).catch((x: Error) =>
              onError(x.message),
            );
        }}
      />
    </div>
  );
}
