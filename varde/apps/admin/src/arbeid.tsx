// Work done from a line (2.35, the portal concept of 23.12): a panel over the page for a message, a deadline, a
// measure, a report or a round to start, and «Gjort i dag» at once. What was done is said with «Angre»; when
// more of the same waits, the panel goes on to the next, and says it there, where it covers nothing.
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import type { Act, Job } from './idag-saker.js';
import type { Opplegg } from './opplegg-models.js';
import { todayValue } from './overview.js';
import { foldAway } from './rorsle.js';
import { useToast } from './shell.js';

const load = () => import('./arbeid-panel.js');
const ArbeidPanel = lazy(load);
/** The pointer is on a button that opens the panel: its file is on the way before the press. */
export const warmPanel = () => void load().catch(() => undefined);

/** What was done, and the way back when there is one. */
export interface Said {
  text: string;
  undo?: (() => Promise<unknown>) | undefined;
  /** Something else than «Angre» to go on with. */
  on?: { label: string; run: () => void } | undefined;
}
export interface Work {
  job: Job;
  /** What was just done, when this panel came after something else. */
  said: { text: string; undo: (() => void) | null; busy: boolean } | null;
  /** The work is done: on to the next, or back to the page. */
  finish: (said: Said, next?: Job | null) => Promise<void>;
  /** Another one of the same, with nothing done in this. */
  turn: (job: Job) => void;
  onClose: () => void;
  /** What is typed and not saved, by what it is for: a panel that is closed gives it back when it opens. */
  kept: Map<string, string>;
}

/** How long a message with a way back stands on the page (shell.tsx). */
const TOAST = 8000;

const ArbeidContext = createContext<{
  /** Does what the button of a line says; `key` is the line. */
  act: (key: string, own: Exclude<Act, { to: string }>, from: Element) => void;
  /** `from`: what was pressed, which gets the focus back. Safari gives a pressed button none. */
  open: (job: Job, from: Element) => void;
  /** The line being saved. */
  busy: string | null;
}>({ act: () => undefined, open: () => undefined, busy: null });
export const useArbeid = () => useContext(ArbeidContext);

/** The line that was pressed gets the focus back; when it is gone, for that is what the work was for, the page's
 * heading does. */
function giveBack(to: Element) {
  requestAnimationFrame(() => {
    if (to instanceof HTMLElement && to.isConnected && to !== document.body) {
      to.focus({ preventScroll: true });
      // A heading takes no focus by itself.
      if (document.activeElement === to) return;
    }
    const h1 = document.querySelector<HTMLElement>('main h1');
    if (!h1) return;
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  });
}

export function Arbeid({ where, children }: { where: string; children: ReactNode }) {
  const queries = useQueryClient();
  const toast = useToast();
  const [job, setJob] = useState<Job | null>(null);
  /** Each panel has its number. An answer that comes when its panel is left does not bring it back. */
  const [at, setAt] = useState(0);
  const live = useRef(0);
  const kept = useRef(new Map<string, string>());
  /** What stands in the panel, and the work it came from (null: from a line on the page). */
  const [said, setSaid] = useState<(Said & { from: Job | null }) | null>(null);
  /** The one message on the page: the next takes its place, and an open panel takes it in. */
  const shown = useRef<{ what: Said; dismiss: () => void } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const opener = useRef<Element | null>(null);
  const show = (next: Job | null, what: (Said & { from: Job | null }) | null = null) => {
    setAt(++live.current);
    setJob(next);
    setSaid(what);
  };
  const close = () => show(null);
  // Another page is another place: the panel belongs to the one it was opened from. Before the page's own effects:
  // its address may ask for a panel of its own.
  useLayoutEffect(close, [where]);
  useEffect(() => {
    if (job || !opener.current) return;
    const back = opener.current;
    opener.current = null;
    giveBack(back);
  }, [job]);
  const refresh = () =>
    Promise.all(
      [['rounds'], ['progress'], ['innsikt']].map((queryKey) =>
        queries.invalidateQueries({ queryKey }),
      ),
    );
  const undo = async (what: Said, back?: () => void) => {
    const mine = live.current;
    setUndoing(true);
    try {
      await what.undo!();
      await refresh();
      if (live.current === mine) back?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Kunne ikkje angre. Prøv igjen.');
    } finally {
      setUndoing(false);
    }
  };
  const hush = () => {
    const now = shown.current;
    shown.current = null;
    now?.dismiss();
    return now?.what ?? null;
  };
  const tell = (what: Said) => {
    hush();
    const dismiss = toast(
      what.text,
      what.on ??
        (what.undo
          ? {
              label: 'Angre',
              run: () => {
                shown.current = null;
                void undo(what);
              },
            }
          : undefined),
    );
    const mine = { what, dismiss };
    shown.current = mine;
    // Gone by itself: a panel opened later has nothing to take in.
    setTimeout(() => {
      if (shown.current === mine) shown.current = null;
    }, TOAST);
  };
  async function finish(what: Said, next?: Job | null) {
    // The list is new before the panel leaves it, so nothing that is done is seen waiting.
    await refresh();
    const here = live.current === at;
    if (here && next) return show(next, { ...what, from: job });
    if (here) close();
    tell(what);
  }
  /** «Gjort i dag»: the day that was chosen is used up, so from here the interval counts. */
  async function doneToday(
    key: string,
    { client, activity: id, title }: { client: string; activity: string; title: string },
    from: Element,
  ) {
    setBusy(key);
    const url = `/api/admin/clients/${client}/activities`;
    // The line folds away before the day is saved: the save is heard at once, and the new list would cut the fold off.
    const folding = foldAway(from.closest('li'));
    try {
      const [{ activities }] = await Promise.all([api<Opplegg>(url), folding]);
      const was = activities.find((a) => a.id === id);
      if (!was) throw new Error('Det er ikkje lenger planlagt.');
      const save = (body: object) => mutate<{ version: string }>(`${url}/${id}`, 'PUT', body);
      const { version } = await save({
        version: was.version,
        last_on: todayValue(),
        next_on: null,
      });
      await refresh();
      tell({
        text: `«${title}» er merkt som gjort i dag.`,
        undo: () =>
          save({
            version,
            last_on: was.last_on,
            next_on: was.next_on,
            planned_on: was.planned_on,
          }),
      });
      giveBack(from);
    } catch (e) {
      await refresh();
      toast(e instanceof Error ? e.message : 'Kunne ikkje lagre. Prøv igjen.');
    } finally {
      (await folding)();
      setBusy(null);
    }
  }
  const open = (next: Job, from: Element) => {
    opener.current = from;
    // Under the panel nothing can be pressed: what was just done can still be undone, in it.
    const last = hush();
    show(next, last?.undo ? { ...last, from: null } : null);
  };
  return (
    <ArbeidContext.Provider
      value={{
        busy,
        open,
        act: (key, own, from) => {
          if ('job' in own) open(own.job, from);
          else if (!busy) void doneToday(key, own.done, from);
        },
      }}
    >
      {children}
      {job && (
        <Suspense fallback={null}>
          <ArbeidPanel
            key={at}
            job={job}
            said={
              said && {
                text: said.text,
                busy: undoing,
                undo: said.undo
                  ? () => void undo(said, () => (said.from ? show(said.from) : setSaid(null)))
                  : null,
              }
            }
            finish={finish}
            turn={show}
            onClose={close}
            kept={kept.current}
          />
        </Suspense>
      )}
    </ArbeidContext.Provider>
  );
}
