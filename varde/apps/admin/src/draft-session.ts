// Drafts live in one tab, for one authenticated session. The scope is a server-derived
// opaque label, never a cookie. A stale tab cannot submit work under a different login.
const prefix = 'varde:edit:1:';
const resumeKey = 'varde:resume:1';
const editor = /^varde:(rapport|samtale|verkstad):/;
let proof = '';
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

// Only a 401 arms the next sign-in in this tab. The server verifies the proof
// against the new identity before a draft may move into its new session.
export function prepareRecovery() {
  try {
    if (scope && proof) sessionStorage.setItem(resumeKey, scope + '.' + proof);
  } catch {
    /* Storage is optional. */
  }
}

export function recoveryHeader(): Record<string, string> {
  try {
    const claim = sessionStorage.getItem(resumeKey);
    if (claim && /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(claim)) return { 'X-Varde-Resume': claim };
  } catch {
    /* Storage is optional. */
  }
  return {};
}

export function activateSession(next: string, nextProof?: string | null, resume?: string | null) {
  proof = nextProof ?? '';
  if (scope !== next) {
    lifetime.abort();
    for (const dispose of cleanups) dispose();
    lifetime = new AbortController();
    scope = next;
  }
  try {
    const claim = sessionStorage.getItem(resumeKey);
    sessionStorage.removeItem(resumeKey);
    const prior = scope && resume && claim?.startsWith(resume + '.') ? prefix + resume + ':' : null;
    for (const name of Object.keys(sessionStorage)) {
      if (!name.startsWith(prefix)) continue;
      if (scope && name.startsWith(key(''))) {
        drafts.getItem(name.slice(key('').length));
        continue;
      }
      const slot = prior && name.startsWith(prior) ? name.slice(prior.length) : '';
      const raw = editor.test(slot) ? sessionStorage.getItem(name) : null;
      sessionStorage.removeItem(name);
      if (raw && !sessionStorage.getItem(key(slot))) {
        sessionStorage.setItem(key(slot), raw);
        drafts.getItem(slot); // Preserve the original expiry and check for damage.
      }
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
      if (editor.test(slot) && drafts.getItem(slot)) return true;
    }
    for (let i = 0; i < localStorage.length; i++)
      if (editor.test(localStorage.key(i) ?? '')) return true;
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
