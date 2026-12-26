// The work panel (portal concept of 23.12): a sheet from the right on a wide screen and from the bottom on a
// phone, over the page it was opened from, so the place in the list is still there when it closes.
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons.js';
import { slideOut } from './rorsle.js';
import { holdFocus } from './widgets.js';
import './panel.css';

/** Closes on Escape, on the cross and on a press beside it; not while `busy` (something is on its way).
 * Tab stays in it, and the focus goes back to what opened it. */
export function Panel(p: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  /** A document is read in it: as wide as a page is comfortable. */
  wide?: boolean;
  /** Goes on from another panel: it stands where that one stood. */
  still?: boolean;
}) {
  const id = useId();
  const { busy = false, onClose } = p;
  const box = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement);
  useLayoutEffect(() => holdFocus(box.current!, opener), [opener]);
  useLayoutEffect(() => {
    const veil = box.current!.parentElement!;
    return () => slideOut(veil);
  }, []);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || busy) return;
      // A question in it, or another layer over it, is closed first.
      if (box.current?.querySelector('[role=dialog]') || box.current?.closest('[inert]')) return;
      onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, onClose]);
  return (
    <div
      className="panel-slor"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className={['panel', p.wide && 'vid', p.still && 'still'].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        ref={box}
      >
        <header className="panel-topp">
          <h2 id={id}>{p.title}</h2>
          <button
            type="button"
            className="ikonknapp"
            aria-label="Lukk"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="lukk" />
          </button>
        </header>
        <div className="panel-innhald">{p.children}</div>
        {p.footer && <footer className="panel-fot">{p.footer}</footer>}
      </div>
    </div>
  );
}
