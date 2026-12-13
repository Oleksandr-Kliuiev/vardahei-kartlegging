import { useEffect, useLayoutEffect, useState, type MouseEvent } from 'react';

const drafts = new Set<symbol>();
const recoverable = new Set<symbol>();
const approved = new WeakSet<PopStateEvent>();
const leaveText = 'Du har endringar som ikkje er lagra. Vil du gå vidare utan å lagre?';

function beforeUnload(event: BeforeUnloadEvent) {
  if (!drafts.size) return;
  event.preventDefault();
  event.returnValue = true;
}

/** Only dirty forms need the browser prompt (including when leaving this site). */
export function useDraftGuard(dirty: boolean, kept = false) {
  const [key] = useState(() => Symbol());
  function release() {
    drafts.delete(key);
    recoverable.delete(key);
    if (!drafts.size) window.removeEventListener('beforeunload', beforeUnload);
  }
  useLayoutEffect(() => {
    if (!dirty) return;
    drafts.add(key);
    if (kept) recoverable.add(key);
    window.addEventListener('beforeunload', beforeUnload);
    return release;
  }, [dirty, key, kept]);
  // A successful create may navigate before React has unmounted this form.
  // Release only this guard. A second editor still gets its own prompt.
  return release;
}

export function mayLeave() {
  return (
    !drafts.size ||
    window.confirm(
      recoverable.size === drafts.size
        ? 'Du har eit utkast i denne fana. Ved avbrot eller utlogging blir det sletta. Vil du gå vidare?'
        : leaveText,
    )
  );
}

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
    const next = step();
    if (restoring && window.location.href === href) {
      restoring = false;
      return;
    }
    restoring = false;
    if (!approved.has(event) && window.location.href !== href && !mayLeave()) {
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

function move(href: string, replace: boolean) {
  if (new URL(href, window.location.href).href !== window.location.href && !mayLeave()) return;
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
  window.location.assign('/');
}

export function goTo(href: string) {
  move(href, false);
}

export function replaceTo(href: string) {
  move(href, true);
}

/** A link inside the app: a plain click stays in the page, a modified click opens a tab as usual. */
export function follow(event: MouseEvent<HTMLAnchorElement>, href: string) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goTo(href);
}

/** The tab title of a page with its own heading (a round, a client): «<name> – Varde». */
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
