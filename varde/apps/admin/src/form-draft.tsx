import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { drafts, formKey } from './draft-session.js';
import { useDraftGuard } from './nav.js';

// New forms are kept like the text of the editors (draft-session.ts): in this tab, for this person, also
// through a new sign-in. No names, input or credentials in keys.
function remove(key: string) {
  try {
    if (key) drafts.removeItem(key);
  } catch {
    /* No storage. */
  }
}

function read(key: string): unknown {
  try {
    const raw = key && drafts.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    /* Invalid or unavailable. */
    return null;
  }
}

export function useFormSlot(name: string | null) {
  const key = name ? formKey(name) : '';
  return { key, has: () => !!read(key), discard: () => remove(key) };
}

/** What is on its way to the server, by slot: the same form opened again must not send it a second time. */
const going = new Map<string, string>();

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

/** What this person has written stays; a field they have not touched says what the record says now. */
function follow<T extends object>(was: T, value: T, now: T): T {
  const same = (k: keyof T) => JSON.stringify(value[k]) === JSON.stringify(was[k]);
  const next = { ...value };
  for (const k of Object.keys(now) as (keyof T)[]) if (same(k)) next[k] = now[k];
  return next;
}

/** Only new forms use a recovery slot. Edits of existing records still use
 * the normal guard, so a later server revision cannot be overwritten silently. An open edit follows the
 * record: when somebody else saves it meanwhile, saving here does not put the old values back (14.12).
 * `fit` takes a kept draft as far as it still fits here; null starts the form anew. `part`: its name when
 * it is closed alone (`mayLeave`). */
export function useFormDraft<T extends object>(
  name: string | null,
  initial: T,
  busy: boolean,
  fit: (v: T) => T | null = (v) => v,
  part = name ?? '',
) {
  const slot = useFormSlot(name);
  const [start, setStart] = useState(() => {
    const kept = read(slot.key);
    const value = kept && matches(initial, kept) ? fit(kept as T) : null;
    return { initial, value: value ?? initial, restored: value !== null };
  });
  const [value, setValue] = useState(start.value);
  if (!name && JSON.stringify(initial) !== JSON.stringify(start.initial)) {
    setStart({ ...start, initial });
    setValue(follow(start.initial, value, initial));
  }
  const [failed, setFailed] = useState(false);
  const done = useRef(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(start.initial);
  const release = useDraftGuard(
    !done.current && (dirty || busy),
    !!slot.key && !failed && !busy,
    part,
  );
  useLayoutEffect(() => {
    if (!slot.key || done.current) return;
    if (!dirty) {
      remove(slot.key);
      return;
    }
    try {
      drafts.setItem(slot.key, JSON.stringify(value));
      setFailed(drafts.getItem(slot.key) === null);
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
  /** For a form that stays open after it is sent: what went is no draft any more, in the tab or on the
   * screen, also when the person has left this place meanwhile or come back to it. What has been written
   * since stays. */
  async function send(work: () => Promise<unknown>) {
    const text = JSON.stringify(value);
    going.set(slot.key, text);
    let arrived = false;
    try {
      await work();
      arrived = true;
      if (JSON.stringify(read(slot.key)) === text) slot.discard();
    } finally {
      if (going.get(slot.key) === text) going.delete(slot.key);
      const detail = { key: slot.key, text, arrived };
      window.dispatchEvent(new CustomEvent('varde:sendt', { detail }));
    }
  }
  const [, answered] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const hear = (e: Event) => {
      const went = (e as CustomEvent<{ key: string; text: string; arrived: boolean }>).detail;
      if (went.key !== slot.key) return;
      if (went.arrived)
        setValue((now) => (JSON.stringify(now) === went.text ? start.initial : now));
      answered();
    };
    window.addEventListener('varde:sendt', hear);
    return () => window.removeEventListener('varde:sendt', hear);
  }, [slot.key]);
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
  const sending = going.get(slot.key) === JSON.stringify(value);
  return { value, field, finish, send, sending, notice };
}
