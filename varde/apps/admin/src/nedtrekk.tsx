// A button with a panel under it, for the tools of the report (2.43): a menu of blocks, a palette, a link. The panel
// stands over everything at the button's place, so a row of tools that scrolls sideways on a phone never cuts it.
// The text cursor of the editor stays where it is: a press here takes no focus from the text.
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './meny.css';

const GAP = 6;
export function Nedtrekk({
  label,
  knapp,
  className = 'vt',
  disabled = false,
  wide = false,
  outside = false,
  onOpen,
  children,
}: {
  /** What it is for, in words; also the tooltip. */
  label: string;
  /** What stands on the button. */
  knapp: ReactNode;
  className?: string;
  disabled?: boolean;
  wide?: boolean;
  /** Under the whole page instead of beside the button: where a pane (a container, a scroll box) would cut it. */
  outside?: boolean;
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const [b, p] = [button.current, panel.current];
      if (!b || !p) return;
      const at = b.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const left = Math.max(8, Math.min(at.left, width - p.offsetWidth - 8));
      const under = at.bottom + GAP;
      const fits = under + p.offsetHeight <= window.innerHeight - 8;
      p.style.left = `${left}px`;
      p.style.top = `${fits ? under : Math.max(8, at.top - GAP - p.offsetHeight)}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      const items = [...(panel.current?.querySelectorAll<HTMLElement>('button:enabled') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
        if (document.activeElement?.tagName === 'INPUT') return;
        const next = at < 0 ? 0 : at + (e.key === 'ArrowDown' ? 1 : -1);
        items[(next + items.length) % items.length]!.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // A press beside it, or Tab out of it.
    const away = (e: Event) => {
      const at = e.target as Node;
      if (!panel.current?.contains(at) && !button.current?.contains(at)) setOpen(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('focusin', away, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('focusin', away, true);
    };
  }, [open]);
  const place = (panel: ReactNode) => (outside ? createPortal(panel, document.body) : panel);
  return (
    <>
      <button
        type="button"
        ref={button}
        className={className}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          if (!open) onOpen?.();
          setOpen(!open);
          // Opened from the keyboard: the first choice is next.
          if (!open && e.detail === 0)
            requestAnimationFrame(() =>
              panel.current?.querySelector<HTMLElement>('button:enabled, input')?.focus(),
            );
        }}
      >
        {knapp}
      </button>
      {open &&
        place(
          <div
            className={`meny-innhald nedtrekk${wide ? ' brei' : ''}`}
            id={id}
            ref={panel}
            role="group"
            aria-label={label}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault();
            }}
          >
            {children(() => setOpen(false))}
          </div>,
        )}
    </>
  );
}
