// Small shared pieces of the admin in the Vardestien style: a response ring, a hold-to-confirm button,
// a segmented control and the same control as links between the views of one place (2.17).
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { countTo, formatNumber } from '@varde/ui/motion';
import { follow } from './nav.js';

/**
 * A number that rolls to its new value when answers arrive. The first value stands at once (09.12):
 * on its way up from zero it was a wrong number for a second («69» where 78 had answered). Without
 * a value yet (`null`, still fetching) it is «–», and the value that comes stands at once too.
 */
export function rollTo(
  el: HTMLElement | SVGElement,
  value: number | null,
  opts: { duration?: number; format?: (v: number) => string } = {},
) {
  if (value === null) {
    el.textContent = '–';
    delete el.dataset['value'];
    return;
  }
  if (el.dataset['value'] === undefined) {
    el.dataset['value'] = String(value);
    el.textContent = (opts.format ?? formatNumber)(value);
    return;
  }
  void countTo(el as HTMLElement, value, opts);
}

/** The answers of a client: the number rolls to new values, and the arc is whole once anyone has
 * answered — those who answer are the whole (01.12), Varde keeps no head count to share them by.
 * `null` while the answers are being fetched. */
export function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 26,
    c = 2 * Math.PI * r;
  const share = (value ?? 0) > 0 ? 1 : 0;
  const text = useRef<SVGTextElement>(null);
  // The number is written only here (not by React), so the rolling count and re-renders never fight over it.
  useEffect(() => {
    if (text.current) rollTo(text.current, value, { format: (v) => `${Math.round(v)}` });
  }, [value]);
  return (
    <svg className="ring" viewBox="0 0 64 64" role="img" aria-label={label}>
      <circle className="bak" cx="32" cy="32" r={r} />
      <circle
        className="fram"
        cx="32"
        cy="32"
        r={r}
        strokeDasharray={c.toFixed(1)}
        strokeDashoffset={(c * (1 - share)).toFixed(1)}
      />
      <text ref={text} x="32" y="37" textAnchor="middle" />
    </svg>
  );
}

/**
 * Irreversible actions run only after the button is held for 1.2 s (mouse, touch, Space or Enter).
 * A short press does nothing except say how it works. The fill shows the real time, also with reduced motion.
 */
export function HoldButton({
  label,
  hint,
  onConfirm,
  disabled,
  className = '',
}: {
  label: string;
  hint: string;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [held, setHeld] = useState(false);
  const [told, setTold] = useState(false);
  const timer = useRef(0),
    fired = useRef(false);
  const id = useId();
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (disabled || held) return;
    fired.current = false;
    setHeld(true);
    setTold(false);
    timer.current = window.setTimeout(() => {
      fired.current = true;
      setHeld(false);
      onConfirm();
    }, 1200);
  };
  const stop = () => {
    if (!held) return;
    clearTimeout(timer.current);
    setHeld(false);
    if (!fired.current) setTold(true);
  };
  return (
    <span className="hald-wrap">
      <button
        type="button"
        className={`hald ${className}${held ? ' held' : ''}${told ? ' kort' : ''}`}
        disabled={disabled}
        aria-describedby={id}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') stop();
        }}
        onBlur={stop}
      >
        <span className="fyll" aria-hidden="true" />
        <span>{label}</span>
      </button>
      <span
        id={id}
        className={told ? 'hald-hint synleg' : 'hald-hint'}
        role={told ? 'status' : undefined}
      >
        {hint}
      </span>
    </span>
  );
}

/** The thumb of a segmented control glides to the chosen item (token durations, so reduced motion jumps). */
function useThumb(selector: string, chosen: string) {
  const box = useRef<HTMLDivElement>(null),
    thumb = useRef<HTMLSpanElement>(null),
    placed = useRef(false);
  useLayoutEffect(() => {
    const row = box.current;
    if (!row) return;
    const place = () => {
      const t = thumb.current,
        on = row.querySelector<HTMLElement>(selector);
      if (!t) return;
      t.style.opacity = on ? '1' : '0';
      if (!on) return;
      if (!placed.current) t.style.transition = 'none';
      t.style.width = `${on.offsetWidth}px`;
      t.style.transform = `translateX(${on.offsetLeft}px)`;
      if (!placed.current) {
        void t.offsetWidth;
        t.style.transition = '';
        placed.current = true;
      }
      // Keep the chosen tab visible on phones and when the window gets narrower.
      if (row.scrollWidth > row.clientWidth) {
        const left = on.offsetLeft,
          right = left + on.offsetWidth;
        if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left - 24);
        else if (right > row.scrollLeft + row.clientWidth)
          row.scrollLeft = right - row.clientWidth + 24;
      }
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(place);
    watch.observe(row);
    for (const item of row.querySelectorAll('a,button')) watch.observe(item);
    return () => watch.disconnect();
  }, [chosen]);
  return { box, thumb };
}

/** Segmented control: one choice among a few options. */
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const { box, thumb } = useThumb('button[aria-pressed="true"]', value);
  return (
    <div className="seg" role="group" aria-label={label} ref={box}>
      <span className="seg-thumb" ref={thumb} aria-hidden="true" />
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * The views of one place (a round, «Personvern», «Skjema») as links in a segmented control: each view
 * has its own address, so back, reload and a shared link land on the same view.
 */
export function Faner({
  label,
  items,
  current,
}: {
  label: string;
  items: readonly (readonly [href: string, text: ReactNode])[];
  current: string;
}) {
  const { box, thumb } = useThumb('a[aria-current="page"]', current);
  return (
    <nav className="seg faner" aria-label={label} ref={box}>
      <span className="seg-thumb" ref={thumb} aria-hidden="true" />
      {items.map(([href, text]) => (
        <a
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          onClick={(e) => follow(e, href)}
        >
          {text}
        </a>
      ))}
    </nav>
  );
}

/**
 * A modal panel: while `open`, everything outside `keep` is inert (no focus, no clicks), and focus goes
 * back to `opener` when it closes.
 */
export function useModal(open: boolean, opener: { current: HTMLElement | null }, keep: string) {
  useEffect(() => {
    if (!open) return;
    const rest = [
      ...document.querySelectorAll<HTMLElement>(`#sidemeny, .topplinje, .hopp, ${keep}`),
    ];
    for (const el of rest) el.inert = true;
    return () => {
      for (const el of rest) el.inert = false;
      opener.current?.focus();
    };
  }, [open]);
}
