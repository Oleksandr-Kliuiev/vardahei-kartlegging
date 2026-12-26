// Saving the document of the report (2.43): what is typed is never lost, and never written over by what comes from the
// server or from another screen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonical, type DocNode, merge, plain, units } from '@varde/schema/report-doc';
import * as clientApi from '../src/api.js';
import { activateSession, drafts, pauseSession } from '../src/draft-session.js';
import { DokLagring, type Dokument } from '../src/rapport-dok-lagring.js';
import { p } from './rapport-dok-eksempel.js';

const SLOT = 'varde:rapport:dok:k1';
const doc = (over: Record<string, string> = {}): DocNode => ({
  type: 'doc',
  content: Object.entries({ a: 'A', b: 'B', c: 'C', ...over }).map(([k, t]) => p(k, t)),
});
const dokument = (d: DocNode): Dokument => ({
  doc: d,
  hash: canonical(d),
  own: [],
  moved: [],
  gone: [],
  news: false,
});
const texts = (d: DocNode | null) => [...units(d!).values()].map(plain);

/** A server that keeps one document, and refuses what was made of another. */
class Tenar {
  now = doc();
  rev = 1;
  mode: 'ok' | 'down' | 'auth' | 'ended' = 'ok';
  taken: string[] = [];
  /** Blocks that say what a person has written. */
  own: string[] = [];
  /** What the server makes of what it is given. */
  write = (d: DocNode) => d;
  fetch = vi.fn((_: string, init: RequestInit) => {
    if (this.mode === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    if (this.mode === 'auth') return Promise.resolve(new Response('{}', { status: 401 }));
    if (this.mode === 'ended')
      return Promise.resolve(Response.json({ ended: true, message: 'x' }, { status: 409 }));
    const body = JSON.parse(init.body as string) as { from: string; doc: DocNode };
    if (body.from !== canonical(this.now))
      return Promise.resolve(
        Response.json(
          { document: { ...dokument(this.now), own: this.own, rev: this.rev } },
          { status: 409 },
        ),
      );
    this.now = this.write(body.doc);
    this.rev += 1;
    return Promise.resolve(
      Response.json({ ...dokument(this.now), rev: this.rev, taken: this.taken }),
    );
  });
}
let api: Tenar;
const redirect = vi.spyOn(clientApi, 'reauthenticate');
beforeEach(() => {
  activateSession('person');
  redirect.mockReset().mockImplementation(() => undefined);
  api = new Tenar();
  vi.stubGlobal('fetch', api.fetch);
});
afterEach(() => {
  drafts.removeItem(SLOT);
  vi.unstubAllGlobals();
  pauseSession();
});
const open = (d = api.now, number = 1) => {
  const store = new DokLagring('k1');
  store.sync(dokument(d), { rev: api.rev, number });
  return store;
};

describe('the document', () => {
  it('is saved as it stands, and what the server changes in it is shown', async () => {
    api.write = (d) => merge(doc(), d, doc({ c: 'C ny' })).doc;
    const store = open();
    const show = vi.fn();
    store.attach({ read: () => store.doc!, show });
    store.edit(doc({ a: 'A mi' }));
    expect(store.unsent).toBe(true);
    expect(await store.flush()).toBe(true);
    expect(texts(store.doc)).toEqual(['A mi', 'B', 'C ny']);
    expect(show).toHaveBeenCalledOnce();
    expect(drafts.getItem(SLOT)).toBeNull();
  });
  it('tells which findings went with the text that was deleted', async () => {
    api.taken = ['i1'];
    const store = open();
    const told = vi.fn();
    store.onTaken = told;
    store.edit(doc({ a: 'A mi' }));
    await store.flush();
    expect(told).toHaveBeenCalledExactlyOnceWith(['i1']);
  });
  it('goes on from what is typed while a save is on its way', async () => {
    const store = open();
    store.edit(doc({ a: 'ein' }));
    const first = store.flush();
    store.edit(doc({ a: 'ein to' }));
    await first;
    expect(texts(store.doc)[0]).toBe('ein to');
    expect(await store.flush()).toBe(true);
    expect(texts(api.now)[0]).toBe('ein to');
  });
  it('takes in what another screen saved, and keeps mine where both have written', async () => {
    const store = open();
    api.now = doc({ a: 'A deira', b: 'B deira' });
    api.rev = 5;
    api.own = ['a', 'b'];
    store.edit(doc({ b: 'B mi', c: 'C mi' }));
    expect(await store.flush()).toBe(true);
    expect(texts(api.now)).toEqual(['A deira', 'B mi', 'C mi']);
    expect(store.conflicts).toEqual(['B deira']);
    store.seen();
    expect(store.conflicts).toEqual([]);
  });
  it('blames nobody when it is Varde’s own text that has changed meanwhile', async () => {
    const store = open();
    api.now = doc({ b: '5 punkt' });
    store.edit(doc({ b: 'B mi' }));
    expect(await store.flush()).toBe(true);
    expect(texts(api.now)[1]).toBe('B mi');
    expect(store.conflicts).toEqual([]);
  });
  it('shows the text of the other screen also when it stands inside a finding', async () => {
    const med = (t: string): DocNode => {
      const kom = { type: 'kom', attrs: { key: 'c' }, content: [p('x', t)] };
      const funn = {
        type: 'funn',
        attrs: { key: 'f', item: 'i1' },
        content: [p('t', 'Nett'), kom],
      };
      return { type: 'doc', content: [p('a', 'A'), funn] };
    };
    api.now = med('som før');
    const store = open();
    api.now = med('deira tekst');
    store.edit(med('min tekst'));
    expect(await store.flush()).toBe(true);
    expect(plain(api.now)).toContain('min tekst');
    expect(store.conflicts).toHaveLength(1);
    expect(store.conflicts[0]).toContain('deira tekst');
  });
  it('lets a finding that is added beside it in around the text being written', () => {
    const store = open();
    store.edit(doc({ a: 'A mi' }));
    store.sync(dokument(doc({ d: 'Nytt funn' })), { rev: 2, number: 1 });
    expect(texts(store.doc)).toEqual(['A mi', 'B', 'C', 'Nytt funn']);
    // An answer from before the last save is no news.
    store.sync(dokument(doc()), { rev: 1, number: 1 });
    expect(texts(store.doc)).toContain('Nytt funn');
    store.dispose();
  });
});

describe('what the server does not have yet', () => {
  it('waits in the tab without a connection, and goes when there is one', async () => {
    const store = open();
    api.mode = 'down';
    store.edit(doc({ a: 'utan nett' }));
    expect(await store.flush()).toBe(false);
    expect(store.state).toEqual({ kind: 'offline' });
    expect(drafts.getItem(SLOT)).toContain('utan nett');
    store.dispose();
    // The page is loaded again, and another screen has saved meanwhile.
    api.mode = 'ok';
    api.now = doc({ c: 'C deira' });
    const again = open();
    expect(texts(again.doc)).toEqual(['utan nett', 'B', 'C deira']);
    expect(await again.flush()).toBe(true);
    expect(texts(api.now)).toEqual(['utan nett', 'B', 'C deira']);
    expect(drafts.getItem(SLOT)).toBeNull();
  });
  it('waits for a new sign-in', async () => {
    const store = open();
    api.mode = 'auth';
    store.edit(doc({ a: 'før innlogging' }));
    expect(await store.flush()).toBe(false);
    expect(redirect).toHaveBeenCalledOnce();
    expect(drafts.getItem(SLOT)).toContain('før innlogging');
    store.dispose();
  });
  it('is shown, and goes in no other report, when somebody has ended this one', async () => {
    const store = open();
    api.mode = 'ended';
    const show = vi.fn();
    store.attach({ read: () => store.doc!, show });
    store.edit(doc({ a: 'til den førre' }));
    expect(await store.flush()).toBe(false);
    store.sync(dokument(doc()), { rev: 9, number: 2 });
    expect(texts(store.doc)).toEqual(['A', 'B', 'C']);
    expect(store.lost).toEqual(['til den førre']);
    // The editor that is still open shows the new one: a letter typed now is not saved over the old text.
    expect(show).toHaveBeenLastCalledWith(doc(), false);
    expect(drafts.getItem(SLOT)).toBeNull();
  });
});
