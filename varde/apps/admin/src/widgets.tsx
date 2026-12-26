// Small shared pieces of the admin in the Vardestien style: a rolling number, a hold-to-confirm button,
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
    if (disabled || timer.current) return;
    fired.current = false;
    // The hint of an earlier short press stays while the button is held: taking it away moved the
    // button from under the pointer in a centred box, and the hold never completed (14.12).
    setHeld(true);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      fired.current = true;
      setHeld(false);
      setTold(false);
      onConfirm();
    }, 1200);
  };
  const stop = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = 0;
    setHeld(false);
    if (!fired.current) setTold(true);
  };
  return (
    <span className="hald-wrap">
      <button
        type="button"
        className={`hald ${className}${held ? ' held' : told ? ' kort' : ''}`}
        disabled={disabled}
        aria-describedby={id}
        onPointerDown={(e) => {
          if ((e.button ?? 0) === 0 && e.isPrimary !== false) start();
        }}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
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
  look = 'seg',
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  /** `faner`: the views of one thing on its page, looking as `Faner` does. */
  look?: 'seg' | 'faner';
}) {
  const { box, thumb } = useThumb('button[aria-pressed="true"]', value);
  return (
    <div className={look} role="group" aria-label={label} ref={box}>
      <span className="seg-thumb" ref={thumb} aria-hidden="true" />
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          <Val text={text} />
        </button>
      ))}
    </div>
  );
}

/** «Alle 12»: the word, and the number quieter than it. */
function Val({ text }: { text: string }) {
  const m = /^(.*\S) (\d+)$/.exec(text);
  return m ? (
    <span>
      {m[1]} <span className="tal">{m[2]}</span>
    </span>
  ) : (
    text
  );
}

/**
 * The views of one place (a round, a client, «Personvern») as links on one line, the chosen one underlined: each view
 * has its own address, so back, reload and a shared link land on the same view.
 */
export function Faner({
  label,
  items,
  current,
  look = 'faner',
}: {
  label: string;
  items: readonly (readonly [href: string, text: ReactNode])[];
  current: string;
  /** `seg`: kinds of one list, looking as the choice they are; else the views of one thing, underlined. */
  look?: 'faner' | 'seg';
}) {
  const { box, thumb } = useThumb('a[aria-current="page"]', current);
  return (
    <nav className={look === 'seg' ? 'seg seg-lenkjer' : 'faner'} aria-label={label} ref={box}>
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

/** What is looked up now and then, folded under the work: read first when it is opened. `facts` says the most of it. */
export function Meir({
  title,
  facts,
  start = false,
  keep = false,
  children,
}: {
  title: string;
  facts?: ReactNode;
  start?: boolean;
  /** Holds what is being written: there also while it is folded. */
  keep?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(start);
  return (
    <section className="del fold meir" aria-label={title}>
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <h2>{title}</h2>
          {facts && <span className="meir-fakta">{facts}</span>}
        </summary>
        <div className="fold-innhald">{(open || keep) && children}</div>
      </details>
    </section>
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
      ...document.querySelectorAll<HTMLElement>(`#sidemeny, .botnlinje, .hopp, ${keep}`),
    ];
    for (const el of rest) el.inert = true;
    return () => {
      for (const el of rest) el.inert = false;
      opener.current?.focus();
    };
  }, [open]);
}

/**
 * The same for a dialog that can stand anywhere on a page: everything beside `box` and beside what holds
 * it is inert, but not `veil` (a press on it closes). Returns the way back, which gives `opener` the focus.
 */
export function holdFocus(box: HTMLElement, opener: Element | null, veil = ':not(*)') {
  const rest: HTMLElement[] = [];
  for (let el = box; el.parentElement && el !== document.body; el = el.parentElement)
    for (const other of el.parentElement.children)
      if (other !== el && other instanceof HTMLElement && !other.inert && !other.matches(veil))
        rest.push(other);
  for (const el of rest) el.inert = true;
  if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
  return () => {
    for (const el of rest) el.inert = false;
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  };
}

/** «Korleis blir dette rekna?»: to its part of «Korleis vi vurderer» under Innstillingar (17.12). */
export function Korleis({ del }: { del: 'poeng' | 'tal' | 'grenser' | 'funn' }) {
  const to = `/admin/settings/vurdering#${del}`;
  return (
    <a className="tekstlenkje korleis" href={to} onClick={(e) => follow(e, to)}>
      Korleis blir dette rekna?
    </a>
  );
}
