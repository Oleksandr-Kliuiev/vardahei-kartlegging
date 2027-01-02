import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ease, reduced, stagger } from '@varde/ui/motion';
import {
  activateSession,
  clearSession,
  hasUnsavedDrafts,
  hasUnsentText,
  person,
} from './draft-session.js';
import { listen, tell, unsentElsewhere } from './innlogging.js';
import { Stoppa, type Stop, type Why } from './stoppa.js';
import { api, endSession, isSigningOut } from './api.js';
import { signedInAgain, useEvents } from './events.js';
import { ErrorMessage } from './queries.js';
import {
  askBeforeClosing,
  goTo,
  follow,
  hasNoCopy,
  unsentHere,
  watchNavigation,
  leaveAfterLogout,
  customerRoute,
} from './nav.js';
import { resolve, warm } from './routes.js';
import { Arbeid } from './arbeid.js';
import { Nytt, type Slag } from './nytt.js';
import { Botnlinje, NewProvider, Sidebar, Toasts, sectionOf, useToast } from './shell.js';
import { Palette } from './sok.js';
import './rom.css';

const NAV_KEY = 'varde:meny';
function storedNavClosed(): boolean {
  try {
    return localStorage.getItem(NAV_KEY) === 'closed';
  } catch {
    return false;
  }
}
function storeNavClosed(closed: boolean) {
  try {
    localStorage.setItem(NAV_KEY, closed ? 'closed' : 'open');
  } catch {
    /* The choice still holds for this visit. */
  }
}

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false } },
  });
  // Keep a place in a conversation through a long meeting, within this tab only.
  client.setQueryDefaults(['work'], { gcTime: Infinity });
  return client;
}

function Shell({ name }: { name: string | null }) {
  const client = useQueryClient();
  const connected = useEvents(client);
  const toast = useToast();
  const where = () => ({
    path: window.location.pathname.replace(/\/$/, '') || '/admin',
    search: window.location.search,
  });
  const presentation = useRef(customerRoute());
  const [{ path, search }, setWhere] = useState(where);
  // Phone: the menu is a drawer, opened from the bottom bar. Wider: a rail of icons when there is little room
  // (CSS), or when the person has made it one.
  const [menu, setMenu] = useState(false);
  const [wide, setWide] = useState(() => window.matchMedia?.('(min-width: 701px)').matches ?? true);
  const [collapsed, setCollapsed] = useState(storedNavClosed);
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 701px)');
    if (!query) return;
    const change = () => {
      setWide(query.matches);
      if (query.matches) setMenu(false);
    };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menu]);
  const toggleMenu = () => {
    if (!wide) return setMenu(!menu);
    setCollapsed(!collapsed);
    storeNavClosed(!collapsed);
  };
  const [palette, setPalette] = useState(false);
  /** «Nytt» is open: from the start, for one kind of thing, or with that chosen already. */
  const [making, setMaking] = useState<{ start?: Slag; only?: 'runde' | undefined } | null>(null);
  const make = (only?: 'runde') => {
    setMenu(false);
    setMaking({ only });
  };
  const main = useRef<HTMLElement>(null),
    frame = useRef<HTMLDivElement>(null);
  // A layout effect, so the listener is there before any page's effect moves an old address on.
  useLayoutEffect(() => {
    const exit = (ev: Event) => {
      if ((ev as CustomEvent<string>).detail === presentation.current)
        presentation.current = undefined;
    };
    const pop = () => {
      const id = customerRoute();
      if (presentation.current && presentation.current !== id) {
        window.history.replaceState(
          window.history.state,
          '',
          `/admin/samtalar/${presentation.current}/oppsummering?vis=kunde`,
        );
      } else presentation.current = id;
      setPalette(false);
      setMaking(null);
      setMenu(false);
      setWhere(where());
    };
    window.addEventListener('varde:end-presentation', exit);
    const stopWatching = watchNavigation(pop);
    return () => {
      window.removeEventListener('varde:end-presentation', exit);
      stopWatching();
    };
  }, []);
  // ⌘K / Ctrl+K opens the palette from anywhere; Esc closes the menu on narrow screens.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // Under an open work panel the search could not be reached: that work comes first.
        if (!presentation.current && !frame.current?.inert) setPalette(true);
      } else if (e.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, []);
  // A new place enters in reading order; the first view is shown as it is, and moving between the
  // views of one round or of «Personvern» keeps the page still.
  const place = path.replace(
    /^(\/admin\/(?:rounds\/[0-9a-f-]{36}|samtalar\/runde\/[0-9a-f-]{36}|personvern))\/.*$/i,
    '$1',
  );
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = main.current;
    if (!el) return;
    if (window.scrollY) window.scrollTo({ top: 0, behavior: 'auto' });
    if (reduced()) return;
    // Another view of the same client, or of the library: its heading and tabs stand still.
    const same = home.current === homeOf(path);
    const layers = [...el.querySelectorAll(':scope > *')].filter(
      (layer) => !same || !layer.matches('.rom-topp, .sidetittel, .faner, .seg-lenkjer'),
    );
    const id = 'varde-page-in';
    void stagger(
      layers,
      [
        { opacity: same ? 0 : 0.4, transform: `translateY(${same ? 6 : 12}px)` },
        { opacity: 1, transform: 'none' },
      ],
      {
        id,
        duration: same ? 240 : 360,
        step: same ? 0 : 32,
        max: 5,
        easing: ease.inn,
        fill: 'backwards',
      },
    );
    return () => {
      for (const layer of layers) {
        for (const motion of layer.getAnimations?.() ?? []) {
          if (motion.id === id) motion.cancel();
        }
      }
    };
  }, [place]);
  const home = useRef('');
  useLayoutEffect(() => {
    home.current = homeOf(path);
  }, [path]);
  const leaving = useRef(false);
  async function logout() {
    if (leaving.current) return;
    leaving.current = true;
    const who = person();
    const here = unsentHere() || hasUnsavedDrafts();
    // Asked also when this tab has some: a tab that does not answer keeps its text, for nobody said it goes.
    const asked = await unsentElsewhere(who);
    leaving.current = false;
    const unsaved = !here
      ? 'Ei anna Varde-fane har endringar som ikkje er lagra på tenaren.'
      : `Det finst endringar som ikkje er lagra på tenaren${asked ? ', både her og i ei anna Varde-fane' : ''}.`;
    if (
      (here || asked) &&
      !window.confirm(`${unsaved} Loggar du ut, blir dei sletta. Logge ut likevel?`)
    )
      return;
    try {
      if (!(await endSession())) return;
    } catch {
      toast('Kunne ikkje logge ut. Prøv igjen.');
      return;
    }
    clearSession();
    tell({ type: 'out', who, asked });
    client.clear();
    leaveAfterLogout();
  }
  const section = sectionOf(path);
  const page = resolve(path, search);
  // One title per page for the tab, history and screen readers; pages with their own heading set it.
  useEffect(() => {
    if (page.heading) document.title = `${page.heading.doc ?? page.heading.title} – Varde`;
  }, [path, page.heading?.title, page.heading?.doc]);
  // Focus mode: a conversation at the table and its summary fill the window; their own bar leads back.
  const focus = page.focus === true || !!customerRoute();
  return (
    <Arbeid where={path + search}>
      <div
        ref={frame}
        onPointerOver={(e) => {
          const link = (e.target as Element).closest?.('a[href^="/admin"]');
          if (link) warm(link.getAttribute('href')!);
        }}
        className="skal"
        data-nav={focus ? 'fokus' : wide && collapsed ? 'closed' : 'open'}
      >
        <a
          className="hopp"
          href="#innhald"
          onClick={(e) => {
            // Not a new address: that asked about leaving a form that stays right where it is.
            e.preventDefault();
            const el = main.current!;
            el.tabIndex = -1;
            el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
            el.focus();
          }}
        >
          Hopp til innhald
        </a>
        {!focus && (
          <Sidebar
            path={path}
            go={follow}
            name={name}
            connected={connected}
            open={menu}
            onClose={() => setMenu(false)}
            onCollapse={toggleMenu}
            rail={wide && collapsed}
            onSearch={() => {
              setMenu(false);
              setPalette(true);
            }}
            onNew={() => make()}
            onLogout={() => {
              void logout();
            }}
          />
        )}
        {menu && !focus && <div className="slor" onClick={() => setMenu(false)} />}
        <div className="hovud">
          <main
            className={page.wide ? 'side side-vid' : 'side'}
            id="innhald"
            data-rom={section?.icon}
            ref={main}
          >
            {page.heading && (
              <div className="sidetittel">
                <div>
                  <h1>{page.heading.title}</h1>
                  {page.heading.intro && <p>{page.heading.intro}</p>}
                </div>
              </div>
            )}
            <NewProvider value={make}>
              <Suspense
                fallback={
                  <p className="under hentar" role="status">
                    Hentar sida …
                  </p>
                }
              >
                {page.element}
              </Suspense>
            </NewProvider>
          </main>
        </div>
        {!focus && (
          <Botnlinje
            path={path}
            go={follow}
            open={menu}
            onNew={() => make()}
            onMenu={() => setMenu(!menu)}
          />
        )}
        {making && (
          <Nytt
            key={making.start?.label ?? making.only ?? 'alt'}
            path={path}
            {...making}
            onClose={() => setMaking(null)}
          />
        )}
        <Palette
          open={palette}
          path={path}
          // At the client's table: what waits for others is not shown before somebody asks for it.
          quiet={focus}
          onClose={() => setPalette(false)}
          go={goTo}
          onMake={(start) => setMaking({ start })}
        />
      </div>
    </Arbeid>
  );
}

/** What a page is a view of: a client, the library, the settings. */
const homeOf = (path: string) =>
  /^\/admin\/clients\/[0-9a-f-]{36}/i.exec(path)?.[0] ??
  (/^\/admin\/surveys(\/(guidar|sjekklister|funn|malar|papirkorg))?$/.test(path)
    ? '/admin/surveys'
    : path.startsWith('/admin/settings')
      ? '/admin/settings'
      : path);

interface Login {
  name: string | null;
  /** The person's label for unsent text, and the one of this sign-in (draft-session.ts). */
  draftOwner?: string;
  draftScope?: string;
}
/** A server from before 14.12 (after a rollback) knows only the sign-in. */
const ownerOf = (login: Login | undefined) => login?.draftOwner ?? login?.draftScope ?? '';

function Workspace({ login }: { login: Login }) {
  const { name, draftScope: session } = login;
  const scope = ownerOf(login);
  const [client] = useState(createQueryClient);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    // The isolated query cache still needs the name for I dag and Start samtale.
    client.setQueryData(['session'], { name });
  }, [client, name]);
  useLayoutEffect(() => {
    activateSession(scope, session);
    tell({ type: 'in', who: scope });
    setReady(true);
  }, [scope, session]);
  // Text of an editor that has been left, or that a reload put away, is in this tab only.
  useEffect(() => askBeforeClosing(hasUnsentText), []);
  useLayoutEffect(() => () => client.clear(), [client]);
  if (!ready) return null;
  return (
    <QueryClientProvider client={client}>
      <Toasts>
        <Shell name={name} />
      </Toasts>
    </QueryClientProvider>
  );
}

function Session() {
  const [stopped, setStopped] = useState<Stop | null>(null);
  const me = useQuery({ queryKey: ['session'], queryFn: () => api<Login>('/auth/me') });
  const scope = ownerOf(me.data);
  /** The session ended while the view for the customer was on the screen. */
  const over = useRef(false);
  useEffect(() => {
    const stop = (why: Why) => {
      const lost = hasNoCopy();
      setStopped((now) => now ?? { why, forget: false, lost });
    };
    // In front of a customer the view stays as it is, an hour of talk or not. Leaving it says that the
    // session is over, before anything of what is behind it is drawn: that is not for the customer.
    const ended = () => {
      over.current = !!customerRoute();
      if (!over.current) stop('ended');
    };
    const left = () => {
      if (over.current) stop('ended');
    };
    const forbidden = (event: Event) =>
      stop((event as CustomEvent<unknown>).detail === 'scope' ? 'other' : 'forbidden');
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restore);
    window.addEventListener('varde:forbidden', forbidden);
    window.addEventListener('varde:ended', ended);
    window.addEventListener('varde:end-presentation', left);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('varde:forbidden', forbidden);
      window.removeEventListener('varde:ended', ended);
      window.removeEventListener('varde:end-presentation', left);
    };
  }, []);
  useEffect(
    () =>
      listen({
        in: (who) => {
          // The same person has signed in again in another tab: a waiting tab goes on by itself.
          if (stopped && (who === scope || !scope)) window.location.reload();
          else if (scope && who !== scope) {
            const lost = hasNoCopy();
            setStopped((now) => now ?? { why: 'other', forget: false, lost });
          } else {
            // The page stayed (a form, the view for the customer): what waited for the sign-in goes now.
            over.current = false;
            signedInAgain();
            unsentHere();
          }
        },
        // A tab the browser had put to sleep was not asked: what is unsent in it stays for its person.
        out: (who, asked) => {
          if (isSigningOut()) return; // Its own words: this tab is on its way to the start page.
          if (scope && who === scope) {
            const lost = hasNoCopy();
            const forget = asked || !hasUnsavedDrafts(who);
            setStopped((now) => ({ why: 'out', forget, lost: !asked && (lost || !!now?.lost) }));
          }
          // The tab works for another person by now, and the owner has said that the text goes.
          else if (asked) clearSession(who);
        },
      }),
    [scope, stopped],
  );
  if (stopped) return <Stoppa {...stopped} who={scope} />;
  if (!me.data)
    return (
      <main className="ark">
        <h1>Varde</h1>
        <ErrorMessage error={me.error} />
        <p>Hentar innlogging …</p>
      </main>
    );
  return <Workspace key={scope} login={me.data} />;
}

export function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <Session />
    </QueryClientProvider>
  );
}
