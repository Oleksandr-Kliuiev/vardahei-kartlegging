// Saving a presentation or a template while it is written (2.46, 2.47): the whole of it, a short pause after the last
// change, naming the version it was made of. What another screen has saved meanwhile is put in around what is written
// here, slide by slide; of a slide both have changed, the one on this screen stands, and the person is told. What the
// server does not have yet is kept in this tab (draft-session.ts), as the text of the report is.
import { canonical, type DocNode, merge, withKeys } from '@varde/schema/report-doc';
import { ApiError } from './api.js';
import { drafts, onSessionChange, sessionSignal } from './draft-session.js';
import { askBeforeClosing } from './nav.js';
import type { SaveState } from './rapport-lagring.js';

export interface Versjon {
  title: string;
  doc: DocNode;
  /** The revision of a presentation, the time of a template. */
  stamp: string | number;
}
type Innhald = Pick<Versjon, 'title' | 'doc'>;
/** Sends what has changed, and gives what the server has then. */
export type Send = (change: Partial<Innhald>, stamp: string | number) => Promise<Versjon>;

const DELAY = 900;
const RETRY = 4000;
const slot = (key: string) => `varde:rapport:studio:${key}`;
const sameDoc = (a: DocNode, b: DocNode) => a === b || canonical(a) === canonical(b);
const fresh = () => `s/${crypto.randomUUID().slice(0, 13)}`;

export class StudioLagring {
  private readonly session = sessionSignal();
  private listeners = new Set<() => void>();
  private timer = 0;
  private running: Promise<void> | null = null;
  private show: ((doc: DocNode) => void) | null = null;
  local: Innhald;
  state: SaveState = { kind: 'saved' };
  version = 0;
  /** Slides both screens have changed: those here stand. */
  onConflict: (slides: number) => void = () => undefined;
  onSaved: (v: Versjon) => void = () => undefined;

  constructor(
    readonly key: string,
    private server: Versjon,
    private readonly send: Send,
    /** What the server answers a 409 with: what is there now. Without it the screen is to be read anew. */
    private readonly now?: (body: unknown) => Versjon | null,
  ) {
    this.local = { title: server.title, doc: server.doc };
    const kept = this.backup();
    if (!kept) return;
    this.local = kept.local;
    // Written on a version that is not the last one any more: put together, or sent and answered with a 409.
    if (kept.from.stamp !== server.stamp) {
      this.server = kept.from;
      this.join(server);
    }
    if (this.unsent) this.later(0);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private bump() {
    this.version += 1;
    for (const fn of this.listeners) fn();
  }
  /** The editor shows what comes from elsewhere. */
  attach(show: (doc: DocNode) => void) {
    this.show = show;
    return () => {
      if (this.show === show) this.show = null;
    };
  }
  dispose() {
    window.clearTimeout(this.timer);
    this.listeners.clear();
  }

  get unsent() {
    return this.local.title !== this.server.title || !sameDoc(this.local.doc, this.server.doc);
  }
  edit(part: Partial<Innhald>) {
    if (this.session.aborted) return;
    this.local = { ...this.local, ...part };
    this.state = this.unsent ? { kind: 'saving' } : { kind: 'saved' };
    if (this.unsent) this.later(DELAY);
    else window.clearTimeout(this.timer);
    this.keep();
    this.bump();
  }
  /** What the page has read: news from another screen. */
  sync(v: Versjon) {
    if (this.session.aborted || this.running || v.stamp === this.server.stamp) return;
    if (typeof v.stamp === 'number' && v.stamp < Number(this.server.stamp)) return;
    this.join(v);
    this.keep();
    this.bump();
  }
  private join(v: Versjon) {
    const was = this.server;
    this.server = v;
    const title = this.local.title === was.title ? v.title : this.local.title;
    if (sameDoc(this.local.doc, was.doc)) this.local = { title, doc: v.doc };
    else {
      const [b, m, t] = [was.doc, this.local.doc, v.doc].map((d) => withKeys(d, fresh));
      const { doc, conflicts } = merge(b!, m!, t!);
      this.local = { title, doc };
      const both = new Set(conflicts).size;
      if (both) this.onConflict(both);
    }
    this.show?.(this.local.doc);
  }

  /** A field beside the document is saved with the same version (the line about a template). */
  async touch(change: object) {
    if (!(await this.flush())) throw new Error('Endringane er ikkje lagra. Prøv igjen.');
    if (!Object.keys(change).length) return;
    const v = await this.send({}, this.server.stamp);
    this.server = { ...v, title: this.server.title };
    this.bump();
  }

  private later(ms: number) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.run(), ms);
  }
  /** Sends what waits now; true when the server has all of it. */
  async flush() {
    window.clearTimeout(this.timer);
    await this.run();
    return !this.unsent;
  }
  private run(): Promise<void> {
    this.running ??= this.work().finally(() => {
      this.running = null;
      this.keep();
      this.bump();
      if (this.unsent && this.state.kind === 'saving') this.later(DELAY);
    });
    return this.running;
  }
  private async work() {
    for (let round = 0; round < 5 && this.unsent && !this.session.aborted; round++) {
      const sent = this.local;
      this.state = { kind: 'saving' };
      this.bump();
      try {
        const title = sent.title.trim();
        const v = await this.send(
          {
            ...(title && title !== this.server.title ? { title } : {}),
            ...(sameDoc(sent.doc, this.server.doc) ? {} : { doc: sent.doc }),
          },
          this.server.stamp,
        );
        if (this.session.aborted) return;
        const typed = !sameDoc(this.local.doc, sent.doc);
        this.server = { ...v, ...(title ? {} : { title: sent.title }) };
        // The server gives new slides a key and leaves out what it does not know: small things, taken over at rest.
        if (!typed && !sameDoc(v.doc, sent.doc)) {
          this.local = { ...this.local, doc: v.doc };
          this.show?.(v.doc);
        }
        this.state = { kind: 'saved' };
        this.onSaved(v);
      } catch (e) {
        if (this.session.aborted) return;
        const status = e instanceof ApiError ? e.status : 0;
        const there = status === 409 && e instanceof ApiError ? this.now?.(e.body) : null;
        if (there) {
          this.join(there);
          continue;
        }
        if (!status || status >= 500) {
          this.state = { kind: 'offline' };
          this.later(RETRY);
          return;
        }
        this.state = { kind: 'error', message: e instanceof Error ? e.message : 'Prøv igjen.' };
        return;
      }
    }
    if (!this.unsent) this.state = { kind: 'saved' };
  }

  private keep() {
    if (this.session.aborted) return;
    try {
      if (!this.unsent) drafts.removeItem(slot(this.key));
      else drafts.setItem(slot(this.key), JSON.stringify({ from: this.server, local: this.local }));
    } catch {
      /* The tab's storage may be full: the text is on the screen, and the saving goes on. */
    }
  }
  private backup(): { from: Versjon; local: Innhald } | null {
    try {
      const kept = JSON.parse(drafts.getItem(slot(this.key)) ?? 'null') as {
        from: Versjon;
        local: Innhald;
      } | null;
      return kept?.from?.doc && kept.local?.doc ? kept : null;
    } catch {
      return null;
    }
  }
}

const open = new Map<string, StudioLagring>();
onSessionChange(() => {
  for (const s of open.values()) s.dispose();
  open.clear();
});
/** One store per document in this tab: what is on its way when the page is left still arrives. */
export function studioStore(key: string, make: () => StudioLagring) {
  let s = open.get(key);
  if (!s || (!s.unsent && s.state.kind !== 'saving')) open.set(key, (s = make()));
  return s;
}
const sendAll = () => {
  const unsent = [...open.values()].filter((s) => s.unsent);
  for (const s of unsent) void s.flush();
  return unsent.length > 0;
};
if (typeof window !== 'undefined') {
  window.addEventListener('online', sendAll);
  document.addEventListener('visibilitychange', () => document.hidden && sendAll());
  askBeforeClosing(sendAll);
}
