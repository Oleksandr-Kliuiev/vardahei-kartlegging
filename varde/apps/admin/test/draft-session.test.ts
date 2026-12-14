import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  activateSession,
  clearSession,
  drafts,
  hasUnsavedDrafts,
  prepareRecovery,
  recoveryHeader,
} from '../src/draft-session.js';
import { rapportStore } from '../src/rapport-lagring.js';
import { storeOf } from '../src/samtale-lagring.js';

const slot = 'varde:rapport:demo';
const field = 'i:demo:note';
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

it('recovers in the same login, never from old persistent copies, and expires after eight hours', () => {
  localStorage.setItem(slot, 'legacy');
  expect(drafts.getItem(slot)).toBeNull();
  drafts.setItem(slot, 'synthetic');
  activateSession('first');
  expect(drafts.getItem(slot)).toBe('synthetic');
  vi.advanceTimersByTime(8 * 3600 * 1000);
  expect(drafts.getItem(slot)).toBeNull();
  expect(hasUnsavedDrafts()).toBe(true);
  localStorage.setItem('varde:meny', 'closed');
  clearSession();
  expect(localStorage.getItem(slot)).toBeNull();
  expect(localStorage.getItem('varde:meny')).toBe('closed');
  expect(hasUnsavedDrafts()).toBe(false);
});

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
  expect(sessionStorage.length).toBe(0);
  expect(hasUnsavedDrafts()).toBe(false);
});

it('carries only editor text through one verified renewal, without extending its expiry', () => {
  const from = '1'.repeat(32);
  const proof = '2'.repeat(64);
  activateSession(from, proof);
  drafts.setItem(slot, 'private');
  drafts.setItem('varde:hald-fram', 'location');
  vi.advanceTimersByTime(7 * 3600 * 1000);
  prepareRecovery();
  expect(recoveryHeader()).toEqual({ 'X-Varde-Resume': from + '.' + proof });
  activateSession('renewed', 'new', from);
  expect(recoveryHeader()).toEqual({});
  expect(drafts.getItem(slot)).toBe('private');
  expect(drafts.getItem('varde:hald-fram')).toBeNull();
  vi.advanceTimersByTime(3600 * 1000);
  expect(drafts.getItem(slot)).toBeNull();
});

it('never carries a draft across an unverified login or an explicit sign-out', () => {
  const from = 'a'.repeat(32);
  const proof = 'b'.repeat(64);
  for (const logout of [false, true]) {
    activateSession(from, proof);
    drafts.setItem(slot, 'private');
    prepareRecovery();
    if (logout) clearSession();
    activateSession('renewed', null, logout ? from : null);
    expect(recoveryHeader()).toEqual({});
    expect(drafts.getItem(slot)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  }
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
