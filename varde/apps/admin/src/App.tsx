import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ease, reduced, stagger } from '@varde/ui/motion';
import { VurderingBrytar } from './sprak-val.js';
import { Utsyn } from './utsyn.js';
import { clearFormDrafts, DraftScope } from './form-draft.js';
import {
  activateSession,
  clearSession,
  hasUnsavedDrafts,
  recoveryHeader,
} from './draft-session.js';
import { api, endSession } from './api.js';
import { useEvents } from './events.js';
import { ErrorMessage } from './queries.js';
import { goTo, follow, watchNavigation, mayLeave, leaveAfterLogout, customerRoute } from './nav.js';
import { resolve } from './routes.js';
import { Palette, Sidebar, Toasts, Topbar, sectionOf, useToast } from './shell.js';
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
  // Narrow screen: the menu is a drawer. Wide screen: the same button hides and shows the sidebar.
  const [menu, setMenu] = useState(false);
  const [wide, setWide] = useState(() => window.matchMedia?.('(min-width: 861px)').matches ?? true);
  const [collapsed, setCollapsed] = useState(storedNavClosed);
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 861px)');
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
  const main = useRef<HTMLElement>(null);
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
        if (!presentation.current) setPalette(true);
      } else if (e.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, []);
  // A new place enters in reading order; the first view is shown as it is, and moving between the
  // views of one round or of «Personvern» keeps the page still.
  const place = path.replace(/^(\/admin\/(?:rounds\/[0-9a-f-]{36}|personvern))\/.*$/i, '$1');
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
    const layers = [...el.querySelectorAll(':scope > *')];
    const id = 'varde-page-in';
    void stagger(
      layers,
      [
        { opacity: 0.4, transform: 'translateY(12px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        id,
        duration: 360,
        step: 32,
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
  // «Tilbake» follows the browser history; a page opened straight from a link goes to «I dag».
  const canBack = window.history.length > 1 || path !== '/admin';
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else goTo('/admin');
  };
  async function logout() {
    if (!mayLeave()) return;
    if (
      hasUnsavedDrafts() &&
      !window.confirm(
        'Det finst endringar som ikkje er lagra på tenaren. Loggar du ut, blir dei lokale kopiane sletta. Logge ut likevel?',
      )
    )
      return;
    try {
      if (!(await endSession())) return;
    } catch {
      toast('Kunne ikkje logge ut. Prøv igjen.');
      return;
    }
    clearFormDrafts();
    clearSession();
    notifyTabs('');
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
  // Pages that show assessments carry the person's «Vis vurdering som» (2.27): one page deeper than a list.
  const vurdering = /^\/admin\/(rounds|clients|samtalar|seminars)\/(?!new$)./.test(path);
  return (
    <div className="skal" data-nav={focus ? 'fokus' : wide && collapsed ? 'closed' : 'open'}>
      <a className="hopp" href="#innhald">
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
          onSearch={() => setPalette(true)}
          onLogout={() => {
            void logout();
          }}
        />
      )}
      {menu && !focus && <div className="slor" onClick={() => setMenu(false)} />}
      <div className="hovud">
        {!focus && (
          <Topbar
            section={section?.label ?? 'Sida finst ikkje'}
            wide={wide}
            open={wide ? !collapsed : menu}
            canBack={canBack}
            onBack={back}
            onMenu={toggleMenu}
            vurdering={vurdering}
          />
        )}
        {vurdering && !focus && <VurderingBrytar className="vurdering-smal" />}
        <main
          className={page.wide ? 'side side-vid' : 'side'}
          id="innhald"
          data-rom={section?.icon}
          ref={main}
        >
          {page.heading && (
            <div className="sidetittel rom-utsyn">
              {section && <Utsyn key={section.icon} kind={section.icon} />}
              <div>
                <h1>{page.heading.title}</h1>
                {page.heading.intro && <p>{page.heading.intro}</p>}
              </div>
            </div>
          )}
          <Suspense
            fallback={
              <p className="under" role="status">
                Hentar sida …
              </p>
            }
          >
            {page.element}
          </Suspense>
        </main>
      </div>
      <Palette open={palette} onClose={() => setPalette(false)} go={goTo} />
    </div>
  );
}

function notifyTabs(scope: string) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('varde:login');
  channel.postMessage(scope);
  channel.close();
}

interface Login {
  name: string | null;
  draftScope?: string;
  draftProof?: string | null;
  resumeScope?: string | null;
}

function Workspace({ login }: { login: Login }) {
  const { draftScope: scope = '', name, draftProof, resumeScope } = login;
  const [client] = useState(createQueryClient);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    // The isolated query cache still needs the name for I dag and Start samtale.
    client.setQueryData(['session'], { name });
  }, [client, name]);
  useLayoutEffect(() => {
    activateSession(scope, draftProof, resumeScope);
    clearFormDrafts(scope);
    notifyTabs(scope);
    setReady(true);
  }, [client, scope, draftProof, resumeScope]);
  useLayoutEffect(() => () => client.clear(), [client]);
  if (!ready) return null;
  return (
    <QueryClientProvider client={client}>
      <Toasts>
        <DraftScope.Provider value={scope}>
          <Shell name={name} />
        </DraftScope.Provider>
      </Toasts>
    </QueryClientProvider>
  );
}

function Session() {
  const [forbidden, setForbidden] = useState(false);
  const me = useQuery({
    queryKey: ['session'],
    queryFn: () => api<Login>('/auth/me', { headers: recoveryHeader() }),
  });
  useEffect(() => {
    const deny = () => {
      activateSession('');
      clearFormDrafts();
      setForbidden(true);
    };
    const channel =
      typeof BroadcastChannel !== 'undefined' && me.data?.draftScope
        ? new BroadcastChannel('varde:login')
        : null;
    if (channel)
      channel.onmessage = (event) => {
        if (event.data !== me.data?.draftScope) deny();
      };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restore);
    window.addEventListener('varde:forbidden', deny);
    return () => {
      channel?.close();
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('varde:forbidden', deny);
    };
  }, [me.data?.draftScope]);
  if (forbidden)
    return (
      <main className="ark">
        <h1>Du har ikkje tilgang</h1>
        <p>Kontakt Vardahei IT om du treng tilgang.</p>
      </main>
    );
  if (!me.data)
    return (
      <main className="ark">
        <h1>Varde</h1>
        <ErrorMessage error={me.error} />
        <p>Hentar innlogging …</p>
      </main>
    );
  return <Workspace key={me.data.draftScope} login={me.data} />;
}

export function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <Session />
    </QueryClientProvider>
  );
}
