// The client chosen on «Resultat» stands in the address and follows to «Kundar» and back (the tester pass, 09.12):
// the filter was lost on every change of tab and on a reload.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RundePage } from '../src/runde-page.js';
import { mount, settle } from './support.js';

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
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'Ikkje her.' }), { status: 404 }),
        );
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

it('«Resultat» reads the client from the address and hands it to «Kundar»', async () => {
  window.history.pushState({}, '', '/admin/rounds/r1/resultat?kunde=rc-2');
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=rc-2" />, true);
  await settle();
  const select = view.div.querySelector<HTMLSelectElement>('#dashboard-client')!;
  expect(select.value).toBe('c-2');
  expect(reads.some((u) => u.startsWith('/api/admin/dashboard?') && u.includes('client=c-2'))).toBe(
    true,
  );
  expect(tab('Kundar')).toBe('/admin/rounds/r1/kundar?vald=rc-2');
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

it('a client without a published report is kept, and one not in the round is said to be missing', async () => {
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=rc-3" />, true);
  await settle();
  expect(view.div.querySelector<HTMLSelectElement>('#dashboard-client')!.value).toBe('c-3');
  expect(tab('Kundar')).toBe('/admin/rounds/r1/kundar?vald=rc-3');
  view.close();
  view = mount(<RundePage id="r1" tab="resultat" rc={undefined} search="?kunde=nope" />, true);
  await settle();
  expect(view.div.querySelector<HTMLSelectElement>('#dashboard-client')!.value).toBe('');
  expect(tab('Resultat')).toBe('/admin/rounds/r1/resultat');
  expect(view.div.textContent).toContain('Denne kunden er ikkje med');
});

it('the report of one client is a page below the round: it leads back to its line', async () => {
  view = mount(<RundePage id="r1" tab="rapportar" rc="rc-1" search="" />, true);
  await settle();
  expect(view.div.querySelector('h1')?.textContent).toBe('Rapport til Kunde 1');
  const back = view.div.querySelector<HTMLAnchorElement>('.rom-tilbake')!;
  expect([back.textContent, back.getAttribute('href')]).toEqual([
    'Haust',
    '/admin/rounds/r1/kundar?vald=rc-1',
  ]);
  // The others with a report are one choice away; one without is not among them.
  expect(
    [...view.div.querySelectorAll<HTMLOptionElement>('.rapport-kontroll option')].map(
      (o) => o.value,
    ),
  ).toEqual(['rc-1', 'rc-2']);
  view.close();
  view = mount(<RundePage id="r1" tab="rapportar" rc="rc-3" search="" />, true);
  await settle();
  expect(view.div.textContent).toContain('Kunden har ingen publiserte tal i denne runden');
});
