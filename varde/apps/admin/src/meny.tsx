// «…» beside a heading (portal concept of 23.12): what is done now and then with the thing on the page, and
// what cannot be undone, out of the way of the work. A question one of them asks stands in the menu.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.js';
import './meny.css';

export function Meny({
  label,
  children,
}: {
  /** What the menu is for, in words: «Meir om kunden». */
  label: string;
  /** Gets `close`, for a choice that leads somewhere else on the page. */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    const press = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', press);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', press);
    };
  }, [open]);
  return (
    <div className="meny" ref={box}>
      <button
        type="button"
        className="btn meny-knapp"
        aria-label={label}
        title={label}
        aria-expanded={open}
        ref={button}
        onClick={() => setOpen(!open)}
      >
        <Icon name="meir" />
      </button>
      {open && (
        <div className="meny-innhald" role="group" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
