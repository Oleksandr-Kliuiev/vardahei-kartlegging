// The tools over the report (2.43), as in any editor of text: undo, the kind of paragraph, bold and the rest, colours,
// lists, links and what can be put in. Under them stands what can be done with the block the cursor is in
// (rapport-mengd.tsx). The arrows go along the row; Tab goes on.
import { type KeyboardEvent, type ReactNode, useEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Icon, type IconName } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import {
  blokkNo,
  blokkVed,
  flyttSteg,
  kopier,
  namn,
  slepp,
  slett,
  slettOrd,
} from './rapport-blokk.js';
import { type ArkVal, Mengd, OPPHAV, opphav } from './rapport-mengd.js';
import { type Slag, SLAG } from './rapport-sett-inn.js';
import type { SaveState } from './rapport-lagring.js';
import { FARGAR, LENKJE, type Stil } from './rapport-skjema.js';
import { CMD, SKIFT } from './tast.js';

/** Draws the caller again after each change in the editor, at most once a frame. */
export function useEditorState(editor: Editor | null) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const next = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), tick()));
    };
    editor.on('transaction', next);
    editor.on('focus', next);
    editor.on('blur', next);
    return () => {
      cancelAnimationFrame(frame);
      editor.off('transaction', next);
      editor.off('focus', next);
      editor.off('blur', next);
    };
  }, [editor]);
}

const STILAR = [
  ['h1', 'Tittel'],
  ['h2', 'Overskrift'],
  ['h3', 'Underoverskrift'],
  ['stor', 'Stor tekst'],
  ['', 'Vanleg tekst'],
  ['liten', 'Liten tekst'],
  ['gruppe', 'Gruppetittel'],
  ['kjelde', 'Kjeldelinje'],
] as const;
type Val = (typeof STILAR)[number][0];
const stilNo = (editor: Editor): Val => {
  const at = editor.state.selection.$from.parent;
  if (at.type.name === 'heading') return `h${Number(at.attrs['level'])}` as 'h1' | 'h2' | 'h3';
  return (at.attrs['stil'] as Stil | null) ?? '';
};

function Knapp({
  label,
  keys,
  icon,
  text,
  on,
  disabled,
  rare = false,
  onPress,
}: {
  label: string;
  /** The keys that do the same, shown with the name. */
  keys?: string;
  icon?: IconName;
  text?: ReactNode;
  on?: boolean;
  disabled?: boolean;
  /** Left out where there is little room. */
  rare?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className={rare ? 'vt vt-sjeldan' : 'vt'}
      aria-label={label}
      title={keys ? `${label} (${keys})` : label}
      aria-pressed={on}
      disabled={disabled}
      // The cursor stays in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
    >
      {icon ? <Icon name={icon} small /> : text}
    </button>
  );
}

function Palett({
  label,
  mark,
  editor,
}: {
  label: string;
  mark: 'farge' | 'marker';
  editor: Editor;
}) {
  const now = editor.getAttributes(mark)['farge'] as string | undefined;
  const set = (farge: string | null) => {
    const chain = editor.chain().focus();
    (farge ? chain.setMark(mark, { farge }) : chain.unsetMark(mark)).run();
  };
  return (
    <Nedtrekk
      label={label}
      knapp={
        <span className={`vt-farge ${mark}`} data-farge={now}>
          <Icon name={mark === 'farge' ? 'skriftfarge' : 'marker'} small />
        </span>
      }
    >
      {(close) => (
        <div className="palett-fargar">
          <button
            type="button"
            className="btn sm"
            aria-pressed={!now}
            onClick={() => {
              set(null);
              close();
            }}
          >
            Ingen
          </button>
          {FARGAR.map(([k, name]) => (
            <button
              key={k}
              type="button"
              className={`fargeprove ${mark}`}
              data-farge={k}
              aria-label={name}
              title={name}
              aria-pressed={now === k}
              onClick={() => {
                set(k);
                close();
              }}
            >
              A
            </button>
          ))}
        </div>
      )}
    </Nedtrekk>
  );
}

/** «vardahei.no» is a page and «post@vardahei.no» an address, as people write them. */
export function heil(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(t)
    ? t
    : /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(t)
      ? `mailto:${t}`
      : /^[^\s/]+\.[^\s/]{2,}/.test(t)
        ? `https://${t}`
        : '';
  return LENKJE.test(url) ? url : null;
}
function Lenkje({ editor }: { editor: Editor }) {
  const now = (editor.getAttributes('lenkje')['href'] as string | undefined) ?? '';
  const [url, setUrl] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <Nedtrekk
      label="Lenkje"
      knapp={<Icon name="kjede" small />}
      wide
      onOpen={() => {
        setUrl(now);
        setWrong(false);
      }}
    >
      {(close) => (
        <form
          className="vt-lenkje"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const href = heil(url);
            if (!href) return setWrong(true);
            const chain = editor.chain().focus().extendMarkRange('lenkje');
            if (editor.state.selection.empty && !now)
              chain.insertContent({
                type: 'text',
                text: url.trim(),
                marks: [{ type: 'lenkje', attrs: { href } }],
              });
            else chain.setMark('lenkje', { href });
            chain.run();
            close();
          }}
        >
          <label htmlFor="vt-lenkje">Nettadresse eller e-post</label>
          <input
            id="vt-lenkje"
            type="text"
            inputMode="url"
            autoComplete="off"
            value={url}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? 'vt-lenkje-feil' : undefined}
            onChange={(e) => {
              setUrl(e.target.value);
              setWrong(false);
            }}
          />
          {wrong && (
            <p className="felt-feil" id="vt-lenkje-feil">
              Skriv ei adresse, til dømes vardahei.no eller post@vardahei.no.
            </p>
          )}
          <span className="vt-lenkje-knappar">
            <button className="btn sm primary">{now ? 'Endre' : 'Set inn'}</button>
            {now && (
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  editor.chain().focus().extendMarkRange('lenkje').unsetMark('lenkje').run();
                  close();
                }}
              >
                Fjern lenkja
              </button>
            )}
          </span>
        </form>
      )}
    </Nedtrekk>
  );
}

export interface SettInn {
  onSlag: (slag: Slag) => void;
  onBilete: () => void;
  onPunkt: () => void;
}
/** The menu of what can be put in: the same one over the report and beside a block. */
export function SettInnVal({ onSlag, onBilete, onPunkt, close }: SettInn & { close: () => void }) {
  const val = (key: string, name: string, icon: IconName, run: () => void) => (
    <button
      key={key}
      type="button"
      className="btn"
      onClick={() => {
        close();
        run();
      }}
    >
      <Icon name={icon} small />
      {name}
    </button>
  );
  return (
    <div className="sett-inn">
      {val('punkt', 'Eige punkt med tiltak', 'flagg', onPunkt)}
      {SLAG.map(([k, name, icon]) => val(k, name, icon, () => onSlag(k)))}
      {val('bilete', 'Bilete', 'bilete', onBilete)}
    </div>
  );
}

/** What is done with the block the cursor is in. */
export function BlokkVal({
  editor,
  index,
  own,
  val,
  onReset,
  close,
}: {
  editor: Editor;
  /** The block; without it, the one the cursor is in. */
  index?: number;
  own: readonly string[];
  val: ArkVal;
  onReset: (keys: string[]) => void;
  close: () => void;
}) {
  const b = index === undefined ? blokkNo(editor.state) : blokkVed(editor.state.doc, index);
  if (!b) return null;
  const back = opphav(editor, b, own, val, onReset);
  const [up, down] = [flyttSteg(editor.state, b, -1), flyttSteg(editor.state, b, 1)];
  const what = namn(b);
  const row = (name: string, icon: IconName, run: (() => void) | null, cls = '') => (
    <button
      type="button"
      className={`btn ${cls}`}
      disabled={!run}
      onClick={() => {
        close();
        run?.();
        editor.view.focus();
      }}
    >
      <Icon name={icon} small />
      {name}
    </button>
  );
  const send = (tr: ReturnType<typeof flyttSteg>) => tr && (() => editor.view.dispatch(tr));
  return (
    <>
      {row(`Flytt ${what} opp`, 'oppover', send(up))}
      {row(`Flytt ${what} ned`, 'nedover', send(down))}
      {row(`Kopier ${what}`, 'kopi', send(kopier(editor.state, b)))}
      {back && row(OPPHAV, 'oppdater', back)}
      {row(slettOrd(b), 'slett', send(slepp(slett(editor.state, b))), 'fare')}
    </>
  );
}

const JUST: readonly (readonly [string | null, string, IconName])[] = [
  [null, 'Venstrestilt', 'venstre'],
  ['midt', 'Midtstilt', 'midt'],
  ['hogre', 'Høgrestilt', 'hogre'],
];

export function Verktoy({
  editor,
  own,
  onReset,
  val,
  state,
  ...inn
}: SettInn & {
  editor: Editor;
  own: readonly string[];
  onReset: (keys: string[]) => void;
  val: ArkVal;
  state: SaveState;
}) {
  useEditorState(editor);
  const row = useRef<HTMLDivElement>(null);
  const can = editor.can();
  const chain = () => editor.chain().focus();
  const mark = (name: string, label: string, keys: string, text: ReactNode) => (
    <Knapp
      label={label}
      keys={keys}
      text={text}
      on={editor.isActive(name)}
      rare={name === 'strike'}
      onPress={() => chain().toggleMark(name).run()}
    />
  );
  const justNo = (editor.state.selection.$from.parent.attrs['just'] as string | null) ?? null;
  const setJust = (just: string | null) =>
    chain()
      .updateAttributes('paragraph', { just })
      .updateAttributes('heading', { just })
      .updateAttributes('bilete', { just })
      .run();
  const setStil = (v: Val) =>
    /^h\d$/.test(v)
      ? chain()
          .setNode('heading', { level: Number(v[1]) })
          .run()
      : chain()
          .setNode('paragraph', { stil: v || null })
          .run();
  // One stop for Tab; the arrows go along the row.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tools = [...row.current!.querySelectorAll<HTMLElement>('.vt:enabled')];
    const at = tools.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    tools[(at + (e.key === 'ArrowRight' ? 1 : -1) + tools.length) % tools.length]!.focus();
  };
  useEffect(() => {
    const box = row.current!;
    const tools = [...box.querySelectorAll<HTMLElement>('.vt')];
    const now =
      tools.find((t) => t === document.activeElement) ?? tools.find((t) => t.matches(':enabled'));
    for (const t of tools) t.tabIndex = t === now ? 0 : -1;
  });
  return (
    <div className="verktoylinje">
      <div
        className="vt-rad"
        role="toolbar"
        aria-label="Verktøy for rapporten"
        ref={row}
        onKeyDown={onKeyDown}
      >
        <span className="vt-gruppe">
          <Knapp
            label="Angre"
            keys={`${CMD}Z`}
            icon="angre"
            disabled={!can.undo()}
            onPress={() => chain().undo().run()}
          />
          <Knapp
            label="Gjer om"
            keys={`${CMD}${SKIFT}Z`}
            icon="gjerom"
            disabled={!can.redo()}
            onPress={() => chain().redo().run()}
          />
        </span>
        <select
          className="vt vt-stil"
          aria-label="Stil"
          value={stilNo(editor)}
          onChange={(e) => setStil(e.target.value as Val)}
        >
          {STILAR.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
        <span className="vt-gruppe">
          {mark('bold', 'Feit', `${CMD}B`, <b>F</b>)}
          {mark('italic', 'Kursiv', `${CMD}I`, <i>K</i>)}
          {mark('underline', 'Understreking', `${CMD}U`, <u>U</u>)}
          {mark('strike', 'Gjennomstreking', `${CMD}${SKIFT}S`, <s>S</s>)}
          <Palett label="Farge på teksten" mark="farge" editor={editor} />
          <Palett label="Merk teksten" mark="marker" editor={editor} />
        </span>
        <span className="vt-gruppe">
          <Knapp
            label="Punktliste"
            icon="liste"
            on={editor.isActive('bulletList')}
            onPress={() => chain().toggleBulletList().run()}
          />
          <Knapp
            label="Nummerert liste"
            icon="nummer"
            on={editor.isActive('orderedList')}
            onPress={() => chain().toggleOrderedList().run()}
          />
          <Nedtrekk
            label="Justering"
            className="vt vt-sjeldan"
            knapp={<Icon name={JUST.find(([v]) => v === justNo)?.[2] ?? 'venstre'} small />}
          >
            {(close) =>
              JUST.map(([v, name, icon]) => (
                <button
                  key={name}
                  type="button"
                  className="btn"
                  aria-pressed={v === justNo}
                  onClick={() => {
                    close();
                    setJust(v);
                  }}
                >
                  <Icon name={icon} small />
                  {name}
                </button>
              ))
            }
          </Nedtrekk>
          <Lenkje editor={editor} />
        </span>
        <span className="vt-gruppe">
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
            {(close) => <SettInnVal {...inn} close={close} />}
          </Nedtrekk>
        </span>
      </div>
      <Mengd editor={editor} own={own} onReset={onReset} val={val} state={state} />
    </div>
  );
}
