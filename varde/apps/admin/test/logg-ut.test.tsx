// Signing out: what is asked first, what is deleted and what the other tabs are told (14.12). A page that has
// signed out is on its way to the start page, so every test opens one of its own, modules included.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { button, mount, settle, TestStream } from './support.js';

const slot = 'varde:samtale:demo';
let view: ReturnType<typeof mount>;
let drafts: typeof import('../src/draft-session.js').drafts;
let assign: ReturnType<typeof vi.fn>;
let ask: ReturnType<typeof vi.fn<(question?: string) => boolean>>;
let other: BroadcastChannel;
let heard: { type: string }[];
/** The other tab says that it has unsent text. */
let theirs: boolean;
const press = () => {
  // «Logg ut» stands in «Min profil» (23.12).
  if (!view.div.querySelector('.profil-meny'))
    act(() => view.div.querySelector<HTMLButtonElement>('.meg')!.click());
  act(() => button(view.div, 'Logg ut').click());
};
/** The other tabs have a moment to answer; then the question, or the way out. */
const logout = async () => {
  press();
  await act(() => new Promise((r) => setTimeout(r, 400)));
  await settle();
};

beforeEach(async () => {
  vi.resetModules();
  TestStream.streams = [];
  assign = vi.fn();
  ask = vi.fn(() => true);
  heard = [];
  theirs = false;
  vi.stubGlobal('EventSource', TestStream);
  vi.stubGlobal('confirm', ask);
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) =>
      Promise.resolve(
        path === '/auth/me'
          ? Response.json({ name: 'Syntetisk admin', draftOwner: 'kari', draftScope: 'one' })
          : Response.json([]),
      ),
    ),
  );
  window.history.replaceState(null, '', '/admin/rounds');
  const { App } = await import('../src/App.js');
  ({ drafts } = await import('../src/draft-session.js'));
  view = mount(<App />);
  await settle();
  vi.stubGlobal('location', {
    href: window.location.href,
    origin: window.location.origin,
    pathname: '/admin/rounds',
    search: '',
    assign,
  });
  other = new BroadcastChannel('varde:innlogging');
  other.onmessage = ({ data }: MessageEvent<{ type: string }>) => {
    heard.push(data);
    if (data.type === 'unsent?' && theirs) other.postMessage({ type: 'unsent!' });
  };
});
afterEach(() => {
  other.close();
  view.close();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it('asks about text in another tab, and leaves nothing of it', async () => {
  theirs = true;
  ask.mockReturnValueOnce(false);
  await logout();
  expect(ask.mock.calls[0]![0]).toContain('Ei anna Varde-fane har endringar');
  expect(assign).not.toHaveBeenCalled();
  drafts.setItem(slot, 'Det kunden sa');
  await logout();
  // Both are in the question, for both go.
  expect(ask.mock.calls[1]![0]).toContain('både her og i ei anna Varde-fane');
  expect(assign).toHaveBeenCalledExactlyOnceWith('/');
  expect(heard.at(-1)).toEqual({ type: 'out', who: 'kari', asked: true });
  expect(sessionStorage.length).toBe(0);
  // The tab that signs out hears its own words: it says nothing about «another tab» on its way out.
  // The page is a file of its own: on a busy machine it comes a little later.
  await vi.waitFor(async () => {
    await settle();
    expect(view?.div.querySelector('h1')?.textContent).toBe('Rundar');
  });
});

it('text in this tab only: nobody has said that what another one holds may go', async () => {
  drafts.setItem(slot, 'Det kunden sa');
  // Pressed twice while the other tabs are asked: one question.
  press();
  await logout();
  expect(ask).toHaveBeenCalledOnce();
  expect(ask.mock.calls[0]![0]).toMatch(
    /^Det finst endringar som ikkje er lagra på tenaren\. Loggar/,
  );
  expect(assign).toHaveBeenCalledExactlyOnceWith('/');
  expect(heard.at(-1)).toEqual({ type: 'out', who: 'kari', asked: false });
  expect(sessionStorage.length).toBe(0);
});

it('nothing unsent anywhere: no question', async () => {
  await logout();
  expect(ask).not.toHaveBeenCalled();
  expect(assign).toHaveBeenCalledExactlyOnceWith('/');
  expect(heard.at(-1)).toEqual({ type: 'out', who: 'kari', asked: false });
});
