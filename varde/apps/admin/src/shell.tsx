// Admin frame (Vardestien): sidebar with sections, live status and the signed-in person; top line with
// breadcrumbs and theme; ⌘K palette to jump anywhere; toasts. Pages keep their own content.
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { MotionChoice, ThemeSwitch } from './motion-choice.js';
import { animate, ease } from '@varde/ui/motion';
import { VurderingBrytar } from './sprak-val.js';
import { Icon, type IconName } from './icons.js';
import logo from './logo.png';
import { useInterviewRounds } from './samtale-models.js';
import { useClients, useRounds, useSurveys } from './queries.js';
import { holdFocus } from './widgets.js';

export interface Section {
  url: string;
  label: string;
  icon: IconName;
  /** The lower group of the menu, below a line: «Personvern» and «Innstillingar» (2.17). */
  bottom?: boolean;
  /** Page heading and intro when they differ from the menu label. */
  title?: string;
  intro?: string;
  /** Has pages below its URL (`/admin/rounds/<round>`). */
  sub?: boolean;
}
/** Seven workspaces and two sections below. Each object has its own page. */
export const SECTIONS: Section[] = [
  { url: '/admin', label: 'I dag', icon: 'heim' },
  {
    url: '/admin/surveys',
    label: 'Skjema',
    icon: 'skjema',
    intro:
      'Skjema og reglane for funn. Eit skjema opnar utkastet om det finst, elles den nyaste versjonen.',
    sub: true,
  },
  {
    url: '/admin/rounds',
    label: 'Rundar',
    icon: 'flagg',
    intro:
      'Ein runde er eitt skjema hos ein eller fleire kundar. Opne ein runde for framdrift, utsending, resultat og rapportar.',
    sub: true,
  },
  {
    url: '/admin/clients',
    label: 'Kundar',
    icon: 'bygg',
    intro: 'Opne ein kunde for rundane, utviklinga over tid, rapportar og seminar.',
    sub: true,
  },
  {
    url: '/admin/seminars',
    label: 'Seminar',
    icon: 'folk',
    intro: 'Påmelding, materiell og invitasjon. Varde sender ingenting av seg sjølv.',
    sub: true,
  },
  {
    // 2.20 (decision 1 of 06.11): conversations with key people at the client's table.
    url: '/admin/samtalar',
    label: 'Samtalar',
    icon: 'prat',
    intro:
      'Samtalar med nøkkelpersonar hos kundane, runde for runde. Opne runda for å finne kunden og starte samtalen.',
    sub: true,
  },
  {
    // 2.31: what is done about the findings, for every client.
    url: '/admin/tiltak',
    label: 'Tiltak',
    icon: 'tiltak',
    intro:
      'Kva som er planlagt for kundane, og tiltaka de har avtalt: kva som er over tida, og kva som kjem.',
  },
  {
    url: '/admin/personvern',
    label: 'Personvern',
    icon: 'skjold',
    bottom: true,
    intro:
      'Eksport, sletting, kontaktar som ventar på den årlege sjekken, og loggen over kven som gjorde kva.',
    sub: true,
  },
  {
    url: '/admin/settings',
    label: 'Innstillingar',
    icon: 'tannhjul',
    bottom: true,
    intro: 'Vel korleis Varde skal sjå ut på denne eininga, og kva nye skjema skal starte med.',
    sub: true,
  },
];

/** The section of a path; a section may have sub-paths (`/admin/rounds/<id>`). */
export function sectionOf(path: string): Section | undefined {
  return (
    SECTIONS.find((s) => s.url === path) ??
    SECTIONS.find((s) => s.sub === true && path.startsWith(`${s.url}/`))
  );
}

/* ---------- Toasts ---------- */
/** An optional action on a toast, for example «Angre» after a deletion; such toasts stay longer. */
export interface ToastAction {
  label: string;
  run: () => void;
}
/** Shows a toast; what it returns takes the toast away before its time. */
type Show = (message: string, action?: ToastAction) => () => void;
const ToastContext = createContext<Show>(() => () => undefined);
export const useToast = () => useContext(ToastContext);
export function Toasts({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; message: string; action?: ToastAction }[]>([]);
  const next = useRef(0);
  const show = useCallback<Show>((message, action) => {
    const id = ++next.current;
    const dismiss = () => setItems((list) => list.filter((t) => t.id !== id));
    setItems((list) => [...list, { id, message, ...(action ? { action } : {}) }]);
    setTimeout(dismiss, action ? 8000 : 3400);
    return dismiss;
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className="toast"
            ref={(el) => {
              if (el && !el.dataset['inn']) {
                el.dataset['inn'] = '1';
                void animate(
                  el,
                  [
                    { transform: 'translateY(16px) scale(.96)', opacity: 0 },
                    { transform: 'none', opacity: 1 },
                  ],
                  {
                    duration: 520,
                    easing: ease.fjor,
                  },
                );
              }
            }}
          >
            <Icon name="hake" small />
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  t.action!.run();
                  setItems((list) => list.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Sidebar ---------- */
export function Sidebar({
  path,
  go,
  name,
  connected,
  open,
  onClose,
  onCollapse,
  onSearch,
  onLogout,
}: {
  path: string;
  go: (event: MouseEvent<HTMLAnchorElement>, to: string) => void;
  name: string | null;
  connected: boolean;
  open: boolean;
  /** Closes the drawer on a narrow screen; the menu button is covered by the drawer then. */
  onClose: () => void;
  /** Hides the sidebar on a wide screen; the button to bring it back is in the top line then. */
  onCollapse: () => void;
  onSearch: () => void;
  onLogout: () => void;
}) {
  const nav = useRef<HTMLElement>(null),
    thumb = useRef<HTMLSpanElement>(null),
    placed = useRef(false);
  // The active marker glides to the current section, and stays on it when the window gets another height:
  // «Personvern» and «Innstillingar» stand at the bottom.
  useLayoutEffect(() => {
    const t = thumb.current,
      row = nav.current;
    if (!t || !row) return;
    const place = (glide: boolean) => {
      const a = row.querySelector<HTMLElement>('a[aria-current="page"]');
      t.style.opacity = a ? '1' : '0';
      if (!a) return;
      const height = `${a.offsetHeight}px`,
        to = `translateY(${a.offsetTop}px)`;
      if (t.style.height === height && t.style.transform === to) return;
      if (!glide) t.style.transition = 'none';
      t.style.height = height;
      t.style.transform = to;
      if (!glide) {
        void t.offsetWidth;
        t.style.transition = '';
      }
      placed.current = true;
    };
    place(placed.current);
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => place(false));
    watch.observe(row);
    return () => watch.disconnect();
  }, [path]);
  const initials = (name ?? 'V')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <aside className="sidemeny" id="sidemeny" data-open={open ? 'true' : 'false'}>
      <div className="sidemeny-topp">
        <a
          className="merke"
          href="/admin"
          onClick={(e) => go(e, '/admin')}
          aria-label="Varde, heim"
        >
          <span className="logo-plate">
            <img className="logo" src={logo} alt="Vardahei IT" />
          </span>
        </a>
        <button
          type="button"
          className="ikonknapp sidemeny-skjul"
          aria-label="Skjul menyen"
          title="Skjul menyen"
          onClick={onCollapse}
        >
          <Icon name="sidepanel" />
        </button>
        <button
          type="button"
          className="ikonknapp sidemeny-lukk"
          aria-label="Lukk menyen"
          onClick={onClose}
        >
          <Icon name="lukk" />
        </button>
      </div>
      <div className="produkt">
        <span className="produkt-sub">Kartlegging · seminar · oppfølging</span>
      </div>
      <button type="button" className="sok" onClick={onSearch}>
        <Icon name="sok" small />
        <span>Søk eller hopp til …</span>
        <kbd>⌘K</kbd>
      </button>
      <nav className="nav" aria-label="Hovudmeny" ref={nav}>
        <span className="nav-tommel" ref={thumb} aria-hidden="true" />
        {SECTIONS.map((s, i) => (
          <Fragment key={s.url}>
            {s.bottom && !SECTIONS[i - 1]?.bottom && (
              <span className="nav-skilje" aria-hidden="true" />
            )}
            <a
              href={s.url}
              aria-current={sectionOf(path) === s ? 'page' : undefined}
              onClick={(e) => go(e, s.url)}
            >
              <Icon name={s.icon} />
              <span>{s.label}</span>
            </a>
          </Fragment>
        ))}
      </nav>
      <div className="sidemeny-fot">
        <div className="sanntid" role="status">
          <span className={connected ? 'live-dot' : 'live-dot av'} aria-hidden="true" />
          <span>{connected ? 'Oppdatert i sanntid' : 'Koplar til sanntid …'}</span>
        </div>
        <div className="meg">
          <span className="avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="meg-namn">{name ?? 'Du er logga inn'}</span>
          <button
            type="button"
            className="ikonknapp"
            aria-label="Logg ut"
            title="Logg ut"
            onClick={onLogout}
          >
            <Icon name="loggut" small />
          </button>
        </div>
      </div>
    </aside>
  );
}

/* ---------- Top line ---------- */
export function Topbar({
  section,
  wide,
  open,
  canBack,
  onBack,
  onMenu,
  vurdering = false,
}: {
  section: string;
  /** A wide screen has the sidebar next to the page; a narrow one has a drawer. */
  wide: boolean;
  /** The sidebar is shown (wide) or the drawer is open (narrow). */
  open: boolean;
  canBack: boolean;
  onBack: () => void;
  onMenu: () => void;
  /** The page shows assessments: the person's «Vis vurdering som» sits next to the theme (2.27). */
  vurdering?: boolean;
}) {
  const [shadow, setShadow] = useState(false);
  useEffect(() => {
    const scroll = () => setShadow(window.scrollY > 8);
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  return (
    <header className={shadow ? 'topplinje skuggar' : 'topplinje'}>
      {(!wide || !open) && (
        <button
          type="button"
          className="ikonknapp menyknapp"
          aria-label={open ? 'Lukk menyen' : 'Opne menyen'}
          title={open ? 'Lukk menyen' : 'Opne menyen'}
          aria-expanded={open}
          aria-controls="sidemeny"
          onClick={onMenu}
        >
          <Icon name={wide ? 'sidepanel' : 'meny'} />
        </button>
      )}
      <button
        type="button"
        className="ikonknapp tilbakeknapp"
        aria-label="Tilbake"
        title="Tilbake"
        disabled={!canBack}
        onClick={onBack}
      >
        <Icon name="tilbake" />
      </button>
      <div className="smular">
        <span>Varde</span>
        <span aria-hidden="true">/</span>
        <b>{section}</b>
      </div>
      <div className="topp-hogre">
        {vurdering && <VurderingBrytar />}
        <MotionChoice />
        <ThemeSwitch />
      </div>
    </header>
  );
}

/* ---------- ⌘K palette ---------- */
interface Hit {
  label: string;
  hint: string;
  to: string;
  icon: IconName;
}
/** Views inside the places, found by their old names too (2.17: «Funn», «Eksport» and «Sletting» moved). */
const PLACES: Hit[] = [
  { label: 'Funn-reglar', hint: 'Skjema', to: '/admin/surveys/funn', icon: 'lyspare' },
  { label: 'Ny runde', hint: 'Rundar', to: '/admin/rounds?ny=1', icon: 'flagg' },
  { label: 'Rapportar', hint: 'Vel kunde', to: '/admin/clients', icon: 'dok' },
  {
    label: 'Tiltakskatalog',
    hint: 'Skjema',
    to: '/admin/surveys/funn#tiltakskatalog',
    icon: 'lyspare',
  },
  { label: 'Eksport', hint: 'Personvern', to: '/admin/personvern/eksport', icon: 'ned' },
  { label: 'Sletting', hint: 'Personvern', to: '/admin/personvern/sletting', icon: 'slett' },
  { label: 'Kontaktar', hint: 'Personvern', to: '/admin/personvern/kontaktar', icon: 'folk' },
  { label: 'Logg', hint: 'Personvern', to: '/admin/personvern/logg', icon: 'dok' },
];
export function Palette({
  open,
  onClose,
  go,
}: {
  open: boolean;
  onClose: () => void;
  go: (to: string) => void;
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const talks = useInterviewRounds(open);
  const clients = useClients(),
    rounds = useRounds(),
    surveys = useSurveys();
  const box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!open) return;
    setQ('');
    setSel(0);
    const back = holdFocus(box.current!, document.activeElement, '.palett-bakgrunn');
    input.current?.focus();
    void animate(
      box.current,
      [
        { opacity: 0, transform: 'translateX(-50%) scale(.97) translateY(-6px)' },
        { opacity: 1, transform: 'translateX(-50%)' },
      ],
      {
        duration: 380,
        easing: ease.fjor,
        fill: 'none',
      },
    );
    return back;
  }, [open]);
  useEffect(() => {
    list.current?.children[sel]?.scrollIntoView?.({ block: 'nearest' });
  }, [sel]);
  if (!open) return null;
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wantReport = terms.some((word) => word.startsWith('rapport'));
  const hits: Hit[] = [
    ...SECTIONS.map((s) => ({ label: s.label, hint: 'Side', to: s.url, icon: s.icon })),
    ...PLACES,
    ...(clients.data ?? []).map((c) => ({
      label: c.name,
      hint: 'Kunde',
      to: `/admin/clients/${c.id}`,
      icon: 'bygg' as const,
    })),
    ...(rounds.data ?? []).map((r) => ({
      label: r.name,
      hint: 'Runde',
      to: `/admin/rounds/${r.id}`,
      icon: 'flagg' as const,
    })),
    ...(Array.isArray(talks.data) ? talks.data : []).map((r) => ({
      label: r.name,
      hint: 'Samtalerunde',
      to: `/admin/samtalar/runde/${r.id}`,
      icon: 'flagg' as const,
    })),
    ...(q.trim()
      ? (rounds.data ?? [])
          .filter((r) => r.status === 'closed' || r.status === 'archived')
          .map((r) => ({
            label: `Rapport frå runden · ${r.name}`,
            hint: 'Rapportar',
            to: `/admin/rounds/${r.id}/rapportar`,
            icon: 'dok' as const,
          }))
      : []),
    ...(q.trim()
      ? (clients.data ?? [])
          .filter((c) => wantReport || !c.archived_at)
          .map((c) => ({
            label: `Samla kunderapport · ${c.name}`,
            hint: 'Rapportar',
            to: `/admin/clients/${c.id}/rapport`,
            icon: 'dok' as const,
          }))
      : []),
    // A survey opens where it is worked on: the draft when there is one, else the newest version.
    ...(surveys.data ?? []).flatMap((s) => {
      const target = s.draft?.id ?? s.versions[0]?.id;
      return target
        ? [
            {
              label: s.title ?? s.key,
              hint: 'Skjema',
              to: `/admin/surveys/${target}`,
              icon: 'skjema' as const,
            },
          ]
        : [];
    }),
  ].filter((h) => {
    const words = [h.label];
    if (h.to === '/admin/rounds?ny=1') words.push('Start ein runde');
    if (h.to.endsWith('/rapport')) words.push('Rapportar');
    const text = words.join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const pick = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    go(h.to);
  };
  return (
    <>
      <div className="palett-bakgrunn" onClick={onClose} />
      <div className="palett" role="dialog" aria-modal="true" aria-label="Søk og hopp" ref={box}>
        <div className="palett-sok">
          <Icon name="sok" />
          <input
            ref={input}
            type="text"
            value={q}
            placeholder="Søk etter kunde, runde, samtale eller rapport"
            aria-label="Søk"
            aria-controls="palett-liste"
            aria-activedescendant={hits[sel] && `palett-${sel}`}
            autoComplete="off"
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, hits.length - 1));
              else if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0));
              else if (e.key === 'Enter') pick(hits[sel]);
              else if (e.key === 'Escape') onClose();
              else return;
              e.preventDefault();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palett-liste" id="palett-liste" role="listbox" aria-label="Treff" ref={list}>
          {hits.length === 0 && (
            <li className="palett-tom" role="status">
              Ingen treff. Søk etter ein kunde, ein runde, eit skjema eller ei side.
            </li>
          )}
          {hits.map((h, i) => (
            <li
              key={`${h.hint}:${h.to}`}
              id={`palett-${i}`}
              role="option"
              aria-selected={i === sel}
              // Not when the list scrolls under a pointer that is still.
              onMouseMove={(e) => (e.movementX || e.movementY) && setSel(i)}
              onClick={() => pick(h)}
            >
              <Icon name={h.icon} small />
              <span>{h.label}</span>
              <small>{h.hint}</small>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
