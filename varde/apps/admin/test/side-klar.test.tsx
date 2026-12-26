// A page whose file is here already is shown at once, and a panel that closes leaves nothing behind (23.12).
import { act, Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { foldAway, slideOut } from '../src/rorsle.js';
import { pageOnDemand } from '../src/on-demand.js';
import { mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  document.body.innerHTML = '';
});
const show = (Page: ReturnType<typeof pageOnDemand>) => {
  view = mount(
    <Suspense fallback={<p>Hentar sida …</p>}>
      <Page />
    </Suspense>,
  );
  return view.div;
};

describe('a page of its own file', () => {
  it('says that it is on its way when it is not here', async () => {
    const load = vi.fn(() => Promise.resolve(() => <h1>Kundar</h1>));
    const div = show(pageOnDemand(load));
    expect(div.textContent).toBe('Hentar sida …');
    await vi.waitFor(async () => {
      await settle();
      expect(div.textContent).toBe('Kundar');
    });
  });
  it('is there at once when the pointer has fetched it, and is fetched only once', async () => {
    const load = vi.fn(() => Promise.resolve(() => <h1>Kundar</h1>));
    const Page = pageOnDemand(load);
    await act(async () => {
      await Page.load();
    });
    expect(show(Page).textContent).toBe('Kundar');
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('without the browser’s animations', () => {
  it('a line that is done is not held up, and a panel leaves no copy', async () => {
    const line = document.body.appendChild(document.createElement('li'));
    (await foldAway(line))();
    expect(line.style.overflow).toBe('');
    slideOut(document.createElement('div'));
    await Promise.resolve();
    expect(document.querySelector('.borte')).toBeNull();
  });
});
