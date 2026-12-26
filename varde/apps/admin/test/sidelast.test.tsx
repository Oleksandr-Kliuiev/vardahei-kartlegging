// A page whose files did not arrive (14.12): the failure does not stay when the connection is back.
import { act, StrictMode, Suspense } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pageOnDemand } from '../src/on-demand.js';
import { button, mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
const reload = vi.fn();
let up: boolean;
beforeEach(() => {
  reload.mockClear();
  up = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(() => (up ? Promise.resolve(new Response('{}')) : Promise.reject(new TypeError()))),
  );
  vi.stubGlobal('location', { ...window.location, reload });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const visit = (Page: ReturnType<typeof pageOnDemand>) => {
  view?.close();
  view = mount(
    <StrictMode>
      <Suspense fallback="Hentar">
        <Page />
      </Suspense>
    </StrictMode>,
  );
  return settle();
};

it('reloads only when Varde answers: by the button, when the network is back and on a later visit', async () => {
  const Page = pageOnDemand(() => Promise.reject(new TypeError('Failed to fetch')));
  await visit(Page);
  expect(view!.div.textContent).toContain('Vi fekk ikkje lasta inn sida.');
  // The browser's own error page would take the app away while there is no connection.
  act(() => button(view!.div, 'Prøv igjen').click());
  await settle();
  expect(view!.div.textContent).toContain('Får framleis ikkje kontakt med Varde.');
  expect(reload).not.toHaveBeenCalled();
  up = true;
  act(() => button(view!.div, 'Prøv igjen').click());
  await settle();
  expect(reload).toHaveBeenCalledTimes(1);
  act(() => void window.dispatchEvent(new Event('online')));
  await settle();
  expect(reload).toHaveBeenCalledTimes(2);
  // A new failure waits for the person: a page that is gone for good would go in circles.
  await visit(pageOnDemand(() => Promise.reject(new TypeError('Failed to fetch'))));
  expect(reload).toHaveBeenCalledTimes(2);
  // The failure from before, met again: the page comes without a press.
  await visit(Page);
  expect(reload.mock.calls.length).toBeGreaterThan(2);
});

it('shows the page when its files arrive', async () => {
  await visit(pageOnDemand(() => Promise.resolve(() => <p>Kundar</p>)));
  expect(view!.div.textContent).toBe('Kundar');
});
