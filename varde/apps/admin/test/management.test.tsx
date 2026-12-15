import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { LaunchForm } from '../src/launch-form.js';
import { ClientForm } from '../src/clients-form.js';
import { mount, button, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  vi.unstubAllGlobals();
});
function input(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    const prototype: object =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
it('launch selects all/none, uses defaults, submits once and shows invitation links only after launch', async () => {
  const fetcher = vi.fn((url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url.includes('invitation')
            ? { link: 'https://example.invalid/r?c=synthetic', text: 'Invitasjon', lang: 'nn' }
            : { round_client_ids: ['rc'], status: 'open' },
        ),
      ),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  view = mount(
    <LaunchForm
      clients={[{ id: 'c', name: 'Testkunde', slug: 'test', tags: [], archived_at: null }]}
      versions={[{ id: 'v', label: 'v1', template: { key: 'test' } }]}
    />,
    true,
  );
  expect(view.div.textContent).not.toContain('Invitasjonar til den nye runden');
  act(() => button(view!.div, 'Vel alle').click());
  // The fields belong to the pick; a round asks for a deadline and no head count (01.12).
  const felt = (label: string) =>
    [...view!.div.querySelectorAll<HTMLLabelElement>('.kval-meir label')]
      .find((l) => l.textContent?.startsWith(label))!
      .querySelector('input')!;
  expect(view.div.textContent).not.toContain('Tilsette');
  act(() => button(view!.div, 'Vel ingen').click());
  expect(view.div.querySelector('.kval-meir')).toBeNull();
  act(() => button(view!.div, 'Vel alle').click());
  input(view.div.querySelector('[name="name"]')!, 'Ny runde');
  input(felt('Frist for'), '2099-01-01');
  act(() => {
    const version = view!.div.querySelector<HTMLSelectElement>('[name="version"]')!;
    version.value = 'v';
    version.dispatchEvent(new Event('change', { bubbles: true }));
    view!.div.querySelector<HTMLInputElement>('[name="open"]')!.click();
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  const link = () =>
    view!.div.querySelector<HTMLInputElement>('[aria-label="Lenkje til kartlegginga"]');
  await vi.waitFor(async () => {
    await settle();
    expect(link()?.value).toContain('/r?c=');
  });
  const launch = fetcher.mock.calls.find(([url]) => url.endsWith('/launch'));
  expect(launch).toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/admin/rounds/launch',
    expect.objectContaining({
      body: JSON.stringify({
        name: 'Ny runde',
        template_version_id: 'v',
        open: true,
        clients: [{ client_id: 'c', deadline: '2099-01-01' }],
      }),
    }),
  );
});
it('a deadline that has passed is said at its field and the round cannot start', () => {
  vi.stubGlobal('fetch', vi.fn());
  view = mount(
    <LaunchForm
      clients={[{ id: 'c', name: 'Testkunde', slug: 'test', tags: [], archived_at: null }]}
      versions={[{ id: 'v', label: 'v1', template: { key: 'test' } }]}
    />,
    true,
  );
  act(() => button(view!.div, 'Vel alle').click());
  const field = view.div.querySelector<HTMLInputElement>('.kval-meir input')!;
  expect(field.min).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  input(field, '2020-01-01');
  expect(view.div.querySelector('.kval-meir .felt-feil')?.textContent).toBe(
    'Fristen har gått ut. Vel i dag eller seinare.',
  );
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(button(view.div, 'Opprett runden').disabled).toBe(true);
  input(field, '2099-01-01');
  expect(view.div.querySelector('.felt-feil')).toBeNull();
  expect(button(view.div, 'Opprett runden').disabled).toBe(false);
  // The button says what it does (09.12): the round is made, and it starts only when it opens.
  expect(view.div.textContent).toContain('blir oppretta, men ikkje opna');
  act(() => view!.div.querySelector<HTMLInputElement>('[name="open"]')!.click());
  expect(button(view.div, 'Start runden').disabled).toBe(false);
  expect(view.div.textContent).not.toContain('blir oppretta, men ikkje opna');
});
it('one deadline for all goes to every picked client; a client with its own date keeps it', async () => {
  const fetcher = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify({ id: 'r', round_client_ids: [], status: 'draft' })),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  view = mount(
    <LaunchForm
      clients={[
        { id: 'a', name: 'Alfa', slug: 'alfa', tags: [], archived_at: null },
        { id: 'b', name: 'Beta', slug: 'beta', tags: [], archived_at: null },
      ]}
      versions={[{ id: 'v', label: 'v1', template: { key: 'test' } }]}
    />,
    true,
  );
  const common = () => view!.div.querySelector<HTMLInputElement>('[name="common-deadline"]')!;
  const own = () => [...view!.div.querySelectorAll<HTMLInputElement>('.kval-meir input')];
  input(common(), '2099-03-01');
  act(() => button(view!.div, 'Vel alle').click());
  expect(own().map((f) => f.value)).toEqual(['2099-03-01', '2099-03-01']);
  expect(button(view.div, 'Opprett runden').disabled).toBe(false);
  // Beta gets its own date; a new common date moves Alfa only.
  input(own()[1]!, '2099-04-15');
  input(common(), '2099-03-08');
  expect(own().map((f) => f.value)).toEqual(['2099-03-08', '2099-04-15']);
  // A common date that has passed is said once, at its own field.
  input(common(), '2020-01-01');
  expect([...view.div.querySelectorAll('.felt-feil')].map((e) => e.id)).toEqual([
    'frist-alle-hjelp',
  ]);
  expect(button(view.div, 'Opprett runden').disabled).toBe(true);
  input(common(), '2099-03-08');
  input(view.div.querySelector('[name="name"]')!, 'Haust');
  act(() => {
    view!.div.querySelector<HTMLSelectElement>('[name="version"]')!.value = 'v';
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/admin/rounds/launch',
    expect.objectContaining({
      body: JSON.stringify({
        name: 'Haust',
        template_version_id: 'v',
        open: false,
        clients: [
          { client_id: 'a', deadline: '2099-03-08' },
          { client_id: 'b', deadline: '2099-04-15' },
        ],
      }),
    }),
  );
});
it('client edits save the name and tags, and no head count (01.12)', async () => {
  const fetcher = vi.fn(() => Promise.resolve(new Response('{}')));
  vi.stubGlobal('fetch', fetcher);
  view = mount(
    <ClientForm client={{ id: 'c', name: 'Test', slug: 'test', tags: [], archived_at: null }} />,
    true,
  );
  input(view.div.querySelector('[name="name"]')!, 'Endra');
  expect(view.div.querySelector('[name="count"]')).toBeNull();
  act(() => {
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/admin/clients/c',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ name: 'Endra', tags: [] }),
    }),
  );
});

it('an open edit follows what somebody else saves meanwhile, and keeps what is written here', async () => {
  const fetcher = vi.fn(() => Promise.resolve(new Response('{}')));
  vi.stubGlobal('fetch', fetcher);
  const client = { id: 'c', name: 'Test', slug: 'test', tags: ['kommune'], archived_at: null };
  view = mount(<ClientForm client={client} />, true);
  input(view.div.querySelector('[name="name"]')!, 'Test AS');
  view.rerender(<ClientForm client={{ ...client, name: 'Test ASA', tags: ['kommune', 'it'] }} />);
  expect(view.div.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe('Test AS');
  act(() => {
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(fetcher).toHaveBeenCalledWith(
    '/api/admin/clients/c',
    expect.objectContaining({ body: JSON.stringify({ name: 'Test AS', tags: ['kommune', 'it'] }) }),
  );
});
