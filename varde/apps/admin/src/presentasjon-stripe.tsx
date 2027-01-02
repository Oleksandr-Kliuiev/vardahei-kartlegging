// The slides as a strip of small pictures (2.47): the one that is worked on is marked; they are moved by a pull, from
// the keys (Alt and an arrow) or from the menu of each. A slide with more on it than there is room for says so here too.
import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { DOMSerializer, type Node } from '@tiptap/pm/model';
import { Icon } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import { flyttLys, gaTil, kopierLys, lysNo, slettLys } from './presentasjon-blokk.js';
import { ALT } from './tast.js';
import { useEditorState } from './tekst-verktoy.js';

/** Drawn again only when this slide has changed: the nodes of the editor are never changed in place. */
const Bilete = memo(function Bilete({ node }: { node: Node }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    box.current!.replaceChildren(DOMSerializer.fromSchema(node.type.schema).serializeNode(node));
  }, [node]);
  return <span className="ls-ein" aria-hidden="true" inert ref={box} />;
});
const tittel = (n: Node) => {
  let out = '';
  n.descendants((c) => {
    if (!out && c.isTextblock) out = c.textContent.trim();
    return !out;
  });
  return out || 'Utan tekst';
};

export function Stripe({ editor, full }: { editor: Editor; full: ReadonlySet<number> }) {
  useEditorState(editor);
  const list = useRef<HTMLOListElement>(null);
  const [pulled, setPulled] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const { doc } = editor.state;
  const now = lysNo(editor.state).index;
  const slides: Node[] = [];
  doc.forEach((n) => slides.push(n));
  useLayoutEffect(() => {
    list.current?.children[now]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [now]);
  const go = (i: number) => {
    editor.view.dispatch(gaTil(editor.state, i));
  };
  const move = (from: number, to: number) => {
    const tr = flyttLys(editor.state, from, to);
    if (!tr) return;
    editor.view.dispatch(tr);
    requestAnimationFrame(() =>
      list.current?.children[to]?.querySelector<HTMLElement>('.stripe-lys')?.focus(),
    );
  };
  const drop = () => {
    if (pulled !== null && over !== null) move(pulled, over > pulled ? over - 1 : over);
    setPulled(null);
    setOver(null);
  };
  return (
    <ol
      className="stripe"
      aria-label="Lysbilete"
      ref={list}
      onDragOver={(e) => {
        if (pulled !== null) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        drop();
      }}
    >
      {slides.map((n, i) => (
        <li
          // The key goes with the slide when it is moved.
          key={String(n.attrs['key'] ?? i)}
          className={[
            i === now && 'no',
            pulled === i && 'dreg',
            pulled !== null && over === i && 'for',
            pulled !== null && over === i + 1 && i === slides.length - 1 && 'etter',
          ]
            .filter(Boolean)
            .join(' ')}
          onDragOver={(e) => {
            if (pulled === null) return;
            const r = e.currentTarget.getBoundingClientRect();
            const wide = e.currentTarget.parentElement!.scrollWidth > r.width * 1.5;
            const late = wide ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
            setOver(late ? i + 1 : i);
          }}
        >
          <span className="stripe-nr" aria-hidden="true">
            {i + 1}
          </span>
          <button
            type="button"
            className="stripe-lys"
            aria-current={i === now ? 'true' : undefined}
            aria-label={`Lysbilete ${i + 1}: ${tittel(n)}${full.has(i) ? '. Innhaldet får ikkje plass' : ''}`}
            title={`${ALT}↑ og ${ALT}↓ flyttar lysbiletet`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              setPulled(i);
            }}
            onDragEnd={() => {
              setPulled(null);
              setOver(null);
            }}
            onClick={() => go(i)}
            onKeyDown={(e) => {
              const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (!step) return;
              e.preventDefault();
              const to = Math.min(Math.max(i + step, 0), slides.length - 1);
              if (e.altKey) return move(i, to);
              go(to);
              list.current?.children[to]?.querySelector<HTMLElement>('.stripe-lys')?.focus();
            }}
          >
            <Bilete node={n} />
            {full.has(i) && (
              <span className="stripe-varsel">
                <Icon name="varsel" small />
              </span>
            )}
          </button>
          <Nedtrekk
            label={`Meir om lysbilete ${i + 1}`}
            className="ikonknapp stripe-meny"
            knapp={<Icon name="meir" small />}
          >
            {(close) =>
              (
                [
                  ['Kopier', 'kopi', () => editor.view.dispatch(kopierLys(editor.state, i))],
                  ['Flytt opp', 'oppover', i > 0 ? () => move(i, i - 1) : null],
                  ['Flytt ned', 'nedover', i < slides.length - 1 ? () => move(i, i + 1) : null],
                  ['Slett', 'slett', () => editor.view.dispatch(slettLys(editor.state, i))],
                ] as const
              ).map(([name, icon, run]) => (
                <button
                  key={name}
                  type="button"
                  className={icon === 'slett' ? 'btn fare' : 'btn'}
                  disabled={!run}
                  onClick={() => {
                    close();
                    run?.();
                  }}
                >
                  <Icon name={icon} small />
                  {name}
                </button>
              ))
            }
          </Nedtrekk>
        </li>
      ))}
    </ol>
  );
}
