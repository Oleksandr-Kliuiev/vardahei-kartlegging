// Drafts live in one tab, for one authenticated session. The scope is a server-derived
// opaque label, never a cookie. A stale tab cannot submit work under a different login.
const prefix = 'varde:edit:1:';
const life = 8 * 60 * 60 * 1000;
const legacy = /^varde:(?:(?:rapport|samtale|verkstad|merke):|hald-fram$)/;
let scope = '';
let lifetime = new AbortController();
const cleanups = new Set<() => void>();

export const onSessionChange = (dispose: () => void) => {
  cleanups.add(dispose);
};
export const sessionSignal = () => lifetime.signal;
export const sessionHeader = (): Record<string, string> =>
  scope ? { 'X-Varde-Scope': scope } : {};

function key(name: string) {
  return prefix + scope + ':' + name;
}

export const drafts = {
  setItem(name: string, value: string) {
    if (scope)
      sessionStorage.setItem(key(name), JSON.stringify({ value, until: Date.now() + life }));
  },
  removeItem(name: string) {
    if (scope) sessionStorage.removeItem(key(name));
  },
  getItem(name: string): string | null {
    if (!scope) return null;
    const raw = sessionStorage.getItem(key(name));
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as { until: number; value: string };
      if (typeof data.value === 'string' && Number.isFinite(data.until) && data.until > Date.now())
        return data.value;
    } catch {
      /* Drop damaged entries. */
    }
    sessionStorage.removeItem(key(name));
    return null;
  },
};

export function activateSession(next: string) {
  if (scope !== next) {
    lifetime.abort();
    for (const dispose of cleanups) dispose();
    lifetime = new AbortController();
    scope = next;
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const name = sessionStorage.key(i);
      if (!name?.startsWith(prefix)) continue;
      if (!scope || !name.startsWith(key(''))) sessionStorage.removeItem(name);
      else drafts.getItem(name.slice(key('').length));
    }
  } catch {
    /* Recovery is optional. */
  }
  // Never import unsigned copies from earlier releases. Remove them on explicit sign-out.
}

export function hasUnsavedDrafts() {
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const name = sessionStorage.key(i);
      if (!name?.startsWith(key(''))) continue;
      const slot = name.slice(key('').length);
      if (/^varde:(rapport|samtale|verkstad):/.test(slot) && drafts.getItem(slot)) return true;
    }
    for (let i = 0; i < localStorage.length; i++)
      if (/^varde:(rapport|samtale|verkstad):/.test(localStorage.key(i) ?? '')) return true;
  } catch {
    /* Private windows can have no storage. */
  }
  return false;
}

export function clearSession() {
  activateSession('');
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const name = localStorage.key(i);
      if (name && legacy.test(name)) localStorage.removeItem(name);
    }
  } catch {
    /* No persistent storage. */
  }
}
