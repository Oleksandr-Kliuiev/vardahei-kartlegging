import { activateSession, drafts } from '../src/draft-session.js';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { RapportLagring } from '../src/rapport-lagring.js';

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
    store.sync(before, { id, rev: 6 });
    const send = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ value: false, rev: 7 }))
      .mockResolvedValueOnce(Response.json({ value: true, rev: 8 }));
    vi.stubGlobal('fetch', send);
    // A GET of revision 6 finishes after the PUT of revision 7.
    const finishRead = () => store.sync(before, { id, rev: 6 });
    store.set('r:bra', false);
    expect(await store.flush()).toBe(true);
    finishRead();
    expect(store.value('r:bra')).toBe(false);
    store.set('r:bra', true);
    expect(await store.flush()).toBe(true);
    expect(send.mock.calls[1]?.[1]).toMatchObject({
      body: JSON.stringify({ field: 'bra', value: true, expect: false }),
    });
    store.sync({ 'r:bra': false }, { id, rev: 7 });
    expect(store.value('r:bra')).toBe(true);
    expect(store.text(field)).toBe('Før');
    store.sync({ 'r:bra': false }, { id, rev: 9 });
    expect(store.value('r:bra')).toBe(false);
    expect(store.text(field)).toBe('');
    store.sync(before, { id: 'report-b', rev: 1 });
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
});
