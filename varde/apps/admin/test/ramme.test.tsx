// The frame of the portal concept (23.12): «Nytt» for a client and without one, the form it opens on the page
// that is on the screen already, «Min profil», and «…» on a client's page.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Meny } from '../src/meny.js';
import { useAskedFor } from '../src/nav.js';
import { clientOf, Nytt, SLAG } from '../src/nytt.js';
import { Profil } from '../src/profil.js';
import { button, mount, settle } from './support.js';

const ID = '11111111-1111-4111-8111-111111111111';
const clients = [
  { id: ID, name: 'Fjordhuset', archived_at: null, tags: [] },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Strandkroa', archived_at: null, tags: [] },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Gamle AS', archived_at: '2026', tags: [] },
];
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(url.endsWith('/clients') ? clients : url.endsWith('/sprak') ? {} : []),
      ),
    ),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
const press = (el: HTMLElement) => act(() => el.click());

it('«Nytt» on a client’s page is for that client, and asks for the client elsewhere', async () => {
  expect(clientOf(`/admin/clients/${ID}/teknisk`)).toBe(ID);
  expect(clientOf('/admin/clients')).toBeNull();
  // Every choice leads somewhere once the client is known.
  expect(SLAG.map((s) => s.to(ID)).filter((to) => !to?.startsWith('/admin/'))).toEqual([]);
  view = mount(<Nytt path={`/admin/clients/${ID}`} onClose={() => undefined} />, true);
  await settle();
  expect(view.div.textContent).toContain('For Fjordhuset.');
  const link = (text: string) =>
    [...view!.div.querySelectorAll('a')].find((a) => a.textContent === text)?.getAttribute('href');
  expect(link('Tiltak')).toBe(`/admin/clients/${ID}/tiltaksplan?ny=1`);
  expect(link('Undersøking')).toBe(`/admin/rounds?ny=1&kundar=${ID}`);
  view.close();
  view = mount(<Nytt path="/admin" onClose={() => undefined} />, true);
  await settle();
  expect(link('Undersøking')).toBe('/admin/rounds?ny=1');
  press(button(view.div, 'Tiltak'));
  expect(view.div.querySelector('h2')?.textContent).toBe('Tiltak: vel kunde');
  // An archived client is not offered.
  expect([...view.div.querySelectorAll('.nytt-kundar a')].map((a) => a.textContent)).toEqual([
    'Fjordhuset',
    'Strandkroa',
  ]);
});

it('a form asked for in the address opens once each time, also on the page that is there already', () => {
  let opened = 0;
  let again: () => void = () => undefined;
  function Page() {
    useAskedFor(() => (opened += 1));
    return null;
  }
  window.history.replaceState(null, '', '/admin/seminars');
  view = mount(<Page />);
  again = () => view!.rerender(<Page />);
  expect(opened).toBe(0);
  for (const times of [1, 2]) {
    window.history.replaceState(null, '', '/admin/seminars?ny=1&vis=alle');
    again();
    again();
    expect(opened).toBe(times);
    // The question is answered, and the rest of the address stays.
    expect(window.location.search).toBe('?vis=alle');
  }
});

it('«Min profil» and «…» open, close on Escape and give the focus back', async () => {
  const out = vi.fn();
  view = mount(
    <>
      <Profil name="Kari Lunde" connected onLogout={out} />
      <Meny label="Meir om kunden">{() => <button type="button">Slett kunden</button>}</Meny>
    </>,
    true,
  );
  await settle();
  const { div } = view;
  // What cannot be undone is not on the page until it is asked for.
  expect(div.textContent).not.toContain('Slett kunden');
  const more = div.querySelector<HTMLButtonElement>('[aria-label="Meir om kunden"]')!;
  press(more);
  expect(div.textContent).toContain('Slett kunden');
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  });
  expect(div.textContent).not.toContain('Slett kunden');
  expect(document.activeElement).toBe(more);
  press(div.querySelector<HTMLButtonElement>('.meg')!);
  expect(div.querySelector('.profil-meny')?.textContent).toContain('Vis vurdering som');
  press(button(div, 'Logg ut'));
  expect(out).toHaveBeenCalledOnce();
});
