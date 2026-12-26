// Admin frame (Vardestien; the portal concept of 23.12): the menu with search, «Nytt», the places and the
// person's own choices; a bottom bar on a phone; toasts. There is no top line: a page starts with its own heading.
// The search over it all is sok.tsx.
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { animate, ease } from '@varde/ui/motion';
import { Profil } from './profil.js';
import { Icon, type IconName } from './icons.js';
import logo from './logo.png';
import { VentarTal } from './ventar-tal.js';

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
  /** Where else its pages lie: a conversation keeps its address, and belongs to «Rundar». */
  also?: string;
}
/** Five places for the work and two below (2.36, the portal concept of 23.12). Conversations are a kind of round,
 * measures wait on «I dag», and check lists stand with the surveys. */
export const SECTIONS: Section[] = [
  { url: '/admin', label: 'I dag', icon: 'heim' },
  { url: '/admin/clients', label: 'Kundar', icon: 'bygg', sub: true },
  { url: '/admin/rounds', label: 'Rundar', icon: 'flagg', sub: true, also: '/admin/samtalar' },
  {
    url: '/admin/seminars',
    label: 'Seminar',
    icon: 'folk',
    intro: 'Påmelding, materiell og invitasjon. Varde sender ingenting av seg sjølv.',
    sub: true,
  },
  { url: '/admin/surveys', label: 'Skjema og lister', icon: 'skjema', sub: true },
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
    SECTIONS.find(
      (s) =>
        (s.sub === true && path.startsWith(`${s.url}/`)) ||
        (s.also !== undefined && (path === s.also || path.startsWith(`${s.also}/`))),
    )
  );
}

/* ---------- «Nytt» ---------- */
/** Opens «Nytt» from a page: on a client's page it is for that client. `only` narrows it to one kind of thing. */
export type MakeNew = (only?: 'runde') => void;
const NewContext = createContext<MakeNew>(() => undefined);
export const NewProvider = NewContext.Provider;
export const useNew = () => useContext(NewContext);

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
  rail,
  onSearch,
  onNew,
  onLogout,
}: {
  path: string;
  go: (event: MouseEvent<HTMLAnchorElement>, to: string) => void;
  name: string | null;
  connected: boolean;
  open: boolean;
  /** Closes the drawer on a narrow screen; the menu button is covered by the drawer then. */
  onClose: () => void;
  /** Makes the sidebar a rail of icons on a wide screen, and wide again. */
  onCollapse: () => void;
  rail: boolean;
  onSearch: () => void;
  /** «Nytt»: one place to start anything. */
  onNew: () => void;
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
          aria-label={rail ? 'Vis heile menyen' : 'Gjer menyen smal'}
          title={rail ? 'Vis heile menyen' : 'Gjer menyen smal'}
          aria-pressed={rail}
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
      <button type="button" className="sok" title="Søk eller gjer noko (⌘K)" onClick={onSearch}>
        <Icon name="sok" small />
        <span className="sok-lang">Søk eller gjer noko</span>
        <span className="sok-kort" aria-hidden="true">
          Søk
        </span>
        <kbd>⌘K</kbd>
      </button>
      <button type="button" className="btn nytt-knapp" title="Nytt" onClick={onNew}>
        <Icon name="pluss" small />
        <span>Nytt</span>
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
              title={rail ? s.label : undefined}
              aria-current={sectionOf(path) === s ? 'page' : undefined}
              onClick={(e) => go(e, s.url)}
            >
              <Icon name={s.icon} />
              <span>{s.label}</span>
              {s.url === '/admin' && <VentarTal />}
            </a>
          </Fragment>
        ))}
      </nav>
      <div className="sidemeny-fot">
        <Profil name={name} connected={connected} onLogout={onLogout} />
      </div>
    </aside>
  );
}

/* ---------- Bottom bar on a phone ---------- */
/** The three places used most, «Nytt» in the middle under the thumb, and the whole menu. */
export function Botnlinje({
  path,
  go,
  open,
  onNew,
  onMenu,
}: {
  path: string;
  go: (event: MouseEvent<HTMLAnchorElement>, to: string) => void;
  open: boolean;
  onNew: () => void;
  onMenu: () => void;
}) {
  const place = (url: string) => {
    const s = SECTIONS.find((x) => x.url === url)!;
    return (
      <a
        href={s.url}
        aria-current={sectionOf(path) === s ? 'page' : undefined}
        onClick={(e) => go(e, s.url)}
      >
        <Icon name={s.icon} />
        <span>{s.label}</span>
        {url === '/admin' && <VentarTal />}
      </a>
    );
  };
  return (
    <nav className="botnlinje" aria-label="Snarvegar">
      {place('/admin')}
      {place('/admin/clients')}
      <button type="button" className="botn-ny" aria-label="Nytt" onClick={onNew}>
        <Icon name="pluss" />
      </button>
      {place('/admin/rounds')}
      <button
        type="button"
        aria-label={open ? 'Lukk menyen' : 'Opne menyen'}
        aria-expanded={open}
        aria-controls="sidemeny"
        onClick={onMenu}
      >
        <Icon name="meny" />
        <span aria-hidden="true">Meny</span>
      </button>
    </nav>
  );
}
