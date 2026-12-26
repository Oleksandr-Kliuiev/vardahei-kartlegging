import { activateSession, drafts } from '../src/draft-session.js';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { RapportLagring, rapportStore } from '../src/rapport-lagring.js';

const field = 'i:item:comment';
const other = 'i:item:note';
const backup = 'varde:rapport:synthetic';
const initial = { [field]: 'Før', [other]: '' };
const invalid = () =>
  new Response(JSON.stringify({ message: 'Teksten er for lang.' }), { status: 400 });
async function open() {
  const store = new RapportLagring('synthetic');
  store.sync(initial);
  await store.flush();
  return store;
}

beforeEach(() => activateSession('synthetic'));
afterEach(() => {
  vi.unstubAllGlobals();
  drafts.removeItem(backup);
});

describe('report drafts when following source links', () => {
  it('ignores a delayed section read after a save and sends the next edit against the saved value', async () => {
    const store = new RapportLagring('synthetic');
    const id = 'report-a';
    const before = { 'r:bra': true, ...initial };
    store.sync(before, { id, rev: 6, number: 1 });
    const send = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ value: false, rev: 7 }))
      .mockResolvedValueOnce(Response.json({ value: true, rev: 8 }));
    vi.stubGlobal('fetch', send);
    // A GET of revision 6 finishes after the PUT of revision 7.
    const finishRead = () => store.sync(before, { id, rev: 6, number: 1 });
    store.set('r:bra', false);
    expect(await store.flush()).toBe(true);
    finishRead();
    expect(store.value('r:bra')).toBe(false);
    store.set('r:bra', true);
    expect(await store.flush()).toBe(true);
    expect(send.mock.calls[1]?.[1]).toMatchObject({
      body: JSON.stringify({ field: 'bra', value: true, expect: false }),
    });
    store.sync({ 'r:bra': false }, { id, rev: 7, number: 1 });
    expect(store.value('r:bra')).toBe(true);
    expect(store.text(field)).toBe('Før');
    store.sync({ 'r:bra': false }, { id, rev: 9, number: 1 });
    expect(store.value('r:bra')).toBe(false);
    expect(store.text(field)).toBe('');
    store.sync(before, { id: 'report-b', rev: 1, number: 1 });
    expect(store.value('r:bra')).toBe(true);
  });

  it('retains rejected text across refetch and reload, then saves a correction', async () => {
    const send = vi.fn().mockImplementation(() => Promise.resolve(invalid()));
    vi.stubGlobal('fetch', send);
    const store = await open();
    store.set(field, 'Utkast');
    expect(await store.flush()).toBe(false);
    store.sync(initial);
    expect(store.text(field)).toBe('Utkast');
    expect(store.saved(field)).toBe('Før');
    const reloaded = await open();
    expect(reloaded.text(field)).toBe('Utkast');
    expect(reloaded.conflicts.get(field)?.rejected).toBe('Teksten er for lang.');
    send.mockResolvedValue(new Response());
    reloaded.set(field, 'Retta');
    expect(await reloaded.flush()).toBe(true);
    expect(reloaded.saved(field)).toBe('Retta');
    expect(drafts.getItem(backup)).toBeNull();
  });

  it('does not navigate away from a newer edit while an earlier save is in flight', async () => {
    let finish!: (response: Response) => void;
    const first = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const send = vi.fn().mockReturnValueOnce(first).mockResolvedValue(new Response());
    vi.stubGlobal('fetch', send);
    const store = await open();
    store.set(field, 'Første');
    const leaving = store.flush();
    store.set(other, 'Eit nytt notat');
    finish(new Response());
    expect(await leaving).toBe(false);
    expect(await store.flush()).toBe(true);
    expect(store.saved(other)).toBe('Eit nytt notat');
  });

  it('keeps an edit made while the rejected version was still in flight', async () => {
    let finish!: (response: Response) => void;
    const first = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const send = vi.fn().mockReturnValueOnce(first).mockResolvedValue(new Response());
    vi.stubGlobal('fetch', send);
    const store = await open();
    store.set(field, 'Første');
    const leaving = store.flush();
    store.set(field, 'Nyare');
    finish(invalid());
    await leaving;
    expect(await store.flush()).toBe(true);
    expect(store.saved(field)).toBe('Nyare');
    expect(store.conflicts.size).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
  });

  /** The server of one report: it can save and lose the answer, or have no session. */
  function server(values: Record<string, string>) {
    const state = { mode: 'ok' as 'ok' | 'lost' | 'signed out', values, puts: 0 };
    const answer = (_url: string, init: RequestInit) => {
      state.puts += 1;
      if (state.mode === 'signed out') return Promise.resolve(new Response('{}', { status: 401 }));
      const put = JSON.parse(init.body as string) as Record<'field' | 'value' | 'expect', string>;
      const current = state.values[put.field];
      if (current !== put.expect)
        return Promise.resolve(Response.json({ current }, { status: 409 }));
      state.values[put.field] = put.value;
      return state.mode === 'lost'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(Response.json({}));
    };
    vi.stubGlobal('fetch', vi.fn(answer));
    vi.stubGlobal('location', { pathname: '/admin', search: '', assign: vi.fn() });
    return state;
  }

  it.each(['typing on', 'a reload'])(
    'a save whose answer is lost is no change by somebody else (%s)',
    async (then) => {
      const api = server({ comment: 'Før', note: '' });
      let store = await open();
      api.mode = 'lost';
      store.set(field, 'Første setning.');
      expect(await store.flush()).toBe(false);
      expect(api.values.comment).toBe('Første setning.');
      store.set(field, 'Første setning. Andre setning.');
      api.mode = 'ok';
      if (then === 'a reload') {
        store.dispose();
        store = new RapportLagring('synthetic');
        store.sync({ ...initial, [field]: 'Første setning.' });
      }
      expect(await store.flush()).toBe(true);
      expect(store.conflicts.size).toBe(0);
      expect(api.values.comment).toBe('Første setning. Andre setning.');
      expect(store.unsent).toBe(false);
      expect(drafts.getItem(backup)).toBeNull();
    },
  );

  it('sends what waits as soon as the network is back, not when the next attempt is due', async () => {
    const send = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', send);
    const store = rapportStore('synthetic');
    store.sync(initial);
    store.set(field, 'Utan nett');
    expect(await store.flush()).toBe(false);
    expect(store.state.kind).toBe('offline');
    send.mockImplementation(() => Promise.resolve(Response.json({ rev: 2 })));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(store.saved(field)).toBe('Utan nett'), 1000);
    expect(store.state.kind).toBe('saved');
  });

  it('a choice made as the session ended is sent after the sign-in, unless it was changed since', async () => {
    const api = server({ level: 'bra' });
    const choice = 'i:item:level';
    const opened = (level: string) => {
      const store = new RapportLagring('synthetic');
      store.sync({ [choice]: level });
      return store;
    };
    api.mode = 'signed out';
    const store = opened('bra');
    store.set(choice, 'kritisk');
    expect(await store.flush()).toBe(false);
    expect(store.unsent).toBe(true);
    const copy = drafts.getItem(backup)!;
    api.mode = 'ok';
    expect(await opened('bra').flush()).toBe(true);
    expect(api.values.level).toBe('kritisk');
    expect(drafts.getItem(backup)).toBeNull();
    // Another screen chose something else in the meantime: theirs stands, and there is nothing to ask.
    drafts.setItem(backup, copy);
    api.values.level = 'merk';
    api.puts = 0;
    const later = opened('merk');
    expect(await later.flush()).toBe(true);
    expect(later.value(choice)).toBe('merk');
    expect(later.conflicts.size).toBe(0);
    expect(api.puts).toBe(0);
    expect(drafts.getItem(backup)).toBeNull();
  });

  it('never lets what waits for an ended report land in the next, and shows the text that was lost', async () => {
    const send = vi
      .fn()
      .mockResolvedValue(Response.json({ message: 'Avslutta', ended: true }, { status: 409 }));
    vi.stubGlobal('fetch', send);
    const store = new RapportLagring('synthetic');
    const read = vi.fn();
    store.onSaved = read;
    const fields = { 'r:intro': '', ...initial };
    store.sync(fields, { id: 'r', rev: 1, number: 1 });
    store.set('r:intro', 'Takk for sist.');
    expect(await store.flush()).toBe(false);
    // It says which report it was written in, and the page is read again.
    expect(send.mock.calls[0]?.[0]).toBe('/api/admin/clients/synthetic/report?report=1');
    expect(read).toHaveBeenCalled();
    expect(store.text('r:intro')).toBe('Takk for sist.');
    store.sync({ 'r:intro': '' }, { id: 'r', rev: 2, number: 2 });
    expect(store.text('r:intro')).toBe('');
    expect(store.lost).toEqual(['Takk for sist.']);
    expect(await store.flush()).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    store.seen();
    expect(store.lost).toEqual([]);
  });

  it('shows a text kept from an earlier visit when its report is ended by now', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const store = new RapportLagring('synthetic');
    store.sync(initial, { id: 'r', rev: 1, number: 1 });
    store.set(field, 'Skrive utan nett');
    await store.flush();
    store.dispose();
    const later = new RapportLagring('synthetic');
    later.sync(initial, { id: 'r', rev: 5, number: 2 });
    expect(later.text(field)).toBe('Før');
    expect(later.lost).toEqual(['Skrive utan nett']);
  });
});
