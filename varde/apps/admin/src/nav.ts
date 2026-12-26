import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { hasPageOnly } from './draft-session.js';

/** Forms somebody has written in, each with its part of the page. */
const drafts = new Map<symbol, string>();
const recoverable = new Set<symbol>();
const approved = new WeakSet<PopStateEvent>();
const leaveText = 'Du har endringar som ikkje er lagra. Vil du gå vidare utan å lagre?';

// Editors that save by themselves: each sends what waits and says whether anything did.
const editors = new Set<() => boolean>();
let coming = false;

/** Is something on this page not saved: a form somebody has written in, or an editor? Asks every editor,
 * as asking makes it send what waits. */
export const unsentHere = () =>
  [...editors].filter((unsent) => unsent()).length > 0 || drafts.size > 0;

/** Text that lives on this page only and goes with it: a form that changes something already saved keeps no copy of
 * what is written in it, and the tab can be out of room for the rest. */
export const hasNoCopy = () => drafts.size > recoverable.size || hasPageOnly();

function beforeUnload(event: BeforeUnloadEvent) {
  if (!unsentHere() || (coming && !hasNoCopy())) return;
  event.preventDefault();
  event.returnValue = true;
}

/** Closing the tab asks while this editor has unsent text, for the text lives in the tab only (14.12). */
export function askBeforeClosing(unsent: () => boolean) {
  editors.add(unsent);
  window.addEventListener('beforeunload', beforeUnload);
  return () => void editors.delete(unsent);
}

/** The tab goes to the sign-in and comes back to the same page: what is unsent waits in it, no question. */
export function comingBack() {
  coming = true;
  setTimeout(() => (coming = false), 5000);
}

/** Only dirty forms need the browser prompt (including when leaving this site). `part` names a form that
 * can be closed while the rest of the page stays (`mayLeave`). */
export function useDraftGuard(dirty: boolean, kept = false, part = '') {
  const [key] = useState(() => Symbol());
  function release() {
    drafts.delete(key);
    recoverable.delete(key);
    if (!drafts.size && !editors.size) window.removeEventListener('beforeunload', beforeUnload);
  }
  useLayoutEffect(() => {
    if (!dirty) return;
    drafts.set(key, part);
    if (kept) recoverable.add(key);
    window.addEventListener('beforeunload', beforeUnload);
    return release;
  }, [dirty, key, kept, part]);
  // A successful create may navigate before React has unmounted this form.
  // Release only this guard. A second editor still gets its own prompt.
  return release;
}

/** `part`: only that form closes. What is written elsewhere on the page stays there, and is not asked about. */
export function mayLeave(part?: string) {
  const left = [...drafts.keys()].filter((key) => part === undefined || drafts.get(key) === part);
  return (
    !left.length ||
    window.confirm(
      left.every((key) => recoverable.has(key))
        ? 'Du har eit utkast i denne fana. Ved avbrot eller utlogging blir det sletta. Vil du gå vidare?'
        : leaveText,
    )
  );
}

/** An address without the place on the page («#konklusjon»): going there leaves nothing. */
const page = (address: string) => address.split('#', 1)[0];

const step = () => {
  const current = window.history.state as { vardeStep?: unknown } | null;
  const value = current?.vardeStep;
  return typeof value === 'number' ? value : null;
};

/** A back/forward traversal has already changed the address when popstate arrives.
 * Return to the original entry if cancelled, without unmounting the editor or
 * adding a new entry. Links ask first and emit a single approved popstate. */
export function watchNavigation(update: () => void) {
  const history = window.history;
  let position = step() ?? 0;
  let href = window.location.href;
  if (step() === null) history.replaceState({ ...history.state, vardeStep: position }, '', href);
  let restoring = false;
  function pop(event: PopStateEvent) {
    let next = step();
    const within = page(window.location.href) === page(href);
    if (within && next === null) {
      next = position + 1;
      history.replaceState({ ...history.state, vardeStep: next }, '');
    }
    if (restoring && window.location.href === href) {
      restoring = false;
      return;
    }
    restoring = false;
    if (!approved.has(event) && !within && !mayLeave()) {
      if (next !== null && next !== position) {
        restoring = true;
        history.go(position - next);
      } else {
        history.replaceState({ ...history.state, vardeStep: position }, '', href);
      }
      return;
    }
    // The presentation guard can replace a Back target with the safe customer view.
    update();
    position = step() ?? 0;
    href = window.location.href;
  }
  window.addEventListener('popstate', pop);
  return () => window.removeEventListener('popstate', pop);
}

function move(href: string, replace: boolean, asked = false) {
  const here = window.location.href;
  if (!asked && page(new URL(href, here).href) !== page(here) && !mayLeave()) return;
  const state = { vardeStep: (step() ?? 0) + (replace ? 0 : 1) };
  if (replace) window.history.replaceState({ ...window.history.state, ...state }, '', href);
  else window.history.pushState(state, '', href);
  const event = new PopStateEvent('popstate', { state });
  approved.add(event);
  window.dispatchEvent(event);
}

export function leaveAfterLogout() {
  // The user already approved leaving before the sign-out request.
  drafts.clear();
  recoverable.clear();
  comingBack();
  window.location.assign('/');
}

/** `asked`: the person has just said yes to leaving (`mayLeave`), and the page had something to do first. */
export function goTo(href: string, asked = false) {
  move(href, false, asked);
}

/** `asked`: as for `goTo`. */
export function replaceTo(href: string, asked = false) {
  move(href, true, asked);
}

/** A link inside the app: a plain click stays in the page, a modified click opens a tab as usual. */
export function follow(event: MouseEvent<HTMLAnchorElement>, href: string) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goTo(href);
}

/** The tab title of a page with its own heading (a round, a client): «<name> – Varde». */
/** A form asked for in the address («?ny=…», from «Nytt»): it opens also on the page that is on the screen
 * already, once for each time it is asked for. `keep`: the page itself takes the question out of the address. */
export function useAskedFor(open: (params: URLSearchParams) => void, keep = false, name = 'ny') {
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const { search, pathname } = window.location;
    const params = new URLSearchParams(search);
    if (!params.has(name)) {
      seen.current = null;
      return;
    }
    if (seen.current === search) return;
    seen.current = search;
    open(params);
    if (keep) return;
    params.delete(name);
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', pathname + (rest ? `?${rest}` : ''));
    seen.current = null;
  });
}

export function useTitle(text: string | undefined) {
  useEffect(() => {
    if (text) document.title = `${text} – Varde`;
  }, [text]);
}

// Pin this presentation in this tab when Back would reveal the editor.
export function customerRoute() {
  const url = new URL(window.location.href);
  const path = url.pathname.match(/^\/admin\/samtalar\/([a-f0-9-]+)\/(oppsummering|referat)\/?$/i);
  return path && url.searchParams.get('vis') === 'kunde' ? path[1] : undefined;
}
export function leavePresentation(id: string) {
  window.dispatchEvent(new CustomEvent('varde:end-presentation', { detail: id }));
  replaceTo(`/admin/samtalar/${id}/oppsummering`);
}
