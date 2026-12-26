// What a tab does when the session ends, or when another tab signs in or out (14.12). Unsent text waits
// for its person; only their own sign-out deletes it.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import {
  activateSession,
  clearSession,
  drafts,
  formKey,
  sessionSignal,
} from '../src/draft-session.js';
import { tell } from '../src/innlogging.js';
import { api } from '../src/api.js';
import { askBeforeClosing, leavePresentation, useDraftGuard } from '../src/nav.js';
import { button, mount, settle, TestStream } from './support.js';

const slot = 'varde:samtale:demo';
const KEPT = 'ligg i denne fana i inntil åtte timar';
let view: ReturnType<typeof mount>;
let me: () => Response;
/** The session is over: every question gets a 401. */
let over: boolean;
let elsewhere: Record<string, unknown>;
const title = () => view.div.querySelector('h1')?.textContent;
/** The page is a file of its own: on a busy machine it comes a little later. */
const rundar = () =>
  vi.waitFor(async () => {
    await settle();
    expect(title()).toBe('Rundar');
  });
/** The address of the page, and what the tab does with it. */
const standAt = (pathname: string, search: string) =>
  vi.stubGlobal('location', {
    href: window.location.origin + pathname + search,
    origin: window.location.origin,
    pathname,
    search,
    ...elsewhere,
  });
/** A form that keeps no copy, with something written in it. */
const Form = () => (useDraftGuard(true), null);
const closing = () => {
  const leaving = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};

beforeEach(async () => {
  window.dispatchEvent(new Event('keydown')); // Somebody is at the machine now, whatever the clock said before.
  TestStream.streams = [];
  window.history.replaceState(null, '', '/admin/rounds?x=1');
  elsewhere = { assign: vi.fn(), reload: vi.fn() };
  over = false;
  me = () => Response.json({ name: 'Syntetisk admin', draftOwner: 'kari', draftScope: 'one' });
  vi.stubGlobal('EventSource', TestStream);
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) =>
      Promise.resolve(
        over ? new Response('{}', { status: 401 }) : path === '/auth/me' ? me() : Response.json([]),
      ),
    ),
  );
  view = mount(<App />);
  await settle();
  standAt('/admin/rounds', '?x=1');
  drafts.setItem(slot, 'Det kunden sa');
});
afterEach(() => {
  view.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearSession('kari');
});

/** The event stream drops, and the question that follows finds no session. */
async function sessionGone() {
  over = true;
  act(() => TestStream.streams.find((s) => !s.closed)!.onerror?.());
  await settle();
}

// The first one: a tab on its way to the sign-in does not ask, and that lasts for five seconds.
it('closing the tab asks about text of an editor that is not on the screen, not about a form left', () => {
  expect(closing()).toBe(true);
  drafts.removeItem(slot);
  drafts.setItem(formKey('round'), '{"name":"half-written"}');
  expect(closing()).toBe(false);
});

it('someone at the machine goes to the sign-in and comes back; nobody is asked about leaving', async () => {
  const stop = askBeforeClosing(() => true);
  await sessionGone();
  // The other questions of the page hear the same, and do not start the journey again.
  await Promise.allSettled([api('/api/admin/rounds'), api('/api/admin/clients')]);
  expect(elsewhere.assign).toHaveBeenCalledExactlyOnceWith(
    '/auth/login?return_to=%2Fadmin%2Frounds%3Fx%3D1',
  );
  expect(closing()).toBe(false);
  stop();
});

it('a half-written change of something saved stays on the page, and saving says how to go on', async () => {
  const form = mount(<Form />);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 3 * 60_000);
  await sessionGone();
  expect(elsewhere.assign).not.toHaveBeenCalled();
  expect(document.querySelector('.skal')).not.toBeNull();
  const later = 'Økta er avslutta. Logg inn i ei ny fane, så kan du lagre her etterpå.';
  await expect(api('/auth/me')).rejects.toThrow(later);
  expect(closing()).toBe(true);
  form.close();
  await expect(api('/auth/me')).rejects.toThrow('Du må logge inn på nytt.');
  await settle();
  expect(document.querySelector('.skal')).toBeNull();
});

it('a tab nobody uses stays signed out, keeps the text and goes on when the person is back', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 3 * 60_000);
  const work = sessionSignal();
  await sessionGone();
  expect(elsewhere.assign).not.toHaveBeenCalled();
  expect(title()).toBe('Økta er avslutta');
  expect(view.div.textContent).toContain(KEPT);
  expect(work.aborted).toBe(true);
  expect(document.querySelector('.skal')).toBeNull();
  act(() => button(view.div, 'Logg inn').click());
  expect(elsewhere.reload).toHaveBeenCalledOnce();
  // Signed in again in another tab: this one goes on by itself. Another person's sign-in changes nothing.
  tell({ type: 'in', who: 'ola' });
  await settle();
  expect(elsewhere.reload).toHaveBeenCalledOnce();
  tell({ type: 'in', who: 'kari' });
  await settle();
  expect(elsewhere.reload).toHaveBeenCalledTimes(2);
  activateSession('kari');
  expect(drafts.getItem(slot)).toBe('Det kunden sa');
});

it('another account in another tab: the work stops, the text waits and the account can be chosen', async () => {
  tell({ type: 'in', who: 'kari' });
  await settle();
  await rundar();
  tell({ type: 'in', who: 'ola' });
  await settle();
  expect(title()).toBe('Ein annan konto er logga inn');
  expect(view.div.textContent).toContain(KEPT);
  act(() => button(view.div, 'Vel konto').click());
  expect(elsewhere.assign).toHaveBeenCalledExactlyOnceWith(
    '/auth/login?return_to=%2Fadmin%2Frounds%3Fx%3D1&konto=vel',
  );
  // That other person signs out: not a word about the text here, and it is still there.
  tell({ type: 'out', who: 'ola', asked: true });
  await settle();
  activateSession('kari');
  expect(drafts.getItem(slot)).toBe('Det kunden sa');
});

it.each([
  { asked: true, left: null },
  { asked: false, left: 'Det kunden sa' },
])('signed out in another tab (asked about the text: $asked)', async ({ asked, left }) => {
  tell({ type: 'out', who: 'kari', asked });
  await settle();
  expect(title()).toBe('Du er logga ut');
  expect(view.div.textContent.includes(KEPT)).toBe(!asked);
  activateSession('kari');
  expect(drafts.getItem(slot)).toBe(left);
});

it('what a tab asks for by itself is marked, so that the idle limit goes on', async () => {
  const marked = () => {
    const calls = vi.mocked(fetch).mock.calls.filter(([path]) => path === '/api/admin/rounds');
    return 'X-Varde-Away' in (calls.at(-1)![1]!.headers as Record<string, string>);
  };
  await api('/api/admin/rounds');
  expect(marked()).toBe(false);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 3 * 60_000);
  await api('/api/admin/rounds');
  expect(marked()).toBe(true);
  // A key, a press or reading on with the wheel: somebody is here. So is a click without a press, or a text
  // without a key: a screen reader, voice control and dictation send nothing else.
  for (const sign of ['keydown', 'pointerdown', 'wheel', 'click', 'input']) {
    vi.setSystemTime(Date.now() + 3 * 60_000);
    window.dispatchEvent(new Event(sign));
    await api('/api/admin/rounds');
    expect(marked(), sign).toBe(false);
  }
});

it('a deletion the owner agreed to is done also where the tab works for another person now', async () => {
  activateSession('ola');
  drafts.setItem(slot, 'Det Ola skreiv');
  activateSession('kari');
  // Not asked (this tab slept): the text waits for its person.
  tell({ type: 'out', who: 'ola', asked: false });
  await settle();
  const theirs = () => Object.keys(sessionStorage).filter((name) => name.includes(':ola:'));
  expect(theirs()).toHaveLength(1);
  tell({ type: 'out', who: 'ola', asked: true });
  await settle();
  expect(theirs()).toEqual([]);
  await rundar();
  expect(drafts.getItem(slot)).toBe('Det kunden sa');
});

it('a request under another account stops the tab; one the account may not make says so', async () => {
  me = () => Response.json({ message: 'Innlogginga er endra.', reason: 'scope' }, { status: 403 });
  act(() => TestStream.streams.find((s) => !s.closed)!.onerror?.());
  await settle();
  expect(title()).toBe('Ein annan konto er logga inn');
  expect(view.div.textContent).toContain(KEPT);
});

it('an hour of reading and searching is use of Varde, and the server hears of it', async () => {
  const asked = () => vi.mocked(fetch).mock.calls.filter(([path]) => path === '/auth/me');
  vi.useFakeTimers({ toFake: ['Date'] });
  const hour = (sign?: string) => {
    const before = asked().length;
    for (let minute = 0; minute < 60; minute++) {
      vi.setSystemTime(Date.now() + 60_000);
      if (sign) window.dispatchEvent(new Event(sign));
    }
    return asked().length - before;
  };
  vi.setSystemTime(Date.now() + 24 * 3600_000);
  expect(hour('wheel')).toBe(6);
  for (const [, init] of asked()) expect(init?.headers ?? {}).not.toHaveProperty('X-Varde-Away');
  expect(hour()).toBe(0);
  // Signed out in another tab: the wheel here starts nothing.
  tell({ type: 'out', who: 'kari', asked: true });
  await settle();
  expect(title()).toBe('Du er logga ut');
  expect(hour('wheel')).toBe(0);
});

it('in front of a customer the view stays when the session ends, and leaving it says so', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const summary = `/admin/samtalar/${id}/oppsummering`;
  standAt(summary, '?vis=kunde');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 3 * 60_000);
  await sessionGone();
  expect(document.querySelector('.skal')).not.toBeNull();
  expect(elsewhere.assign).not.toHaveBeenCalled();
  // «Tilbake» in the browser does not leave the view.
  act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
  await settle();
  expect(document.querySelector('.skal')).not.toBeNull();
  // The button does. What is behind the view is not for the customer: it is neither drawn nor asked for,
  // and a tab that somebody has just touched does not sign in by itself.
  window.dispatchEvent(new Event('keydown'));
  const asked = vi.mocked(fetch).mock.calls.length;
  act(() => leavePresentation(id));
  expect(document.querySelector('.skal')).toBeNull();
  expect(title()).toBe('Økta er avslutta');
  await settle();
  expect(vi.mocked(fetch).mock.calls.length).toBe(asked);
  expect(elsewhere.assign).not.toHaveBeenCalled();
});

it('a page that outlived the session is connected again after the new sign-in', async () => {
  const open = () => TestStream.streams.filter((s) => !s.closed);
  const form = mount(<Form />);
  await sessionGone();
  expect(open()).toHaveLength(0);
  over = false;
  tell({ type: 'in', who: 'kari' });
  await settle();
  expect(open()).toHaveLength(1);
  await rundar();
  form.close();
});

it.each([
  ['another account signs in', { type: 'in', who: 'ola' }, true],
  ['the person signs out while this tab sleeps', { type: 'out', who: 'kari', asked: false }, true],
  ['the person signs out and knows of it', { type: 'out', who: 'kari', asked: true }, false],
] as const)('a form without a copy goes when %s: told $2', async (_, message, told) => {
  const form = mount(<Form />);
  tell(message);
  await settle();
  expect(title()).toMatch(/logga/);
  expect(view.div.textContent.includes('Eit skjema som stod ope her, blei ikkje lagra')).toBe(told);
  form.close();
});
