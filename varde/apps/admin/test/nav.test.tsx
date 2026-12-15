// Moving within a page leaves nothing (14.12): «Hopp til innhald» and «#konklusjon» asked about leaving a
// form that stayed right where it was.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { goTo, useDraftGuard, watchNavigation } from '../src/nav.js';
import { mount } from './support.js';

function Form() {
  useDraftGuard(true);
  return null;
}
const ask = vi.fn(() => false);
const update = vi.fn();
let view: ReturnType<typeof mount>;
let stop: () => void;
beforeEach(() => {
  ask.mockClear();
  update.mockClear();
  vi.stubGlobal('confirm', ask);
  window.history.replaceState(null, '', '/admin/clients?a=1');
  stop = watchNavigation(update);
  view = mount(<Form />);
});
afterEach(() => {
  stop();
  view.close();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
const step = () => (window.history.state as { vardeStep?: number } | null)?.vardeStep;

it('does not ask about a place on the same page, and keeps count of the entries', () => {
  act(() => {
    // What the browser does with a link to «#konklusjon».
    window.history.pushState(null, '', '#konklusjon');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(ask).not.toHaveBeenCalled();
  expect(step()).toBe(1);
  act(() => goTo('/admin/clients?a=1#andre'));
  expect(ask).not.toHaveBeenCalled();
  expect(step()).toBe(2);
});

it('still asks before another page or another view', () => {
  for (const to of ['/admin/rounds', '/admin/clients?a=2', '/admin/rounds#konklusjon']) {
    ask.mockClear();
    act(() => goTo(to));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?a=1');
  }
  act(() => {
    window.history.pushState(null, '', '/admin/rounds');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(ask).toHaveBeenCalledTimes(2);
  expect(window.location.pathname).toBe('/admin/clients');
  expect(update).not.toHaveBeenCalled();
});
