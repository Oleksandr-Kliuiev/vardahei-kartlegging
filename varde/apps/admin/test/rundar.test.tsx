// «Rundar» (2.36): surveys and conversations in one list. A version is named as «Skjema» names it, and reports
// nobody has marked as sent are said on the round's line (the tester pass, 09.12).
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateSession, clearSession } from '../src/draft-session.js';
import { RundarPage } from '../src/rundar-page.js';
import { NewProvider } from '../src/shell.js';
import { button, mount, settle } from './support.js';

const rc = (n: number, more: object) => ({
  id: `rc-${n}`,
  client_id: `c-${n}`,
  client: { name: `Kunde ${n}` },
  status: 'closed',
  deadline: null,
  ...more,
});
const round = (id: string, more: object) => ({
  id,
  name: `Runde ${id}`,
  status: 'closed',
  type: 'regular',
  template_version_id: 'v2',
  created_at: '2026-06-01T12:00:00Z',
  opened_at: '2026-06-02T12:00:00Z',
  closed_at: '2026-06-20T12:00:00Z',
  round_clients: [],
  ...more,
});
const sent = { released: true, report_has_results: true, report_sent_at: '2026-06-21T08:00:00Z' };
const ready = { released: true, report_has_results: true };
const rounds = [
  // Closed half a year ago: two reports still not marked as sent, one sent, one with too few answers.
  round('a', {
    round_clients: [rc(1, ready), rc(2, ready), rc(3, sent), rc(4, { released: true })],
  }),
  round('b', { round_clients: [rc(5, ready)] }),
  // Imported history was never opened in Varde: nothing to send.
  round('c', { opened_at: null, round_clients: [rc(6, ready)] }),
  round('d', { round_clients: [rc(7, sent)] }),
  ...['e', 'f', 'g'].map((id) => round(id, {})),
];
const talks = [
  {
    id: 't1',
    name: 'Nøkkelpersonar',
    status: 'open',
    created_at: '2026-11-10T08:00:00Z',
    guide: { id: 'g1', label: 'v1', title: 'Samtaleguide' },
    counts: { planned: 1, in_progress: 1, done: 2, total: 4 },
  },
];
const answers = (url: string) =>
  url === '/api/admin/rounds'
    ? rounds
    : url === '/api/admin/versions'
      ? versions
      : url === '/api/admin/interview-rounds'
        ? talks
        : [];
const versions = [
  { id: 'v2', label: '2026-10-13', version_no: 2, template: { key: 'tryggleik' } },
  { id: 'v1', label: 'runde1-forms-2026-01', version_no: 1, template: { key: 'tryggleik' } },
];
let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});
const serve = (reply: (url: string) => unknown = answers) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(reply(url))))),
  );
// Wait for both the rounds and their independently loaded version labels.
async function showRounds() {
  const mounted = mount(<RundarPage />, true);
  view = mounted;
  await vi.waitFor(async () => {
    await settle();
    expect(mounted.div.querySelector('.rundar')?.textContent).toContain('IT-tryggleik · v2');
  });
  return mounted;
}

it('says which closed rounds have reports not marked as sent, and names the version «v2»', async () => {
  serve();
  view = await showRounds();
  const rows = [...view.div.querySelectorAll('.rad-lenkje')].map((row) => [
    row.querySelector('b')?.textContent,
    row.querySelector('[data-usende]')?.textContent ?? '',
  ]);
  expect(rows).toEqual([
    ['Nøkkelpersonar', ''],
    ['Runde a', '2 rapportar er ikkje sende'],
    ['Runde b', '1 rapport er ikkje send'],
    ...['c', 'd', 'e', 'f', 'g'].map((id) => [`Runde ${id}`, '']),
  ]);
});

it('has both kinds, open first, and the filter in the address', async () => {
  serve();
  view = await showRounds();
  const list = () =>
    [...view!.div.querySelectorAll('section')].map((g) => [
      g.querySelector('h2')?.textContent,
      g.querySelectorAll('li').length,
    ]);
  expect(list()).toEqual([
    ['Opne 1', 1],
    ['Avslutta 7', 7],
  ]);
  const talk = view.div.querySelector<HTMLAnchorElement>('.rad-lenkje')!;
  expect(talk.getAttribute('href')).toBe('/admin/samtalar/runde/t1');
  expect(talk.querySelector('small')?.textContent).toBe(
    'Samtalar · 4 kundar · 2 av 4 fullførte · 1 pågår',
  );
  act(() => button(view!.div, 'Samtalar').click());
  expect(window.location.search).toBe('?slag=samtalar');
  view.close();
  view = mount(<RundarPage />, true);
  await settle();
  expect(list()).toEqual([['Opne 1', 1]]);
  // No guide is published: said where a conversation is asked for, with the way to make one.
  expect(view.div.textContent).toContain('ingen er publisert enno');
  view.close();
  window.history.replaceState(null, '', '/admin/rounds?slag=undersokingar');
  view = mount(<RundarPage />, true);
  await settle();
  expect(list()).toEqual([['Avslutta 7', 7]]);
});

it('asks which kind of round, unless the filter has said it', async () => {
  serve();
  const make = vi.fn();
  view = mount(
    <NewProvider value={make}>
      <RundarPage />
    </NewProvider>,
    true,
  );
  await settle();
  act(() => button(view!.div, 'Ny runde').click());
  expect(make).toHaveBeenCalledWith('runde');
  view.close();
  window.history.replaceState(null, '', '/admin/rounds?slag=undersokingar');
  view = mount(<RundarPage />, true);
  await settle();
  act(() => button(view!.div, 'Ny runde').click());
  await settle();
  expect(view.div.querySelector('.start-runde form')).not.toBeNull();
});

it('filters by round, survey or client name and restores all rounds on clear', async () => {
  serve();
  view = await showRounds();
  const input = view.div.querySelector<HTMLInputElement>('input[type="search"]')!;
  const search = (text: string) => {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return [...view!.div.querySelectorAll('.rad-hovud b')].map((el) => el.textContent);
  };
  expect(search(' KUNDE 5 ')).toEqual(['Runde b']);
  expect(search('Runde C')).toEqual(['Runde c']);
  expect(search('tryggleik')).toHaveLength(7);
  expect(search('ingen treff')).toEqual([]);
  expect(search('')).toHaveLength(8);
});

describe('the wizard from «Ny runde» and from the workshop', () => {
  const wizard = () => view!.div.querySelector<HTMLFormElement>('.start-runde form');
  const field = (name: string) =>
    wizard()!.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
  const write = (name: string, value: string) =>
    act(() => {
      const el = field(name);
      Reflect.set(Object.getPrototypeOf(el) as object, 'value', value, el);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  let wait: Promise<void> | null;
  async function visit(address: string) {
    view?.close();
    window.history.replaceState(null, '', address);
    view = mount(<RundarPage />, true);
    await settle();
  }
  beforeEach(() => {
    wait = null;
    activateSession('synthetic-person');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/admin/versions' && wait) await wait;
        return new Response(JSON.stringify(url === '/api/admin/versions' ? versions : []));
      }),
    );
  });
  afterEach(() => {
    clearSession('synthetic-person');
    window.history.replaceState(null, '', '/');
  });

  it('stays up while the versions are fetched again', async () => {
    await visit('/admin/rounds?ny=v2');
    write('name', 'Haust');
    const first = wizard();
    let release!: () => void;
    wait = new Promise((r) => (release = r));
    act(() => void view!.client.invalidateQueries({ queryKey: ['versions'] }));
    await settle();
    expect(wizard()).toBe(first);
    expect(field('name').value).toBe('Haust');
    release();
    await settle();
    expect(wizard()).toBe(first);
  });

  it('starts the version asked for, also over a draft begun for another one', async () => {
    await visit('/admin/rounds?ny=1');
    write('name', 'Vår med v1');
    write('version', 'v1');
    await visit('/admin/rounds?ny=v2');
    expect(field('version').value).toBe('v2');
    expect(field('name').value).toBe('');
    // A name without a version says nothing about another survey.
    write('version', '');
    write('name', 'Haust');
    await visit('/admin/rounds?ny=v2');
    expect([field('version').value, field('name').value]).toEqual(['v2', 'Haust']);
  });

  it('«Avbryt» takes the request out of the address, so the search can ask again', async () => {
    await visit('/admin/rounds?ny=1');
    act(() => button(view!.div, 'Avbryt').click());
    expect(wizard()).toBeNull();
    expect(window.location.pathname + window.location.search).toBe('/admin/rounds');
  });
});
