// Saving the report (2.24) as conversations are saved (samtale-lagring.ts): every field goes to the server
// on its own — texts a short pause after the last key, choices at once — one request at a time, naming
// the value it replaces (409 with the current value when another screen changed it). A text the server
// does not have yet is kept in this browser with the value it was written on, so a lost connection or a
// reload never loses it. What the server changes itself (a draft, another admin) comes in through `sync`
// for every field that has nothing waiting.
import { useMemo, useSyncExternalStore } from 'react';
import { clean } from './samtale-lagring.js';
import type { Report } from './rapport-models.js';

/** `r:<field>` of the report, `i:<item>:<field>` of an item. */
export type Key = string;
export type Value = string | boolean | null;

const DELAY = 700;
const RETRY = 4000;
const TEXT = new Set(['title', 'action', 'comment', 'note']);
const backupKey = (client: string) => `varde:rapport:${client}`;
const isText = (key: Key) => TEXT.has(key.slice(key.lastIndexOf(':') + 1));

export interface Conflict {
  theirs: Value;
  by: string | null;
}
export type SaveState =
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'offline' } | { kind: 'error'; message: string };

/** Every field of the report as the server has it. */
export function serverValues(r: Report): Record<Key, Value> {
  const out: Record<Key, Value> = { 'r:tone': r.report.tone };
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
  | { ok: true }
  | { conflict: true; current: Value; by: string | null }
  | { offline: true }
  | { error: string };

export class RapportLagring {
  private server = new Map<Key, Value>();
  private local = new Map<Key, Value>();
  private timers = new Map<Key, number>();
  private queue: Key[] = [];
  private running: Promise<void> | null = null;
  private inflight: Key | null = null;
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
      this.inflight === key ||
      this.conflicts.has(key) ||
      this.rejected.has(key)
    );
  }

  /** The server's values: taken for every field with nothing waiting; the first time, what this
   * browser kept from an earlier visit goes out again (or waits for a choice when it changed since). */
  sync(values: Record<Key, Value>) {
    for (const [k, v] of Object.entries(values)) {
      if (this.busy(k) && this.loaded) continue;
      this.server.set(k, v);
      this.local.set(k, v);
    }
    if (!this.loaded) {
      this.loaded = true;
      for (const [key, kept] of Object.entries(readBackup(this.client))) {
        if (!this.server.has(key)) continue;
        const now = this.server.get(key) ?? null;
        if (kept.value === now) continue;
        this.local.set(key, kept.value);
        if (kept.expect === now) this.queue.push(key);
        else this.conflicts.set(key, { theirs: now, by: null });
      }
      this.writeBackup();
      void this.run();
    }
    // Read while rendering: the new snapshot is seen by this render, no listener is told mid-render.
    this.version += 1;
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
    const value = typeof raw === 'string' ? clean(raw) : raw;
    if (this.value(key) === value) return;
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
    while (this.running) await this.running;
    await this.run();
    return !this.blocked && !this.queue.length && !this.timers.size && !this.running;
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
    while (this.queue.length) {
      const key = this.queue[0]!;
      const value = this.local.get(key) ?? null;
      const expect = this.server.get(key) ?? null;
      if (value === expect || this.conflicts.has(key)) {
        this.queue.shift();
        continue;
      }
      this.inflight = key;
      this.state = { kind: 'saving' };
      this.bump();
      const limit = key.endsWith(':title') || key.endsWith(':action') ? 300 : 4000;
      const sent: Sent =
        isText(key) && typeof value === 'string' && value.length > limit
          ? { error: `Kort ned teksten til ${limit} teikn.` }
          : await this.send(key, value, expect);
      this.inflight = null;
      if ('ok' in sent) {
        this.server.set(key, value);
        saved = true;
        if (this.local.get(key) === value) this.queue.shift();
      } else if ('conflict' in sent) {
        this.queue.shift();
        if (sent.current === value) this.server.set(key, value);
        else if (!isText(key)) {
          // A choice another screen made: take it (the screen says so), nothing typed is lost.
          this.server.set(key, sent.current);
          this.local.set(key, sent.current);
          failed = 'Ein annan skjerm endra dette samtidig. Det som står no, er lagra.';
        } else this.conflicts.set(key, { theirs: sent.current, by: sent.by });
      } else if ('offline' in sent) {
        this.state = { kind: 'offline' };
        this.retry = window.setTimeout(() => void this.run(), RETRY);
        this.writeBackup();
        return;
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

  private async send(key: Key, value: Value, expect: Value): Promise<Sent> {
    const parts = key.split(':');
    const url =
      parts[0] === 'r'
        ? `/api/admin/clients/${this.client}/report`
        : `/api/admin/clients/${this.client}/report/items/${parts[1]}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: parts.at(-1), value, expect }),
      });
    } catch {
      return { offline: true };
    }
    if (response.ok) return { ok: true };
    if (response.status === 401) return { error: 'Logg inn att for å lagre endringane.' };
    const body = (await response.json().catch(() => null)) as {
      message?: unknown;
      current?: Value;
      updated_by?: string | null;
    } | null;
    if (response.status === 409 && body && 'current' in body)
      return { conflict: true, current: body.current ?? null, by: body.updated_by ?? null };
    if (response.status >= 500 || response.status === 0) return { offline: true };
    return {
      error: typeof body?.message === 'string' ? body.message : 'Noko gjekk gale. Prøv igjen.',
    };
  }

  private writeBackup() {
    try {
      const kept: Record<Key, { value: Value; expect: Value }> = {};
      for (const [k, v] of this.local)
        if (isText(k) && v !== (this.server.get(k) ?? null))
          kept[k] = { value: v, expect: this.server.get(k) ?? null };
      if (Object.keys(kept).length)
        localStorage.setItem(backupKey(this.client), JSON.stringify({ kept }));
      else localStorage.removeItem(backupKey(this.client));
    } catch {
      /* Storage may be full or off; the text is still on screen and the queue keeps trying. */
    }
  }
}

function readBackup(client: string): Record<Key, { value: Value; expect: Value }> {
  try {
    const raw = localStorage.getItem(backupKey(client));
    if (!raw) return {};
    return (JSON.parse(raw) as { kept?: Record<Key, { value: Value; expect: Value }> }).kept ?? {};
  } catch {
    return {};
  }
}

// One store per client's report for the whole visit, so a save on its way is not lost on a tab change.
const stores = new Map<string, RapportLagring>();
export const rapportStore = (client: string) => {
  let s = stores.get(client);
  if (!s) stores.set(client, (s = new RapportLagring(client)));
  return s;
};

/** The store of a loaded report, synced with every read and re-rendering the caller on every change. */
export function useRapportLagring(report: Report | undefined): RapportLagring {
  const store = rapportStore(report?.client.id ?? '');
  useMemo(() => {
    if (report) store.sync(serverValues(report));
  }, [report, store]);
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}
