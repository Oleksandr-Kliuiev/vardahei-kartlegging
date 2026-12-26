import { person, sessionHeader, sessionSignal } from './draft-session.js';
import { comingBack, hasNoCopy } from './nav.js';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** What the server said beside the message: for a 409, what is there now. */
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

/** The sign-in that comes back to this page; the server takes only pages of the admin (return-to.ts). */
export const loginUrl = () =>
  `/auth/login?return_to=${encodeURIComponent(window.location.pathname + window.location.search)}`;

/** The same, for another account than the one Microsoft would take by itself. */
export function chooseAccount() {
  comingBack();
  window.location.assign(`${loginUrl()}&konto=vel`);
}

// A late 401 from an in-flight request must not start a new sign-in
// while the browser is leaving the signed-out workspace.
let signingOut = false;
/** This tab has signed the person out and is leaving. */
export const isSigningOut = () => signingOut;
export async function endSession(): Promise<boolean> {
  if (signingOut) return false;
  signingOut = true;
  try {
    const result = await fetch('/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'manual',
    });
    if (result.type === 'opaqueredirect' || result.ok || result.status === 401) return true;
    throw new Error('Logout failed');
  } catch (error) {
    signingOut = false;
    throw error;
  }
}

// The last sign of a person in this tab. Without one, a session that has ended stays ended: an open tab
// signed itself in again for as long as the computer was on, so the idle limit meant nothing, and two
// tabs that woke at once tripped each other up (14.12).
let seen = Date.now();
/** The last time the server heard from a person here. */
let heard = Date.now();
const AWAY = 2 * 60_000;
const QUIET = 10 * 60_000;
function here() {
  seen = Date.now();
  // Reading, searching a list and turning pages ask the server for nothing: an hour of it ended the session
  // of somebody who was working. The answer does not matter; what needs the session finds out by itself.
  if (seen - heard < QUIET || !person()) return;
  heard = seen;
  void fetch('/auth/me', { credentials: 'same-origin' }).catch(() => undefined);
}
// «click» and «input» come alone from a screen reader, voice control and dictation.
for (const sign of ['pointerdown', 'keydown', 'wheel', 'click', 'input'])
  window.addEventListener(sign, here, { capture: true, passive: true });
/** Nobody has touched this tab for a while. What it asks for then, it asks for by itself. */
const away = () => Date.now() - seen > AWAY;

/** Is somebody at this tab? A request from one left alone is answered, but the server does not count it as use of
 * Varde, and the idle limit goes on. */
function attended(): Record<string, string> {
  if (away()) return { 'X-Varde-Away': '1' };
  heard = Date.now();
  return {};
}
/** What every request says about the one who sends it (`api`, and the editors that save field by field). */
export const requestHeaders = () => ({ ...sessionHeader(), ...attended() });

/** A page asks for several things at once, and when the session is over each of them says so. The first one sends
 * the tab to the sign-in; the rest would start that journey again (23.12: up to five times). */
let left = -Infinity;
const ON_THE_WAY = 5000;

/** The session has ended: to the sign-in and back to this page, or a page that waits for the person. Text
 * without a copy would be lost either way, so it stays, and saving says how to go on. */
export function reauthenticate() {
  // An editor in a pause between two keys first puts its text in the tab: if there is no room, the page stays.
  window.dispatchEvent(new Event('varde:keep'));
  if (signingOut || hasNoCopy()) return;
  if (document.hidden || away()) {
    window.dispatchEvent(new Event('varde:ended'));
    return;
  }
  if (performance.now() - left < ON_THE_WAY) return;
  left = performance.now();
  comingBack();
  window.location.assign(loginUrl());
}

/** A request that never reached Varde: the browser's own words are English («Failed to fetch»). */
export const OFFLINE = 'Fekk ikkje kontakt med Varde. Prøv igjen når nettet er tilbake.';
const ended = () =>
  hasNoCopy()
    ? 'Økta er avslutta. Logg inn i ei ny fane, så kan du lagre her etterpå.'
    : 'Du må logge inn på nytt.';

async function reach(path: string, init: RequestInit) {
  try {
    return await fetch(path, init);
  } catch (e) {
    throw e instanceof TypeError ? new ApiError(0, OFFLINE) : e;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const session = sessionSignal();
  const response = await reach(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      // Who is signed in is asked for nobody in particular.
      ...(path === '/auth/me' ? attended() : requestHeaders()),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 401 && !session.aborted) reauthenticate();
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: unknown;
      reason?: unknown;
    } | null;
    if (response.status === 403 && !session.aborted)
      window.dispatchEvent(new CustomEvent('varde:forbidden', { detail: body?.reason }));
    // What the server says when it does not know what went wrong, is not for people.
    const unknown = body?.message === 'Internal server error';
    const said = response.status === 401 ? ended() : unknown ? null : body?.message;
    throw new ApiError(
      response.status,
      typeof said === 'string' ? said : 'Noko gjekk gale. Prøv igjen.',
      body,
    );
  }
  return (await response.json()) as T;
}

export const mutate = <T>(path: string, method = 'POST', body?: object) =>
  api<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
