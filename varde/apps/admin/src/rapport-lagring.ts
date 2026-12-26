import { reauthenticate, requestHeaders } from './api.js';
import { drafts, onSessionChange, sessionSignal } from './draft-session.js';
import { askBeforeClosing } from './nav.js';
// Saving the report (2.24) as conversations are saved (samtale-lagring.ts): every field goes to the server
// on its own — texts a short pause after the last key, choices at once — one request at a time, naming
// the value it replaces (409 with the current value when another screen changed it). A change the server
// does not have yet is kept in this tab with the value it was made on, so a lost connection, a reload or a
// new sign-in never loses it; closing the tab asks first. What the server changes itself (a draft,
// another admin) comes in through `sync` for every field that has nothing waiting.
import { useMemo, useSyncExternalStore } from 'react';
import { clean } from './samtale-lagring.js';
import type { Report } from './rapport-models.js';

/** `r:<field>` of the report, `i:<item>:<field>` of an item. */
export type Key = string;
export type Value = string | boolean | null;

const DELAY = 700;
const RETRY = 4000;
const TEXT = new Set(['title', 'action', 'comment', 'note', 'intro']);
const backupKey = (client: string) => `varde:rapport:${client}`;
const isText = (key: Key) => TEXT.has(key.slice(key.lastIndexOf(':') + 1));
/** One change kept in the tab; `sent`: what went out without an answer (see `maybe`). */
interface Kept {
  value: Value;
  expect: Value;
  sent?: Value[];
}
/** How many unanswered values of one field are remembered. */
const MAYBE = 10;

export interface Conflict {
  theirs: Value;
  by: string | null;
  /** A validation error leaves the draft in place until corrected or explicitly discarded. */
  rejected?: string;
}
export type SaveState =
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'offline' } | { kind: 'error'; message: string };

/** Every field of the report as the server has it. */
export function serverValues(r: Report): Record<Key, Value> {
  const out: Record<Key, Value> = { 'r:tone': r.report.tone, 'r:intro': r.report.intro };
  for (const [s, on] of Object.entries(r.report.sections)) out[`r:${s}`] = on;
  for (const i of r.items) {
    const k = (f: string) => `i:${i.id}:${f}`;
    out[k('included')] = i.included;
    out[k('area')] = i.area;
    out[k('due')] = i.due;
    out[k('level')] = i.level;
    out[k('title')] = i.title;
    out[k('action')] = i.action;
    out[k('comment')] = i.comment;
    out[k('note')] = i.note;
  }
  return out;
}

type Sent =
  | { ok: true; rev?: number }
  | { auth: true }
  | { conflict: true; current: Value; by: string | null }
  /** Another screen has ended the report this was written in (2.41). */
  | { ended: true }
  | { offline: true }
  | { error: string; invalid: boolean };

export class RapportLagring {
  private readonly session = sessionSignal();
  private reportId: string | null = null;
  private revision = -1;
  /** Which report of the client the fields are of. */
  private number: number | null = null;
  /** Texts written here for a report that was ended meanwhile: saved nowhere, so they are shown until read. */
  lost: string[] = [];
  private server = new Map<Key, Value>();
  private local = new Map<Key, Value>();
  private timers = new Map<Key, number>();
  private queue: Key[] = [];
  private running: Promise<void> | null = null;
  private inflight: { key: Key; value: Value } | null = null;
  /** Values sent without an answer since the last confirmed one. The server may have any of them, so
   * finding one there is no change by somebody else. */
  private maybe = new Map<Key, Value[]>();
  private retry = 0;
  private listeners = new Set<() => void>();
  rejected = new Map<Key, string>();
  conflicts = new Map<Key, Conflict>();
  state: SaveState = { kind: 'saved' };
  version = 0;
  loaded = false;
  /** Told after every save the server took, so the sheet is composed again. */
  onSaved: () => void = () => undefined;

  constructor(readonly client: string) {}

  dispose() {
    window.clearTimeout(this.retry);
    for (const timer of this.timers.values()) window.clearTimeout(timer);
    this.queue.length = 0;
    this.local.clear();
    this.server.clear();
    this.conflicts.clear();
    this.rejected.clear();
    this.maybe.clear();
    this.listeners.clear();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private bump() {
    this.version += 1;
    for (const fn of this.listeners) fn();
  }

  /** Waiting to be sent or on its way: such a field keeps what is on this screen. */
  private busy(key: Key) {
    return (
      this.timers.has(key) ||
      this.queue.includes(key) ||
      this.inflight?.key === key ||
      this.conflicts.has(key) ||
      this.rejected.has(key)
    );
  }

  /** The server's values: taken for every field with nothing waiting; the first time, what this
   * browser kept from an earlier visit goes out again (or waits for a choice when it changed since). */
  sync(values: Record<Key, Value>, snapshot?: Pick<Report['report'], 'id' | 'rev' | 'number'>) {
    if (this.session.aborted) return;
    // The GET triggered by an earlier field can arrive after a later PUT has
    // left the queue. Never let it change either the screen or the next PUT's
    // expected value. A recreated report starts a new sequence.
    if (snapshot) {
      if (this.reportId === snapshot.id && snapshot.rev < this.revision) return;
      this.reportId = snapshot.id;
      this.revision = snapshot.rev;
      if (this.number !== null && this.number !== snapshot.number) this.end();
      this.number = snapshot.number;
    }
    // A removed source also removes its pending edits. A late reply cannot restore them.
    for (const key of this.server.keys()) {
      if (Object.hasOwn(values, key)) continue;
      window.clearTimeout(this.timers.get(key));
      this.timers.delete(key);
      this.local.delete(key);
      this.rejected.delete(key);
      this.server.delete(key);
      this.conflicts.delete(key);
      this.maybe.delete(key);
      this.queue = this.queue.filter((waiting) => waiting !== key);
      this.writeBackup();
    }
    for (const [k, v] of Object.entries(values)) {
      if (this.busy(k) && this.loaded) continue;
      this.server.set(k, v);
      this.local.set(k, v);
    }
    if (!this.loaded) {
      this.loaded = true;
      const backup = readBackup(this.client);
      const other = snapshot && backup.number !== undefined && backup.number !== snapshot.number;
      for (const [key, kept] of Object.entries(backup.kept)) {
        if (other) {
          if (isText(key) && typeof kept.value === 'string' && kept.value.trim())
            this.lost.push(kept.value);
          continue;
        }
        if (!this.server.has(key)) continue;
        const now = this.server.get(key) ?? null;
        if (kept.value === now) continue;
        const sent = Array.isArray(kept.sent) ? kept.sent : [];
        const known = kept.expect === now || sent.includes(now);
        // A choice another screen has made since: theirs stands, nothing typed is lost.
        if (!known && !isText(key)) continue;
        this.local.set(key, kept.value);
        if (known) {
          if (sent.length) this.maybe.set(key, [...sent]);
          this.queue.push(key);
        } else this.conflicts.set(key, { theirs: now, by: null });
      }
      this.writeBackup();
      if (this.queue.length) void this.run();
    }
    // Read while rendering: the new snapshot is seen by this render, no listener is told mid-render.
    this.version += 1;
  }

  /** The report was ended and another is there: nothing waiting for the first may land in the second. */
  private end() {
    for (const [key, value] of this.local)
      if (
        isText(key) &&
        typeof value === 'string' &&
        value.trim() &&
        value !== (this.server.get(key) ?? '')
      )
        this.lost.push(value);
    for (const timer of this.timers.values()) window.clearTimeout(timer);
    this.timers.clear();
    this.queue.length = 0;
    this.local.clear();
    this.server.clear();
    this.conflicts.clear();
    this.rejected.clear();
    this.maybe.clear();
    this.state = { kind: 'saved' };
    this.writeBackup();
  }
  /** The lost texts have been read. */
  seen() {
    this.lost = [];
    this.bump();
  }

  value(key: Key): Value {
    return this.local.has(key) ? this.local.get(key)! : null;
  }
  text = (key: Key) => {
    const v = this.value(key);
    return typeof v === 'string' ? v : '';
  };
  /** The value the server has (what was last saved or read). */
  saved = (key: Key) => this.server.get(key) ?? null;

  set(key: Key, raw: Value) {
    if (this.session.aborted || !this.server.has(key)) return;
    const value = typeof raw === 'string' ? clean(raw) : raw;
    if (this.value(key) === value) return;
    if (this.conflicts.get(key)?.rejected) this.conflicts.delete(key);
    this.local.set(key, value);
    this.rejected.delete(key);
    window.clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      window.setTimeout(() => this.enqueue(key), isText(key) ? DELAY : 0),
    );
    this.state = { kind: 'saving' };
    this.writeBackup();
    this.bump();
  }

  /** Sends what waits now and waits for it (before «Godkjenn», «Skriv forslag», «Lagre som PDF»): true
   * when the server has every change and nothing waits for a choice. */
  async flush() {
    for (const [key, t] of this.timers) {
      window.clearTimeout(t);
      this.enqueue(key, false);
    }
    // Join the active save. A second empty drain would mask a refusal, or
    // navigate away while a newer edit is still waiting for its debounce.
    await this.run();
    return (
      this.state.kind === 'saved' &&
      !this.blocked &&
      !this.queue.length &&
      !this.timers.size &&
      !this.running
    );
  }

  /** Is there a change the server does not have, or one that waits for a choice? */
  get unsent() {
    if (this.timers.size || this.queue.length || this.inflight || this.conflicts.size) return true;
    return [...this.local].some(([k, v]) => v !== (this.server.get(k) ?? null));
  }

  get blocked() {
    return !!(
      this.rejected.size ||
      this.conflicts.size ||
      this.state.kind === 'offline' ||
      this.state.kind === 'error'
    );
  }

  retryRejected() {
    for (const key of this.rejected.keys()) this.enqueue(key, false);
    this.rejected.clear();
    void this.run();
  }

  resolve(key: Key, keep: 'mine' | 'theirs') {
    const c = this.conflicts.get(key);
    if (!c) return;
    this.conflicts.delete(key);
    this.server.set(key, c.theirs);
    if (keep === 'theirs') this.local.set(key, c.theirs);
    this.writeBackup();
    this.bump();
    if (keep === 'mine') this.enqueue(key);
  }

  private enqueue(key: Key, start = true) {
    this.timers.delete(key);
    if (!this.queue.includes(key)) this.queue.push(key);
    if (start) void this.run();
  }

  private run(): Promise<void> {
    this.running ??= this.drain().finally(() => {
      this.running = null;
      this.bump();
    });
    return this.running;
  }

  private async drain() {
    window.clearTimeout(this.retry);
    let failed: string | null = null;
    let saved = false;
    while (this.queue.length && !this.session.aborted) {
      const key = this.queue[0]!;
      const value = this.local.get(key) ?? null;
      const expect = this.server.get(key) ?? null;
      // A value that may have reached the server is sent again even when it looks saved: the answer says.
      const settled = value === expect && !this.maybe.has(key);
      if (settled || this.conflicts.has(key)) {
        this.queue.shift();
        continue;
      }
      this.inflight = { key, value };
      this.state = { kind: 'saving' };
      this.writeBackup();
      this.bump();
      const limit = key.endsWith(':title') || key.endsWith(':action') ? 300 : 4000;
      const sent: Sent =
        isText(key) && typeof value === 'string' && value.length > limit
          ? { error: `Kort ned teksten til ${limit} teikn.`, invalid: true }
          : await this.send(key, value, expect);
      this.inflight = null;
      if (this.session.aborted) return;
      if (!this.server.has(key)) continue;
      if ('ok' in sent) {
        if (sent.rev !== undefined) this.revision = Math.max(this.revision, sent.rev);
        this.maybe.delete(key);
        this.server.set(key, value);
        saved = true;
        if (this.local.get(key) === value) this.queue.shift();
      } else if ('conflict' in sent) {
        const ours = sent.current === value || (this.maybe.get(key) ?? []).includes(sent.current);
        const mine = this.local.get(key) ?? null;
        this.maybe.delete(key);
        if (ours || sent.current === mine) {
          // The server has what this screen sent (its answer was lost on the way): that is the new
          // base, and what was typed since goes on top of it.
          this.server.set(key, sent.current);
          saved = true;
          if (mine === sent.current) this.queue.shift();
        } else if (!isText(key)) {
          // A choice another screen made: take it (the screen says so), nothing typed is lost.
          this.queue.shift();
          this.server.set(key, sent.current);
          this.local.set(key, sent.current);
          failed = 'Ein annan skjerm endra dette samtidig. Det som står no, er lagra.';
        } else {
          this.queue.shift();
          this.conflicts.set(key, { theirs: sent.current, by: sent.by });
        }
      } else if ('ended' in sent) {
        // What was written stays here until the new report is read; then it is shown (`lost`).
        this.queue.length = 0;
        this.state = { kind: 'error', message: 'Nokon har starta ein ny rapport.' };
        this.writeBackup();
        this.onSaved();
        return;
      } else if ('auth' in sent) {
        this.remember(key, value);
        this.state = {
          kind: 'error',
          message: 'Logg inn igjen med same konto for å lagre teksten.',
        };
        this.writeBackup();
        reauthenticate();
        return;
      } else if ('offline' in sent) {
        this.remember(key, value);
        this.state = { kind: 'offline' };
        this.retry = window.setTimeout(() => void this.run(), RETRY);
        this.writeBackup();
        return;
      } else if (sent.invalid && isText(key)) {
        // Never replace what the user typed with an older server value.
        // A later edit queued during this request still gets its own attempt.
        if (this.local.get(key) === value) {
          this.queue.shift();
          this.conflicts.set(key, { theirs: expect, by: null, rejected: sent.error });
        }
      } else {
        // A newer edit may have arrived while this request was in flight.
        if (this.local.get(key) !== value) continue;
        this.queue.shift();
        this.rejected.set(key, sent.error);
        failed = sent.error;
      }
      this.writeBackup();
    }
    failed ??= this.rejected.values().next().value ?? null;
    this.state = this.timers.size
      ? { kind: 'saving' }
      : failed
        ? { kind: 'error', message: failed }
        : { kind: 'saved' };
    if (saved) this.onSaved();
  }

  private remember(key: Key, value: Value) {
    const sent = (this.maybe.get(key) ?? []).filter((v) => v !== value);
    this.maybe.set(key, [...sent, value].slice(-MAYBE));
  }

  private async send(key: Key, value: Value, expect: Value): Promise<Sent> {
    const parts = key.split(':');
    const url =
      parts[0] === 'r'
        ? `/api/admin/clients/${this.client}/report${this.number === null ? '' : `?report=${this.number}`}`
        : `/api/admin/clients/${this.client}/report/items/${parts[1]}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'PUT',
        signal: this.session,
        credentials: 'same-origin',
        // The last words go through also when the tab is closed or put away.
        keepalive: document.hidden,
        headers: { 'Content-Type': 'application/json', ...requestHeaders() },
        body: JSON.stringify({ field: parts.at(-1), value, expect }),
      });
    } catch {
      return { offline: true };
    }
    if (response.ok) {
      const saved = (await response.json().catch(() => null)) as { rev?: unknown } | null;
      return typeof saved?.rev === 'number' ? { ok: true, rev: saved.rev } : { ok: true };
    }
    if (response.status === 401) return { auth: true };
    const body = (await response.json().catch(() => null)) as {
      message?: unknown;
      current?: Value;
      updated_by?: string | null;
      ended?: boolean;
    } | null;
    if (response.status === 409 && body?.ended) return { ended: true };
    if (response.status === 409 && body && 'current' in body)
      return { conflict: true, current: body.current ?? null, by: body.updated_by ?? null };
    if (response.status >= 500 || response.status === 0) return { offline: true };
    return {
      invalid: response.status === 400,
      error: typeof body?.message === 'string' ? body.message : 'Noko gjekk gale. Prøv igjen.',
    };
  }

  private writeBackup() {
    if (this.session.aborted) return;
    try {
      const kept: Record<Key, Kept> = {};
      for (const [k, value] of this.local) {
        const expect = this.server.get(k) ?? null;
        const sent = [...(this.maybe.get(k) ?? [])];
        if (this.inflight?.key === k && !sent.includes(this.inflight.value))
          sent.push(this.inflight.value);
        if (value !== expect || sent.length)
          kept[k] = { value, expect, ...(sent.length ? { sent } : {}) };
      }
      if (Object.keys(kept).length)
        drafts.setItem(
          backupKey(this.client),
          JSON.stringify({ kept, number: this.number ?? undefined }),
        );
      else drafts.removeItem(backupKey(this.client));
    } catch {
      /* Storage may be full or off; the text is still on screen and the queue keeps trying. */
    }
  }
}

function readBackup(client: string): { kept: Record<Key, Kept>; number?: number } {
  try {
    const raw = drafts.getItem(backupKey(client));
    const read = raw ? (JSON.parse(raw) as { kept?: Record<Key, Kept>; number?: number }) : {};
    return { kept: read.kept ?? {}, ...(read.number ? { number: read.number } : {}) };
  } catch {
    return { kept: {} };
  }
}

// One store per client's report for the whole visit, so a save on its way is not lost on a tab change.
const stores = new Map<string, RapportLagring>();
onSessionChange(() => {
  for (const store of stores.values()) store.dispose();
  stores.clear();
});
export const rapportStore = (client: string) => {
  let s = stores.get(client);
  if (!s) stores.set(client, (s = new RapportLagring(client)));
  return s;
};

/** Sends everything that waits now; true when something did, or waits for a choice. */
const sendAll = () => {
  const unsent = [...stores.values()].filter((s) => s.unsent);
  for (const s of unsent) void s.flush();
  return unsent.length > 0;
};
if (typeof window !== 'undefined') {
  // At once when the network is back, not when the next attempt is due.
  window.addEventListener('online', sendAll);
  document.addEventListener('visibilitychange', () => document.hidden && sendAll());
  askBeforeClosing(sendAll);
}

/** The store of a loaded report, synced with every read and re-rendering the caller on every change. */
export function useRapportLagring(report: Report | undefined): RapportLagring {
  const store = rapportStore(report?.client.id ?? '');
  useMemo(() => {
    if (report) store.sync(serverValues(report), report.report);
  }, [report, store]);
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}
