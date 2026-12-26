// The handle beside the block under the pointer (2.43): «+» puts something in under it, and the grip moves it, by a
// pull or from its menu. It stands in the margin of the sheet, so it covers no text; on a phone, where there is no
// margin, the same is done from the tools over the report.
import { type PointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Icon } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import { blokkVed, flytt } from './rapport-blokk.js';
import type { ArkVal } from './rapport-mengd.js';
import { BlokkVal, type SettInn, SettInnVal } from './rapport-verktoy.js';

/** Where each block stands in the window, the foot of the page left out. */
function places(editor: Editor): DOMRect[] {
  const out: DOMRect[] = [];
  editor.state.doc.forEach((n, pos) => {
    const el = editor.view.nodeDOM(pos);
    if (el instanceof HTMLElement && n.type.name !== 'fot') out.push(el.getBoundingClientRect());
  });
  return out;
}
const PULL = 5;
const EDGE = 70;

export function Handtak({
  editor,
  plass,
  own,
  val,
  onReset,
  inn,
}: {
  editor: Editor;
  /** The box the sheet lies in: the handle is placed in it. */
  plass: RefObject<HTMLDivElement | null>;
  own: readonly string[];
  val: ArkVal;
  onReset: (keys: string[]) => void;
  inn: (index: number) => SettInn;
}) {
  const [at, setAt] = useState<{ index: number; top: number } | null>(null);
  const [line, setLine] = useState<number | null>(null);
  const pulled = useRef(false);
  const follow = useCallback(
    (y: number) => {
      // An open menu belongs to the block it was opened on.
      if (document.querySelector('.nedtrekk')) return;
      const box = plass.current?.getBoundingClientRect();
      if (!box || editor.isDestroyed) return;
      const list = places(editor);
      let index = list.findIndex((r) => y < r.bottom + 4);
      if (index < 0) index = list.length - 1;
      const r = list[index];
      setAt(r ? { index, top: r.top - box.top } : null);
    },
    [editor, plass],
  );
  useEffect(() => {
    const el = plass.current;
    if (!el) return;
    const move = (e: globalThis.PointerEvent) => e.pointerType !== 'touch' && follow(e.clientY);
    const away = () => !document.querySelector('.nedtrekk') && setAt(null);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', away);
    // The blocks have moved under it.
    const changed = () => !document.querySelector('.nedtrekk') && setAt(null);
    editor.on('update', changed);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', away);
      editor.off('update', changed);
    };
  }, [editor, plass, follow]);

  function grip(e: PointerEvent) {
    if (e.button !== 0 || !at) return;
    const start = e.clientY;
    const { index } = at;
    let to: number | null = null;
    pulled.current = false;
    const move = (m: globalThis.PointerEvent) => {
      if (!pulled.current && Math.abs(m.clientY - start) < PULL) return;
      pulled.current = true;
      document.body.classList.add('dreg-blokk');
      if (m.clientY < EDGE) window.scrollBy(0, -14);
      if (m.clientY > window.innerHeight - EDGE) window.scrollBy(0, 14);
      const list = places(editor);
      to = list.findIndex((r) => m.clientY < (r.top + r.bottom) / 2);
      if (to < 0) to = list.length;
      const box = plass.current!.getBoundingClientRect();
      const y = to < list.length ? list[to]!.top - 6 : list.at(-1)!.bottom + 6;
      setLine(y - box.top);
    };
    const stop = (drop: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      document.body.classList.remove('dreg-blokk');
      setLine(null);
      const b = blokkVed(editor.state.doc, index);
      const tr = drop && pulled.current && to !== null && b && flytt(editor.state, b, to);
      if (tr) editor.view.dispatch(tr);
      if (pulled.current) setAt(null);
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape') return;
      k.preventDefault();
      stop(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  }

  return (
    <>
      {line !== null && <div className="slepp-line" style={{ top: line }} aria-hidden="true" />}
      {at && (
        <div className="handtak" style={{ top: at.top }}>
          <Nedtrekk
            label="Set inn under"
            className="handtak-knapp"
            knapp={<Icon name="pluss" small />}
          >
            {(close) => <SettInnVal {...inn(at.index)} close={close} />}
          </Nedtrekk>
          <span
            className="handtak-grep"
            onPointerDownCapture={grip}
            // A pull ends in a click on the button: that is no press.
            onClickCapture={(e) => {
              if (pulled.current) e.stopPropagation();
              pulled.current = false;
            }}
          >
            <Nedtrekk
              label="Dra for å flytte, trykk for meny"
              className="handtak-knapp"
              knapp={<Icon name="grep" small />}
            >
              {(close) => (
                <BlokkVal
                  editor={editor}
                  index={at.index}
                  own={own}
                  val={val}
                  onReset={onReset}
                  close={close}
                />
              )}
            </Nedtrekk>
          </span>
        </div>
      )}
    </>
  );
}
