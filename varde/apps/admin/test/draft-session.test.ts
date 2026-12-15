import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  activateSession,
  clearSession,
  drafts,
  formKey,
  hasUnsavedDrafts,
  hasUnsentText,
  pauseSession,
} from '../src/draft-session.js';
import { listen, tell, unsentElsewhere } from '../src/innlogging.js';
import { createElement } from 'react';
import { askBeforeClosing, comingBack, hasNoCopy } from '../src/nav.js';
import { rapportStore } from '../src/rapport-lagring.js';
import { storeOf } from '../src/samtale-lagring.js';
import { mount } from './support.js';

const slot = 'varde:rapport:demo';
const field = 'i:demo:note';
const life = 8 * 3600 * 1000;
const initial = { [field]: '' };
beforeEach(() => {
  vi.useFakeTimers();
  activateSession('first');
});
afterEach(() => {
  clearSession();
  sessionStorage.clear();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('is there for the same person again, and expires after eight hours', () => {
  drafts.setItem(slot, 'synthetic');
  activateSession('first');
  expect(drafts.getItem(slot)).toBe('synthetic');
  vi.advanceTimersByTime(8 * 3600 * 1000);
  expect(drafts.getItem(slot)).toBeNull();
  expect(hasUnsavedDrafts()).toBe(false);
});

it.each(['sign-in', 'sign-out'])(
  '%s removes what earlier releases kept without an owner, and sends or shows none of it',
  (by) => {
    const old = ['varde:rapport:a', 'varde:samtale:b', 'varde:verkstad:c', 'varde:hald-fram'];
    for (const name of old) localStorage.setItem(name, 'synthetic interview note');
    localStorage.setItem('varde:meny', 'closed');
    drafts.setItem('varde:rapport:a', 'newer');
    if (by === 'sign-in') activateSession('first');
    else clearSession();
    expect(old.map((name) => localStorage.getItem(name))).toEqual(old.map(() => null));
    expect(localStorage.getItem('varde:meny')).toBe('closed');
    // Whose it was, nobody knows: it must not go out under the name of the one who signs in now.
    const here = old.map((name) => drafts.getItem(name));
    expect(here).toEqual([by === 'sign-in' ? 'newer' : null, null, null, null]);
  },
);

it('stops pending retries, clears memory and isolates all three editors on login change', async () => {
  const send = vi.fn().mockRejectedValue(new TypeError('offline'));
  vi.stubGlobal('fetch', send);
  const report = rapportStore('demo');
  report.sync(initial);
  report.set(field, 'synthetic');
  await report.flush();
  expect(send.mock.calls[0]?.[1]).toMatchObject({ headers: { 'X-Varde-Scope': 'first' } });
  const talk = storeOf('demo');
  talk.load({ ':summary': '' }, false);
  talk.set(':summary', 'synthetic');
  drafts.setItem('varde:verkstad:demo', 'synthetic');
  expect(hasUnsavedDrafts()).toBe(true);
  activateSession('second');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(report.text(field)).toBe('');
  expect(talk.text(':summary')).toBe('');
  expect(rapportStore('demo')).not.toBe(report);
  expect(storeOf('demo')).not.toBe(talk);
  expect(hasUnsavedDrafts()).toBe(false);
  // Nothing was sent or shown for the new person, and the first one finds all three again.
  activateSession('first');
  for (const name of [slot, 'varde:samtale:demo', 'varde:verkstad:demo'])
    expect(drafts.getItem(name)).toContain('synthetic');
});

it('waits in the tab while the session is over, without a longer life, and comes back for the same person', () => {
  drafts.setItem(slot, 'private');
  drafts.setItem(formKey('round'), '{"name":"half-written"}');
  vi.advanceTimersByTime(7 * 3600 * 1000);
  pauseSession();
  expect(drafts.getItem(slot)).toBeNull();
  expect(hasUnsavedDrafts()).toBe(false);
  activateSession('first');
  expect(drafts.getItem(slot)).toBe('private');
  expect(drafts.getItem(formKey('round'))).toContain('half-written');
  vi.advanceTimersByTime(3600 * 1000);
  expect(drafts.getItem(slot)).toBeNull();
});

it('another person in the tab neither sees the text nor loses it for its owner', () => {
  drafts.setItem(slot, 'private');
  sessionStorage.setItem('varde:form:1:old:client', 'a page from before this release');
  activateSession('second');
  expect(sessionStorage.getItem('varde:form:1:old:client')).toBeNull();
  expect(drafts.getItem(slot)).toBeNull();
  expect(hasUnsavedDrafts()).toBe(false);
  drafts.setItem(slot, 'theirs');
  clearSession();
  activateSession('first');
  expect(drafts.getItem(slot)).toBe('private');
  // The owner's own sign-out leaves nothing, and eight hours do the same for a tab nobody came back to.
  clearSession();
  expect(sessionStorage.length).toBe(0);
  activateSession('first');
  drafts.setItem(slot, 'private');
  vi.advanceTimersByTime(8 * 3600 * 1000);
  activateSession('second');
  expect(sessionStorage.length).toBe(0);
});

/** Another tab of the same browser: modules of its own, the channel between them shared. */
async function otherTab() {
  vi.useRealTimers();
  vi.resetModules();
  const parts = [
    import('../src/draft-session.js'),
    import('../src/innlogging.js'),
    import('../src/nav.js'),
  ] as const;
  const [session, talk, nav] = await Promise.all(parts);
  return { ...session, ...talk, ...nav };
}
const quiet = { in: () => undefined, out: () => undefined };

it('the tabs tell each other: who is in, who signed out, and whether unsent text is left', async () => {
  const other = await otherTab();
  const heard: unknown[] = [];
  const stop = other.listen({
    in: (who) => heard.push(['in', who]),
    out: (who, asked) => heard.push(['out', who, asked]),
  });
  try {
    expect(await unsentElsewhere('first')).toBe(false);
    other.activateSession('first');
    other.drafts.setItem(formKey('client'), '{"name":"half-written"}');
    // Also when the tab itself waits for a new sign-in; what another person has here is not counted.
    other.pauseSession();
    expect(await unsentElsewhere('first')).toBe(true);
    expect(await unsentElsewhere('second')).toBe(false);
    tell({ type: 'in', who: 'second' });
    tell({ type: 'out', who: 'first', asked: true });
    await vi.waitFor(() =>
      expect(heard).toEqual([
        ['in', 'second'],
        ['out', 'first', true],
      ]),
    );
  } finally {
    stop();
  }
  expect(await unsentElsewhere('first')).toBe(false);
});

it('a form that keeps no copy answers too, for the person whose page it is', async () => {
  const other = await otherTab();
  other.activateSession('first');
  const stop = other.listen(quiet);
  const Form = () => (other.useDraftGuard(true), null);
  const form = mount(createElement(Form));
  try {
    expect(other.hasUnsavedDrafts()).toBe(false);
    expect(await unsentElsewhere('first')).toBe(true);
    expect(await unsentElsewhere('second')).toBe(false);
  } finally {
    form.close();
  }
  expect(await unsentElsewhere('first')).toBe(false);
  stop();
});

it('a tab that asks the others does not answer for them', async () => {
  vi.useRealTimers();
  const stop = listen(quiet);
  drafts.setItem(slot, 'synthetic');
  expect(await unsentElsewhere('first')).toBe(false);
  stop();
});

it('a page from before this release: what it kept in this sign-in is there, the rest is gone', () => {
  const until = Date.now() + life;
  const put = (name: string, value: unknown) =>
    sessionStorage.setItem(name, JSON.stringify({ value, until }));
  put('varde:edit:1:now:varde:rapport:demo', 'typed offline');
  put('varde:form:1:now:round', { name: 'half-written' });
  put('varde:edit:1:earlier:varde:samtale:demo', 'of nobody knows whom');
  put('varde:form:1:earlier:client', { name: 'nor this' });
  sessionStorage.setItem('varde:form:1:now:seminar', '{"until":');
  sessionStorage.setItem('varde:resume:1', 'earlier.proof');
  activateSession('kari', 'now');
  expect(drafts.getItem(slot)).toBe('typed offline');
  expect(JSON.parse(drafts.getItem(formKey('round'))!)).toEqual({ name: 'half-written' });
  expect(drafts.getItem('varde:samtale:demo')).toBeNull();
  expect(sessionStorage.length).toBe(2);
  expect(hasUnsavedDrafts()).toBe(true);
  // With the life it had, and gone with the person's sign-out.
  vi.advanceTimersByTime(life);
  expect(drafts.getItem(slot)).toBeNull();
  clearSession();
  expect(sessionStorage.length).toBe(0);
});

it('no room in the tab: the text is on the page only, is counted, and goes with the person', () => {
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  // The place to continue from is no work of anybody.
  expect(() => drafts.setItem('varde:hald-fram', '{}')).toThrow('full');
  expect(hasNoCopy()).toBe(false);
  expect(() => drafts.setItem(slot, 'a day of work')).toThrow('full');
  expect(drafts.getItem(slot)).toBe('a day of work');
  expect([hasNoCopy(), hasUnsavedDrafts(), hasUnsentText()]).toEqual([true, true, true]);
  // Nobody else meets it here.
  activateSession('second');
  expect([hasNoCopy(), drafts.getItem(slot)]).toEqual([false, null]);
  expect(() => drafts.setItem(slot, 'theirs')).toThrow('full');
  full.mockRestore();
  drafts.setItem(slot, 'theirs, with room again');
  expect([hasNoCopy(), hasUnsentText()]).toEqual([false, true]);
  drafts.removeItem(slot);
  expect(hasUnsentText()).toBe(false);
});

it('what an editor tries again by itself is marked: nobody is at the machine', async () => {
  const marks: boolean[] = [];
  const answer = vi.fn((_: string, init?: RequestInit) => {
    marks.push('X-Varde-Away' in (init!.headers as Record<string, string>));
    return Promise.resolve(new Response('{}', { status: 500 }));
  });
  vi.stubGlobal('fetch', answer);
  window.dispatchEvent(new Event('keydown'));
  const talk = storeOf('demo');
  talk.load({ ':note': '' }, false);
  talk.set(':note', 'synthetic');
  const report = rapportStore('demo');
  report.sync(initial);
  report.set(field, 'synthetic');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(marks.length).toBeGreaterThan(4);
  expect(marks).not.toContain(true);
  await vi.advanceTimersByTimeAsync(90_000);
  marks.length = 0;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(marks.length).toBeGreaterThan(4);
  expect(marks).not.toContain(false);
});

it('a deleted document highlight cannot be resubmitted from the report queue', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  const report = rapportStore('demo');
  report.sync(initial);
  report.set(field, 'synthetic');
  expect(drafts.getItem(slot)).toContain('synthetic');
  report.sync({});
  await vi.advanceTimersByTimeAsync(1000);
  expect(send).not.toHaveBeenCalled();
  expect(drafts.getItem(slot)).toBeNull();
  expect(report.text(field)).toBe('');
});

it('closing the tab asks while something waits, and never on the way to the sign-in', () => {
  let waits = false;
  const stop = askBeforeClosing(() => waits);
  const close = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(close()).toBe(false);
  waits = true;
  expect(close()).toBe(true);
  comingBack();
  expect(close()).toBe(false);
  // The person stayed after all (the sign-in could not be reached).
  vi.advanceTimersByTime(5000);
  expect(close()).toBe(true);
  stop();
  expect(close()).toBe(false);
});
