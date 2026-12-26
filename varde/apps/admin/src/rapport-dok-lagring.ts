// Saving the report as a document (2.43): the whole of it, a short pause after the last key, naming the version it was
// made of. What the server changes meanwhile (another screen, a finding that is added in the panel, new numbers) is
// put in around what is being written; of a block both have changed, the one on this screen stands, and the person is
// told. What the server does not have yet is kept in this tab, so a lost connection, a reload or a new sign-in never
// loses it.
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { canonical, type DocNode, merge, plain, units, withKeys } from '@varde/schema/report-doc';
import { reauthenticate, requestHeaders } from './api.js';
import { drafts, onSessionChange, sessionSignal } from './draft-session.js';
import { askBeforeClosing } from './nav.js';
import type { SaveState } from './rapport-lagring.js';

/** The document as the server gives it. */
export interface Dokument {
  doc: DocNode;
  hash: string;
  /** Blocks that say something else than the server would write. */
  own: string[];
  /** Those of them whose numbers have changed since. */
  moved: string[];
  /** What the server writes and somebody has deleted. */
  gone: string[];
  /** The report is saved, and the sources say something else than it does. */
  news: boolean;
}
/** The editor, as far as the saving knows it. */
export interface Skjerm {
  read: () => DocNode;
  /** `step`: «Angre» goes back over it. */
  show: (doc: DocNode, step: boolean) => void;
}
interface Kept {
  from: DocNode;
  doc: DocNode;
  number: number;
}

const DELAY = 900;
const RETRY = 4000;
const slot = (client: string) => `varde:rapport:dok:${client}`;
const same = (a: DocNode, b: DocNode) => canonical(a) === canonical(b);
const own = () => `e/${crypto.randomUUID().slice(0, 13)}`;

export class DokLagring {
  private readonly session = sessionSignal();
  private screen: Skjerm | null = null;
  /** What the server has, as last heard; and the revision and the report it is of. */
  private server: Dokument | null = null;
  private rev = -1;
  private number = 0;
  /** What stands on the screen, also when the editor is away. */
  private local: DocNode | null = null;
  private timer = 0;
  private retry = 0;
  private running: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  state: SaveState = { kind: 'saved' };
  /** The text of blocks another screen changed while they were being written here: theirs, to compare. */
  conflicts: string[] = [];
  /** Written for a report that was ended meanwhile. */
  lost: string[] = [];
  version = 0;
  private step = false;
  onSaved: () => void = () => undefined;
  /** Findings that went out of the report with the text that was deleted. */
  onTaken: (items: string[]) => void = () => undefined;
  /** Parts of the report that are switched off, for all of them was deleted. */
  onParts: (parts: string[]) => void = () => undefined;

  constructor(readonly client: string) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private bump() {
    this.version += 1;
    for (const fn of this.listeners) fn();
  }
  dispose() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.retry);
    this.server = null;
    this.local = null;
    this.listeners.clear();
  }

  get facts() {
    return this.server;
  }
  get doc() {
    return this.local;
  }
  /** The editor takes the document over, and gives it back when it goes. */
  attach(screen: Skjerm) {
    this.screen = screen;
    return () => {
      if (this.screen === screen) this.screen = null;
    };
  }

  /** The next change that comes from the server is one the person has asked for here: «Angre» takes it back. */
  asked(on = true) {
    this.step = on;
  }

  /** What the page has read. An answer older than the last save is no news. */
  sync(d: Dokument, at: { rev: number; number: number }) {
    if (this.session.aborted) return;
    if (this.server && at.number !== this.number) this.end();
    if (this.server && at.rev < this.rev) return;
    const first = !this.server;
    const was = this.server;
    this.rev = at.rev;
    this.number = at.number;
    if (!first) {
      // On its way: the answer to that says what the server has.
      if (this.running && was!.hash !== d.hash) return;
      this.take(d);
      return;
    }
    this.server = d;
    this.local = d.doc;
    const kept = this.backup();
    // Another report than the one on the screen: nothing of that one goes on into this.
    this.screen?.show(d.doc, false);
    if (!kept) return this.bump();
    if (kept.number !== at.number) {
      this.lost = written(kept.from, kept.doc);
      this.keep();
      return this.bump();
    }
    this.local = this.join(kept.from, kept.doc, d.doc);
    this.screen?.show(this.local, false);
    this.keep();
    if (this.unsent) this.later(0);
    this.bump();
  }
  /** Puts what the server has now in around what stands here. */
  private take(d: Dokument, sent = this.server!.doc) {
    const here = this.local!;
    this.server = d;
    const next = this.join(sent, here, d.doc);
    if (!same(next, here)) {
      this.local = next;
      this.screen?.show(next, this.step);
      this.step = false;
    }
    this.keep();
    this.bump();
  }
  private join(from: DocNode, mine: DocNode, theirs: DocNode) {
    const r = merge(withKeys(from, own), withKeys(mine, own), withKeys(theirs, own));
    const there = units(theirs);
    // A text of Varde's own that has changed is told of in the panel: nobody else has written anything.
    const people = new Set(this.server?.own);
    const texts = r.conflicts.flatMap((k) => {
      const n = there.get(k);
      return n && (n.attrs?.['item'] || people.has(k)) ? [plain(n)] : [];
    });
    if (texts.length) this.conflicts = [...new Set([...this.conflicts, ...texts])];
    return r.doc;
  }
  /** The text of the other screen has been read. */
  seen = () => {
    this.conflicts = [];
    this.lost = [];
    this.bump();
  };

  /** Somebody has changed the document in the editor. */
  edit(doc: DocNode) {
    if (this.session.aborted || !this.server) return;
    this.local = doc;
    if (!this.unsent && !this.running) {
      window.clearTimeout(this.timer);
      this.timer = 0;
      this.state = { kind: 'saved' };
    } else {
      this.state = { kind: 'saving' };
      this.later(DELAY);
    }
    this.keep();
    this.bump();
  }
  private later(ms: number) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      void this.run();
    }, ms);
  }
  get unsent() {
    return !!this.local && !!this.server && !same(this.local, this.server.doc);
  }
  get blocked() {
    return this.state.kind === 'offline' || this.state.kind === 'error';
  }

  /** Sends what waits now; true when the server has all of it. */
  async flush() {
    window.clearTimeout(this.timer);
    this.timer = 0;
    await this.run();
    return !this.unsent && !this.blocked;
  }
  private run(): Promise<void> {
    this.running ??= this.send().finally(() => {
      this.running = null;
      this.bump();
      // Written while it was on its way.
      if (this.unsent && !this.blocked && !this.timer) this.later(DELAY);
    });
    return this.running;
  }
  private fail(state: SaveState) {
    this.state = state;
    this.keep();
  }

  private async send() {
    window.clearTimeout(this.retry);
    // A few times at most: each round is what another screen saved while this one was on its way.
    for (let round = 0; round < 5 && this.unsent && !this.session.aborted; round++) {
      const sent = this.local!;
      this.state = { kind: 'saving' };
      this.bump();
      let r: Response;
      try {
        r = await fetch(`/api/admin/clients/${this.client}/report/document`, {
          method: 'PUT',
          signal: this.session,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...requestHeaders() },
          body: JSON.stringify({ from: this.server!.hash, doc: sent, report: this.number }),
        });
      } catch {
        r = new Response(null, { status: 503 });
      }
      if (this.session.aborted || !this.server) return;
      const body = (await r.json().catch(() => null)) as
        | (Dokument & {
            rev: number;
            taken?: string[];
            parts?: string[];
            message?: string;
            ended?: boolean;
          } & {
            document?: Dokument & { rev: number };
          })
        | null;
      if (r.ok && body) {
        this.rev = Math.max(this.rev, body.rev);
        this.take(body, sent);
        this.state = { kind: 'saved' };
        if (body.taken?.length) this.onTaken(body.taken);
        if (body.parts?.length) this.onParts(body.parts);
        this.onSaved();
        continue;
      }
      if (r.status === 409 && body?.document) {
        this.rev = Math.max(this.rev, body.document.rev);
        this.take(body.document);
        continue;
      }
      if (r.status === 409 && body?.ended) {
        this.fail({ kind: 'error', message: 'Nokon har starta ein ny rapport.' });
        return this.onSaved();
      }
      if (r.status === 401) {
        this.fail({ kind: 'error', message: 'Logg inn igjen med same konto for å lagre.' });
        return reauthenticate();
      }
      if (r.status >= 500 || !r.status) {
        this.fail({ kind: 'offline' });
        this.retry = window.setTimeout(() => void this.run(), RETRY);
        return;
      }
      return this.fail({
        kind: 'error',
        message: body?.message ?? 'Noko gjekk gale. Prøv igjen.',
      });
    }
    if (!this.unsent) this.state = { kind: 'saved' };
  }

  /** The report was ended, and another is there: what was written for the first goes in no other. */
  private end() {
    if (this.unsent) this.lost = written(this.server!.doc, this.local!);
    window.clearTimeout(this.timer);
    window.clearTimeout(this.retry);
    this.timer = 0;
    this.server = null;
    this.local = null;
    this.rev = -1;
    this.state = { kind: 'saved' };
    drafts.removeItem(slot(this.client));
  }

  private keep() {
    if (this.session.aborted) return;
    try {
      if (!this.unsent) return drafts.removeItem(slot(this.client));
      const kept: Kept = { from: this.server!.doc, doc: this.local!, number: this.number };
      drafts.setItem(slot(this.client), JSON.stringify(kept));
    } catch {
      /* The tab's storage may be full: the text is on the screen, and the saving goes on. */
    }
  }
  private backup(): Kept | null {
    try {
      const kept = JSON.parse(drafts.getItem(slot(this.client)) ?? 'null') as Kept | null;
      return kept?.doc && kept.from ? kept : null;
    } catch {
      return null;
    }
  }
}
/** The blocks of `mine` that are not in `from`, as text. */
function written(from: DocNode, mine: DocNode) {
  const was = units(from);
  return (mine.content ?? [])
    .filter((n) => {
      const old = was.get(String(n.attrs?.['key']));
      return !old || !same(old, n);
    })
    .map((n) => plain(n).trim())
    .filter(Boolean);
}

const stores = new Map<string, DokLagring>();
onSessionChange(() => {
  for (const s of stores.values()) s.dispose();
  stores.clear();
});
export const dokStore = (client: string) => {
  let s = stores.get(client);
  if (!s) stores.set(client, (s = new DokLagring(client)));
  return s;
};
const sendAll = () => {
  const unsent = [...stores.values()].filter((s) => s.unsent);
  for (const s of unsent) void s.flush();
  return unsent.length > 0;
};
if (typeof window !== 'undefined') {
  window.addEventListener('online', sendAll);
  document.addEventListener('visibilitychange', () => document.hidden && sendAll());
  askBeforeClosing(sendAll);
}
/** The store of a report that is read, told of every new answer. */
export function useDok(
  client: string,
  read: { document: Dokument; report: { rev: number; number: number } } | undefined,
) {
  const store = dokStore(client);
  useLayoutEffect(() => {
    if (read) store.sync(read.document, read.report);
  }, [store, read]);
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}
