// The keyboard in dialogs and in the search (14.12): Tab stays in the dialog, the focus goes back to
// what opened it, and the search shows the hit the arrows have chosen.
import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Dialog } from '../src/samtale-start.js';
import { Palette } from '../src/sok.js';
import { button, mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
const clients = ['Daco', 'Gasta'].map((name) => ({
  id: name.toLowerCase(),
  name,
  slug: name,
  tags: [],
  archived_at: name === 'Gasta' ? '2026-12-01' : null,
}));
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(new Response(JSON.stringify(url.endsWith('/clients') ? clients : []))),
    ),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const key = (el: Element, name: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  });

function Page({ first }: { first: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav>Meny</nav>
      <section>
        <button onClick={() => setOpen(true)}>Steng for svar</button>
        {open && (
          <Dialog
            title="Er du sikker?"
            onClose={() => setOpen(false)}
            onSubmit={() => undefined}
            footer={
              <button type="button" autoFocus={first} onClick={() => setOpen(false)}>
                Avbryt
              </button>
            }
          >
            <p>Lenkja sluttar å verke.</p>
          </Dialog>
        )}
      </section>
    </>
  );
}

it.each([true, false])(
  'a dialog keeps the focus and gives it back (a button with autoFocus: %s)',
  (first) => {
    view = mount(<Page first={first} />);
    const opener = button(view.div, 'Steng for svar');
    const menu = view.div.querySelector('nav')!;
    for (const close of [
      () => act(() => button(view!.div, 'Avbryt').click()),
      () => key(document.activeElement!, 'Escape'),
    ]) {
      opener.focus();
      act(() => opener.click());
      const dialog = view.div.querySelector('[role=dialog]')!;
      expect(dialog.contains(document.activeElement)).toBe(true);
      expect([opener.inert, menu.inert]).toEqual([true, true]);
      close();
      expect(view.div.querySelector('[role=dialog]')).toBeNull();
      expect([opener.inert, menu.inert]).toEqual([false, false]);
      expect(document.activeElement).toBe(opener);
    }
  },
);

function Search() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Søk</button>
      <Palette
        open={open}
        path="/admin"
        onClose={() => setOpen(false)}
        go={() => undefined}
        onMake={() => undefined}
      />
    </>
  );
}

it('the search keeps the focus, follows the arrows and gives the focus back', async () => {
  const seen = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value(this: Element) {
      seen(this.id);
    },
  });
  view = mount(<Search />, true);
  await settle();
  const opener = button(view.div, 'Søk');
  opener.focus();
  act(() => opener.click());
  const field = view.div.querySelector<HTMLInputElement>('[aria-label="Søk"]')!;
  expect(document.activeElement).toBe(field);
  expect(opener.inert).toBe(true);
  // A press outside still closes it.
  expect(view.div.querySelector<HTMLElement>('.palett-bakgrunn')!.inert).toBeFalsy();
  for (let i = 0; i < 3; i++) key(field, 'ArrowDown');
  expect(seen).toHaveBeenLastCalledWith('palett-2');
  expect(field.getAttribute('aria-activedescendant')).toBe('palett-2');
  expect(view.div.querySelector('#palett-2')!.getAttribute('aria-selected')).toBe('true');
  key(field, 'Escape');
  expect(view.div.querySelector('[role=dialog]')).toBeNull();
  expect(document.activeElement).toBe(opener);
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('names the report of a client once, also of an archived one when reports are asked for', async () => {
  view = mount(<Search />, true);
  await settle();
  act(() => button(view!.div, 'Søk').click());
  await settle();
  const field = view.div.querySelector<HTMLInputElement>('[aria-label="Søk"]')!;
  const hits = (text: string) => {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return [...view!.div.querySelectorAll('[role=option] span')].map((el) => el.textContent);
  };
  expect(hits('rapport daco')).toEqual(['Samla kunderapport · Daco']);
  expect(hits('rapport gasta')).toEqual(['Samla kunderapport · Gasta']);
  expect(hits('gasta')).toEqual(['Gasta']);
});
