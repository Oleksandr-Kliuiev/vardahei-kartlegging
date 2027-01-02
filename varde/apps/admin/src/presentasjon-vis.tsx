// The presentation on the whole screen (2.47): one slide at a time, with the keys everybody knows, a press to the right
// or the left, and a small line of tools that goes away while it is talked. The notes are there on one key, for the one
// who holds the presentation.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DocNode } from '@varde/schema/report-doc';
import { Icon } from './icons.js';
import { bileteKlare, teikn } from './rapport-dokument.js';
import { holdFocus } from './widgets.js';
import './rapport-dokument.css';
import './lysbilete.css';
import './presentasjon-vis.css';

const QUIET = 2600;

export function Vising({
  client,
  doc,
  start,
  onClose,
}: {
  client: string;
  doc: DocNode;
  start: number;
  /** With the slide it ended on. */
  onClose: (at: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(start);
  const [notes, setNotes] = useState(false);
  const [still, setStill] = useState(false);
  const many = doc.content?.length ?? 0;
  const last = useRef(at);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    last.current = at;
    close.current = onClose;
  });
  const [opener] = useState(() => document.activeElement);
  useLayoutEffect(() => holdFocus(box.current!, opener), [opener]);
  useLayoutEffect(() => {
    stage.current!.replaceChildren(teikn(client, doc, 'presentasjon'));
  }, [client, doc]);
  useLayoutEffect(() => {
    [...stage.current!.children].forEach((el, i) => {
      el.classList.toggle('framme', i === at);
      el.toggleAttribute('inert', i !== at);
      if (i === at) el.removeAttribute('aria-hidden');
      else el.setAttribute('aria-hidden', 'true');
    });
  }, [at, doc]);

  useEffect(() => {
    const el = box.current!;
    // A browser may say no to the whole screen: then it fills the window.
    void el.requestFullscreen?.().catch(() => undefined);
    const left = () => {
      if (!document.fullscreenElement) close.current(last.current);
    };
    // Only after it has been there: the first event is the one that goes in.
    const watch = window.setTimeout(() => document.addEventListener('fullscreenchange', left), 600);
    return () => {
      window.clearTimeout(watch);
      document.removeEventListener('fullscreenchange', left);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  useEffect(() => {
    let timer = window.setTimeout(() => setStill(true), QUIET);
    const wake = () => {
      setStill(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setStill(true), QUIET);
    };
    window.addEventListener('pointermove', wake);
    window.addEventListener('focusin', wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('focusin', wake);
    };
  }, []);
  const go = (to: number) => setAt(Math.min(Math.max(to, 0), many - 1));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const button = (e.target as HTMLElement).closest?.('button');
      const next = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key);
      const back = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key);
      // On a button, Space and Enter are of the button.
      if (next || (!button && (e.key === ' ' || e.key === 'Enter')))
        setAt((n) => Math.min(n + 1, many - 1));
      else if (back) setAt((n) => Math.max(n - 1, 0));
      else if (e.key === 'Home') setAt(0);
      else if (e.key === 'End') setAt(many - 1);
      else if (e.key.toLowerCase() === 'n') setNotes((v) => !v);
      else if (e.key === 'Escape') close.current(last.current);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [many]);
  const said = doc.content?.[at]?.attrs?.['notat'];
  return createPortal(
    <div
      className={['vising', still && 'still', notes && 'med-notat'].filter(Boolean).join(' ')}
      role="dialog"
      aria-modal="true"
      aria-label="Presentasjon"
      tabIndex={-1}
      ref={box}
    >
      <div
        className="vising-flate"
        lang="nn"
        ref={stage}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) return;
          const r = e.currentTarget.getBoundingClientRect();
          go(e.clientX < r.left + r.width / 3 ? at - 1 : at + 1);
        }}
      />
      {notes && (
        <p className="vising-notat">
          {typeof said === 'string' && said ? said : 'Ingen notat til dette lysbiletet.'}
        </p>
      )}
      <div className="vising-rad">
        <button
          type="button"
          aria-label="Førre lysbilete"
          disabled={at === 0}
          onClick={() => go(at - 1)}
        >
          <Icon name="tilbake" />
        </button>
        <span aria-live="polite">
          {at + 1} av {many}
        </span>
        <button
          type="button"
          aria-label="Neste lysbilete"
          disabled={at === many - 1}
          onClick={() => go(at + 1)}
        >
          <Icon name="pil" />
        </button>
        <button
          type="button"
          aria-pressed={notes}
          title="Notat (N)"
          aria-label="Vis notat"
          onClick={() => setNotes(!notes)}
        >
          <Icon name="prat" />
        </button>
        <button
          type="button"
          title="Avslutt (Esc)"
          aria-label="Avslutt visinga"
          onClick={() => onClose(at)}
        >
          <Icon name="lukk" />
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** The paper is a slide while they are printed. A page with a name of its own would do it in the style sheet, but the
 * browser then puts an empty sheet of A4 before it, and gives the file that size. */
function lysPapir(): () => void {
  if (typeof CSSStyleSheet === 'undefined' || !('adoptedStyleSheets' in document))
    return () => undefined;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('@page { size: 13.333in 7.5in; margin: 0; }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return () => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
  };
}

/** Prints the slides, one to a page: «Lagre som PDF» in the window of the browser. */
export async function skrivUt(client: string, doc: DocNode, title: string) {
  const box = document.createElement('div');
  box.className = 'ls-utskrift';
  box.lang = 'nn';
  box.setAttribute('aria-hidden', 'true');
  box.append(teikn(client, doc, 'presentasjon'));
  document.body.append(box);
  const before = document.title;
  const paper = lysPapir();
  const done = () => {
    window.removeEventListener('afterprint', done);
    box.remove();
    paper();
  };
  await bileteKlare(box);
  // The title becomes the suggested file name.
  document.title = title;
  window.addEventListener('afterprint', done);
  try {
    window.print();
  } finally {
    document.title = before;
  }
}
