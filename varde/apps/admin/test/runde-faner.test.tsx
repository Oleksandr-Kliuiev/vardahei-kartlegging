// The client chosen on «Resultat» stands in the address and follows to «Rapportar» and back (the
// tester pass, 09.12): the filter was lost on every change of tab and on a reload.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RundePage } from '../src/runde-page.js';
import { button, mount, settle } from './support.js';

const rc = (n: number, released: boolean) => ({
  id: `rc-${n}`,
  client_id: `c-${n}`,
  client: { name: `Kunde ${n}` },
  status: 'closed',
  deadline: null,
  released,
});
const rounds = [
  {
    id: 'r1',
    name: 'Haust',
    status: 'closed',
    type: 'regular',
    template_version_id: null,
    round_clients: [rc(1, true), rc(2, true), rc(3, false)],
    created_at: '2026-12-01T12:00:00Z',
  },
];
const dashboard = {
  template: 'ki',
  mode: 'none',
  source: 'released',
  roles: [],
  suppression_note: '',
  findings: [],
  zones: null,
  key_questions: [],
  questions: [],
  ki: null,
};
let reads: string[] = [];
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  reads = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      reads.push(url);
      // The report itself is not what this test reads.
      if (url.endsWith('/report'))
        return Promise.resolve(new Response(JSON.stringify({ message: 'Ikkje her.' }), { status: 404 }));
      const body =
        url === '/api/admin/rounds'
          ? rounds
          : url.endsWith('/progress')
            ? { clients: [] }
            : url.startsWith('/api/admin/dashboard?')
              ? dashboard
              : url.includes('/quotes')
                ? { quotes: [] }
                : url.includes('/leader-answers')
                  ? { questions: [], findings: [], columns: [], rows: [], table: [] }
                  : [];
      return Promise.resolve(new Response(JSON.stringify(body)));
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});
const tab = (name: string) =>
  [...view!.div.querySelectorAll<HTMLAnchorElement>('nav.faner a')]
    .find((a) => a.textContent === name)!
    .getAttribute('href');

it('«Resultat» reads the client from the address and hands it to «Rapportar»', async () => {
  window.history.pushState({}, '', '/admin/rounds/r1/resultat?kunde=rc-2');
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=rc-2" />, true);
  await settle();
  const select = view.div.querySelector<HTMLSelectElement>('#dashboard-client')!;
  expect(select.value).toBe('c-2');
  expect(reads.some((u) => u.startsWith('/api/admin/dashboard?') && u.includes('client=c-2'))).toBe(
    true,
  );
  expect(tab('Rapportar')).toBe('/admin/rounds/r1/rapportar/rc-2');
  expect(tab('Resultat')).toBe('/admin/rounds/r1/resultat?kunde=rc-2');
  expect(view.div.querySelector('nav.faner a[aria-current="page"]')!.textContent).toBe('Resultat');
  // Choosing another client changes the address without a new step in the history.
  const steps = window.history.length;
  act(() => {
    select.value = 'c-1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(window.location.search).toBe('?kunde=rc-1');
  expect(window.history.length).toBe(steps);
  act(() => {
    select.value = '';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(window.location.pathname + window.location.search).toBe('/admin/rounds/r1/resultat');
});

it('a client without a published report, or one not in the round, never reaches «Rapportar»', async () => {
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=rc-3" />, true);
  await settle();
  expect(view.div.querySelector<HTMLSelectElement>('#dashboard-client')!.value).toBe('c-3');
  expect(tab('Rapportar')).toBe('/admin/rounds/r1/rapportar?vald=rc-3');
  view.close();
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=nope" />, true);
  await settle();
  expect(view.div.querySelector<HTMLSelectElement>('#dashboard-client')!.value).toBe('');
  expect(tab('Resultat')).toBe('/admin/rounds/r1/resultat');
  expect(view.div.textContent).toContain('Denne kunden er ikkje med');
});

it('«Rapportar» hands its client back to «Resultat»', async () => {
  view = mount(<RundePage id="r1" tab="rapportar" rc="rc-1" search="" />, true);
  await settle();
  expect(tab('Resultat')).toBe('/admin/rounds/r1/resultat?kunde=rc-1');
  expect(tab('Rapportar')).toBe('/admin/rounds/r1/rapportar/rc-1');
  expect(tab('Utsending')).toBe('/admin/rounds/r1/utsending?vald=rc-1');
});

it('«Utsending» shows a client when its buttons are known: none comes in under the pointer', async () => {
  // Also the list of clients may be the last to answer: the form for one more stands above «Avslutt».
  for (const last of ['/api/admin/rounds/r1/progress', '/api/admin/clients']) {
    const open = [{ ...rounds[0]!, status: 'open', round_clients: [{ ...rc(1, false), status: 'open' }] }];
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === last) await held;
        const body =
          url === '/api/admin/rounds'
            ? open
            : url.endsWith('/progress')
              ? { clients: [{ round_client_id: 'rc-1', responses_total: 0 }] }
              : url === '/api/admin/clients'
                ? [{ id: 'c-9', name: 'Kunde 9' }]
                : [];
        return new Response(JSON.stringify(body));
      }),
    );
    view = mount(<RundePage id="r1" tab="utsending" rc={undefined} search="" />, true);
    await settle();
    const section = () => view!.div.querySelector('[aria-label="Kundar i runden"]')!;
    const names = () => [...section().querySelectorAll('button')].map((b) => b.textContent);
    expect(section().textContent).toBe('Hentar kundane og svara …');
    expect(names()).toEqual([]);
    await act(async () => {
      answer();
      await held;
    });
    await settle();
    expect(names()).toEqual(
      expect.arrayContaining(['Ny lenkje', 'Ta ut av runden', 'Legg til kunde', 'Avslutt heile runden']),
    );
    view.close();
    view = undefined;
  }
});

it('the first «Opne» of a round leaves what is typed in the other cards', async () => {
  const card = (n: number, status: string) => ({ ...rc(n, false), status, deadline: '2099-06-01' });
  let opened = false;
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') opened = true;
      // A draft asks for no answers; once it is open, the first ones are on their way.
      if (url.endsWith('/progress')) await held;
      const clients = [card(1, opened ? 'open' : 'draft'), card(2, 'draft')];
      const body =
        url === '/api/admin/rounds'
          ? [{ ...rounds[0]!, status: opened ? 'open' : 'draft', round_clients: clients }]
          : url.endsWith('/progress')
            ? { clients: [{ round_client_id: 'rc-1', responses_total: 0 }] }
            : [];
      return new Response(JSON.stringify(body));
    }),
  );
  view = mount(<RundePage id="r1" tab="utsending" rc={undefined} search="" />, true);
  await settle();
  const of = (name: string) => view!.div.querySelector<HTMLElement>(`article[aria-label="${name}"]`)!;
  const field = () => of('Kunde 2').querySelector<HTMLInputElement>('input[type=date]')!;
  act(() => {
    const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    own.set!.call(field(), '2099-07-01');
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => button(of('Kunde 1'), 'Opne').click());
  await settle();
  await settle();
  expect(of('Kunde 1').textContent).toContain('Steng for svar');
  expect(of('Kunde 1').textContent).not.toContain('Svar er ikkje tilgjengelege');
  expect(field().value).toBe('2099-07-01');
  await act(async () => {
    answer();
    await held;
  });
  await settle();
  expect(field().value).toBe('2099-07-01');
  expect(of('Kunde 2').textContent).toContain('Ikkje lagra enno.');
});

it('carries the selection through progress, invitations and an unreleased report', async () => {
  for (const tabName of ['framdrift', 'utsending', 'rapportar']) {
    view = mount(<RundePage id="r1" tab={tabName} rc={undefined} search="?vald=rc-3" />, true);
    await settle();
    expect(tab('Resultat')).toBe('/admin/rounds/r1/resultat?kunde=rc-3');
    expect(tab('Framdrift')).toBe('/admin/rounds/r1/framdrift?vald=rc-3');
    view.close();
    view = undefined;
  }
});
