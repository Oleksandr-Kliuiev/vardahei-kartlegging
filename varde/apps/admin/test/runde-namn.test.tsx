// A round's name can be corrected on its own page (01.12): five rounds of one survey were all called
// «Tilsettundersøkelse». The pencil opens a form that says the client reads the name in the report.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RundePage } from '../src/runde-page.js';
import { button, mount, settle } from './support.js';

let rounds: {
  id: string;
  name: string;
  status: string;
  type: string;
  template_version_id: null;
  round_clients: never[];
  created_at: string;
}[];
let sent: { url: string; method: string; body: unknown }[];
let refuse = false;
let view: ReturnType<typeof mount> | undefined;
const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  rounds = [
    {
      id: 'r1',
      name: 'Tilsettundersøkelse',
      status: 'draft',
      type: 'regular',
      template_version_id: null,
      round_clients: [],
      created_at: '2026-12-01T12:00:00Z',
    },
  ];
  sent = [];
  refuse = false;
  window.history.pushState({}, '', '/admin/rounds/r1');
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        const body = init?.body ? (JSON.parse(init.body as string) as { name: string }) : null;
        sent.push({ url, method, body });
        if (refuse) return res({ message: 'Runden finst ikkje.' }, 404);
        rounds = rounds.map((r) => (r.id === 'r1' ? { ...r, name: body!.name } : r));
        return res({ id: 'r1', name: body!.name });
      }
      if (url === '/api/admin/rounds') return res(rounds);
      return res([]);
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});

const typeInto = (field: HTMLInputElement, text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
async function openForm() {
  view = mount(<RundePage id="r1" tab="utsending" rc={undefined} search="" />, true);
  await settle();
  const pencil = view.div.querySelector<HTMLButtonElement>(
    'button[aria-label="Endre namn på Tilsettundersøkelse"]',
  )!;
  expect(pencil).not.toBeNull();
  act(() => pencil.click());
  return view.div;
}

it('renames the round from its page and shows the new name', async () => {
  const div = await openForm();
  const field = div.querySelector<HTMLInputElement>('form.runde-namnskjema input')!;
  expect(field.value).toBe('Tilsettundersøkelse');
  expect(div.textContent).toContain('Kunden ser namnet i rapporten.');
  // The same name, or none, saves nothing.
  expect(button(div, 'Lagre namnet').disabled).toBe(true);
  typeInto(field, '   ');
  expect(button(div, 'Lagre namnet').disabled).toBe(true);
  typeInto(field, ' Tilsettundersøking – Stryn Hotel ');
  act(() => button(div, 'Lagre namnet').click());
  await settle();
  expect(sent).toEqual([
    {
      url: '/api/admin/rounds/r1/name',
      method: 'PUT',
      body: { name: 'Tilsettundersøking – Stryn Hotel' },
    },
  ]);
  expect(div.querySelector('form.runde-namnskjema')).toBeNull();
  expect(div.querySelector('h1')?.textContent).toBe('Tilsettundersøking – Stryn Hotel');
});

it('keeps the form and says why when the server refuses', async () => {
  refuse = true;
  const div = await openForm();
  typeInto(div.querySelector<HTMLInputElement>('form.runde-namnskjema input')!, 'Nytt');
  act(() => button(div, 'Lagre namnet').click());
  await settle();
  expect(div.querySelector('form.runde-namnskjema [role="alert"]')?.textContent).toContain(
    'Runden finst ikkje.',
  );
});

it('Avbryt and Escape leave the name as it was', async () => {
  const div = await openForm();
  act(() => button(div, 'Avbryt').click());
  expect(div.querySelector('form.runde-namnskjema')).toBeNull();
  act(() =>
    div
      .querySelector<HTMLButtonElement>('button[aria-label="Endre namn på Tilsettundersøkelse"]')!
      .click(),
  );
  const form = div.querySelector('form.runde-namnskjema')!;
  act(() => {
    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(div.querySelector('form.runde-namnskjema')).toBeNull();
  expect(sent).toEqual([]);
});
