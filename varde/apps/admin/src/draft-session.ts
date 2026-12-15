// Unsent text lives in one tab and belongs to one person. The scope is a label of the person from the
// server, the same in every session of theirs (14.12): after a new sign-in the tab finds the text again.
// Only the person's own sign-out, or eight hours, deletes it, and another person in the same tab is never
// shown it. The label is no cookie and gives no access; the server refuses what a tab sends for one
// person under the sign-in of another.
const prefix = 'varde:edit:2:';
const editor = /^varde:(rapport|samtale|verkstad):/;
const form = 'varde:skjema:';
/** Something a person wrote. «Hald fram» and the marks of the workshop are kept here too, and can be lost. */
const isText = (slot: string) => editor.test(slot) || slot.startsWith(form);
const life = 8 * 60 * 60 * 1000;
// Releases before 13.12 kept unsent text in localStorage, with no owner and no end date. Nobody can say
// whose it is, so it is never sent or shown: whoever signs in or out here next removes it.
const legacy = /^varde:(?:(?:rapport|samtale|verkstad|merke):|hald-fram$)/;
const dropLegacy = () => {
  for (const name of Object.keys(localStorage))
    if (legacy.test(name)) localStorage.removeItem(name);
};
let scope = '';
let lifetime = new AbortController();
const cleanups = new Set<() => void>();
/** What the tab had no room for (storage full or off): it is on this page only, and goes with it. */
const pageOnly = new Map<string, string>();

export const onSessionChange = (dispose: () => void) => {
  cleanups.add(dispose);
};
export const sessionSignal = () => lifetime.signal;
export const sessionHeader = (): Record<string, string> =>
  scope ? { 'X-Varde-Scope': scope } : {};
/** The label of the person this tab works for; empty when nobody is signed in here. */
export const person = () => scope;

const key = (name: string, who = scope) => prefix + who + ':' + name;
const namesOf = (who: string) =>
  who ? Object.keys(sessionStorage).filter((name) => name.startsWith(key('', who))) : [];

/** An entry by its full name; a damaged or too old one is removed. */
function read(name: string): string | null {
  const raw = sessionStorage.getItem(name);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { until: number; value: string };
    if (typeof data.value === 'string' && Number.isFinite(data.until) && data.until > Date.now())
      return data.value;
  } catch {
    /* Damaged. */
  }
  sessionStorage.removeItem(name);
  return null;
}

export const drafts = {
  /** Throws when the browser has no room; the text is then kept on the page, and counted (`hasPageOnly`). */
  setItem(name: string, value: string) {
    if (!scope) return;
    pageOnly.set(name, value);
    sessionStorage.setItem(key(name), JSON.stringify({ value, until: Date.now() + life }));
    pageOnly.delete(name);
  },
  removeItem(name: string) {
    if (!scope) return;
    pageOnly.delete(name);
    sessionStorage.removeItem(key(name));
  },
  getItem: (name: string): string | null =>
    scope ? (pageOnly.get(name) ?? read(key(name))) : null,
};
/** Text that a new sign-in in this tab would lose, for it is not in the tab's storage. */
export const hasPageOnly = () => [...pageOnly.keys()].some(isText);
/** The names of everything this person keeps in this tab that begin with `start`. */
export function keptNames(start: string): string[] {
  let stored: string[] = [];
  try {
    stored = namesOf(scope).map((name) => name.slice(key('').length));
  } catch {
    /* Private windows can have no storage. */
  }
  return [...new Set([...pageOnly.keys(), ...stored])].filter((name) => name.startsWith(start));
}
/** A half-written new form: the same place and rules as the text of the editors. */
export const formKey = (name: string) => form + name;

/** Nothing of the earlier work is sent or shown any more. */
function change(next: string) {
  lifetime.abort();
  for (const dispose of cleanups) dispose();
  lifetime = new AbortController();
  pageOnly.clear();
  scope = next;
}

// Pages from before 14.12 named what they kept after the session, and stay open over a release.
const former = /^varde:(edit|form):1:([^:]*):(.*)$/;
/** What such a page kept in this session goes to its person; of any other session nobody knows the person. */
function takeOver(session: string) {
  for (const name of Object.keys(sessionStorage)) {
    const [, place, label, slot = ''] = former.exec(name) ?? [];
    const raw = session && label === session ? sessionStorage.getItem(name) : null;
    if (place || name.startsWith('varde:resume:')) sessionStorage.removeItem(name);
    if (!raw) continue;
    if (place === 'edit' && editor.test(slot)) sessionStorage.setItem(key(slot), raw);
    if (place !== 'form') continue;
    try {
      // The fields stood there as they are; now they are text, like everything else.
      const { value, until } = JSON.parse(raw) as { value: unknown; until: number };
      const entry = JSON.stringify({ value: JSON.stringify(value), until });
      sessionStorage.setItem(key(form + slot), entry);
    } catch {
      /* Damaged. */
    }
  }
}

/** `session`: the label of the sign-in itself, which pages from before 14.12 used. */
export function activateSession(next: string, session = '') {
  if (scope !== next) change(next);
  try {
    if (scope) takeOver(session);
    for (const name of Object.keys(sessionStorage)) if (name.startsWith(prefix)) read(name);
    if (scope) dropLegacy();
  } catch {
    /* Recovery is optional. */
  }
}

/** The tab shows something else than the work (the session has ended, another person has signed in):
 * what is unsent waits for its person. */
export const pauseSession = () => change('');

/** Text of this person in this tab that the server does not have: in an editor or a half-written form. */
export const hasUnsavedDrafts = (who = scope) => hasKept(who, isText);
/** The same, in an editor only, also one that has been left. A form the person has left is no work any more. */
export const hasUnsentText = () => hasKept(scope, (slot) => editor.test(slot));
function hasKept(who: string, counts: (slot: string) => boolean) {
  if (who === scope && [...pageOnly.keys()].some(counts)) return true;
  try {
    return namesOf(who).some(
      (name) => counts(name.slice(key('', who).length)) && read(name) !== null,
    );
  } catch {
    /* Private windows can have no storage. */
    return false;
  }
}

/** The person has signed out: nothing readable of theirs stays behind in this tab. */
export function clearSession(who = scope) {
  if (who === scope) change('');
  try {
    for (const name of namesOf(who)) sessionStorage.removeItem(name);
    dropLegacy();
  } catch {
    /* No storage. */
  }
}
