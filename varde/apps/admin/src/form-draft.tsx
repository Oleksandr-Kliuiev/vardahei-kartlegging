import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useDraftGuard } from './nav.js';

// No names, input or credentials in keys. The scope changes on every login,
// including a new login by the same person in the same browser tab.
export const DraftScope = createContext('');
const prefix = 'varde:form:1:';
const lifetime = 8 * 60 * 60 * 1000;

export function clearFormDrafts(keep?: string) {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix) && !(keep && key.startsWith(prefix + keep + ':')))
        sessionStorage.removeItem(key);
    }
  } catch {
    /* Storage can be disabled. The guard works without it. */
  }
}

function remove(key: string) {
  try {
    if (key) sessionStorage.removeItem(key);
  } catch {
    /* No storage. */
  }
}

function read(key: string): unknown {
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw) as { until: number; value: unknown };
    if (typeof data.until === 'number' && data.until > Date.now()) return data.value;
  } catch {
    /* Invalid, expired or unavailable. */
  }
  remove(key);
  return null;
}

export function useFormSlot(name: string | null) {
  const scope = useContext(DraftScope);
  const key = name && scope ? prefix + scope + ':' + name : '';
  return { key, has: () => !!read(key), discard: () => remove(key) };
}

// All form fields are primitives or lists of strings, except per-client dates.
function matches(example: unknown, value: unknown): boolean {
  if (example === null) return value === null || typeof value === 'string';
  if (Array.isArray(example))
    return Array.isArray(value) && value.every((s) => typeof s === 'string');
  if (typeof example !== 'object') return typeof example === typeof value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(example);
  if (!keys.length) return Object.values(value).every((v: unknown) => matches({ deadline: '' }, v));
  return (
    keys.length === Object.keys(value).length &&
    Object.entries(example).every(
      ([k, v]) => Object.hasOwn(value, k) && matches(v, (value as Record<string, unknown>)[k]),
    )
  );
}

/** Only new forms use a recovery slot. Edits of existing records still use
 * the normal guard, so a later server revision cannot be overwritten silently. */
export function useFormDraft<T extends object>(
  name: string | null,
  initial: T,
  busy: boolean,
  accept?: (v: T) => boolean,
) {
  const slot = useFormSlot(name);
  const [start] = useState(() => {
    const value = read(slot.key);
    if (value && matches(initial, value) && (!accept || accept(value as T))) {
      return { initial, value: value as T, restored: true };
    }
    return { initial, value: initial, restored: false };
  });
  const [value, setValue] = useState(start.value);
  const [failed, setFailed] = useState(false);
  const done = useRef(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(start.initial);
  const release = useDraftGuard(!done.current && (dirty || busy), !!slot.key && !failed && !busy);
  useLayoutEffect(() => {
    if (!slot.key || done.current) return;
    if (!dirty) {
      remove(slot.key);
      return;
    }
    try {
      sessionStorage.setItem(slot.key, JSON.stringify({ until: Date.now() + lifetime, value }));
      setFailed(false);
    } catch {
      remove(slot.key);
      setFailed(true);
    }
  }, [value, slot.key, dirty]);
  function field<K extends keyof T>(k: K) {
    return (v: T[K] | ((old: T[K]) => T[K])) => {
      done.current = false;
      setValue((old) => ({
        ...old,
        [k]: typeof v === 'function' ? (v as (arg: T[K]) => T[K])(old[k]) : v,
      }));
    };
  }
  function finish() {
    done.current = true;
    slot.discard();
    release();
  }
  const notice =
    !name || !dirty || done.current ? null : failed || !slot.key ? (
      <p className="under" role="alert">
        Utkastet kunne ikkje lagrast. Hald denne fana open.
      </p>
    ) : (
      <p className="under" role="status">
        {start.restored ? 'Henta utkastet frå denne fana.' : 'Utkast lagra i denne fana.'} Vel
        «Avbryt» for å slette det.
      </p>
    );
  return { value, field, finish, notice };
}
