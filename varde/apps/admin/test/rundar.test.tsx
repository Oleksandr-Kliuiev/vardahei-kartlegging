// The list of rounds (the tester pass, 09.12): a version is named as «Skjema» names it, and reports
// nobody has marked as sent are said on the round's line, also after «I dag» stops naming them.
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { RundarPage } from '../src/rundar-page.js';
import { mount, settle } from './support.js';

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
];
const versions = [
  { id: 'v2', label: '2026-10-13', version_no: 2, template: { key: 'tryggleik' } },
  { id: 'v1', label: 'runde1-forms-2026-01', version_no: 1, template: { key: 'tryggleik' } },
];
let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
// Wait for both the rounds and their independently loaded version labels.
async function showRounds() {
  const mounted = mount(<RundarPage />, true);
  view = mounted;
  await vi.waitFor(async () => {
    await settle();
    expect(mounted.div.querySelector('.rad-hovud small')?.textContent).toContain(
      'IT-tryggleik · v2',
    );
  });
  return mounted;
}

it('says which closed rounds have reports not marked as sent, and names the version «v2»', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === '/api/admin/rounds' ? rounds : url === '/api/admin/versions' ? versions : [],
          ),
        ),
      ),
    ),
  );
  view = await showRounds();
  const rows = [...view.div.querySelectorAll('.rad-lenkje')].map((row) => [
    row.querySelector('b')?.textContent,
    row.querySelector('[data-usende]')?.textContent ?? '',
  ]);
  expect(rows).toEqual([
    ['Runde a', '2 rapportar ikkje sende'],
    ['Runde b', '1 rapport ikkje send'],
    ['Runde c', ''],
    ['Runde d', ''],
  ]);
});

it('filters by round, survey or client name and restores all rounds on clear', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === '/api/admin/rounds' ? rounds : url === '/api/admin/versions' ? versions : [],
          ),
        ),
      ),
    ),
  );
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
  expect(search('tryggleik')).toHaveLength(4);
  expect(search('ingen treff')).toEqual([]);
  expect(search('')).toHaveLength(4);
});
