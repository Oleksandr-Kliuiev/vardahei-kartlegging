import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { DashboardRound, thresholdText } from '../src/dashboard-page.js';
import { Findings, KeyQuestions } from '../src/dashboard-aggregate.js';
import { AllAnswersSection, EmployeeSection, QuotesSection } from '../src/dashboard-rows.js';
import type { Dashboard, Employees } from '../src/dashboard-models.js';
import { mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
/** Opens the first folded block, as a click on its heading does. */
function openFold(div: HTMLElement) {
  const details = div.querySelector('details')!;
  act(() => {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
  });
}
afterEach(() => {
  view?.close();
  vi.unstubAllGlobals();
  localStorage.removeItem('varde:sprak');
});
/** The portal's words and the person's choice (Eitt språk): `{}` is «Handling» and «Poeng». */
const sprakFetch = (sprak: object = {}) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(sprak))));
const blank: Dashboard = {
  template: 'ki',
  mode: 'none',
  source: 'released',
  roles: [{ id: 'kontor', label: 'Administrasjon' }],
  suppression_note: 'Roller med færre enn 3 svar er ikkje viste.',
  findings: [],
  zones: null,
  key_questions: [],
  questions: [],
  ki: null,
};
it('separate short labels drive client/role queries; anonymous rounds never request employee rows', async () => {
  const get = vi.fn((path: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          path === '/api/admin/rounds'
            ? [
                {
                  id: 'synthetic',
                  name: 'Syntetisk runde',
                  status: 'closed',
                  round_clients: [{ client_id: 'client', client: { name: 'Syntetisk kunde' } }],
                },
              ]
            : path.startsWith('/api/admin/dashboard?')
              ? blank
              : path.includes('/quotes')
                ? { quotes: [] }
                : path.includes('/leader-answers')
                  ? { questions: [], findings: [], columns: [], rows: [], table: [] }
                  : null,
        ),
      ),
    ),
  );
  vi.stubGlobal('fetch', get);
  // The round is fixed by its page (2.17); client and role filter inside it.
  view = mount(
    <DashboardRound
      round="synthetic"
      clients={[{ client_id: 'client', client: { name: 'Syntetisk kunde' } }]}
    />,
    true,
  );
  await settle();
  await settle();
  const labels = [...view.div.querySelectorAll('label')];
  expect(labels.map((l) => l.textContent)).toEqual(['Kunde', 'Rolle']);
  expect(
    labels.every((l) => !l.querySelector('select') && !!document.getElementById(l.htmlFor)),
  ).toBe(true);
  const select = view.div.querySelector<HTMLSelectElement>('#dashboard-client')!;
  act(() => {
    select.value = 'client';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
  expect(
    get.mock.calls.some(([path]) => path === '/api/admin/dashboard?round=synthetic&client=client'),
  ).toBe(true);
  expect(get.mock.calls.some(([path]) => path.includes('/per-employee'))).toBe(false);
  expect(view.div.textContent).not.toContain('Svar per tilsett');
});
it('hides the role filter when there is no role to filter by (role question hidden)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            path.startsWith('/api/admin/dashboard?')
              ? { ...blank, roles: [] }
              : path.includes('/quotes')
                ? { quotes: [] }
                : [],
          ),
        ),
      ),
    ),
  );
  view = mount(
    <DashboardRound
      round="synthetic"
      clients={[{ client_id: 'client', client: { name: 'Syntetisk kunde' } }]}
    />,
    true,
  );
  await settle();
  await settle();
  expect([...view.div.querySelectorAll('label')].map((l) => l.textContent)).toEqual(['Kunde']);
  expect(view.div.querySelector('#dashboard-role')).toBeNull();
});
it('rings expose accessible shares of high risk while suppressed buckets remain dashes', async () => {
  vi.stubGlobal('fetch', sprakFetch());
  const cell = { suppressed: false as const, n: 4, numerator: 3, denominator: 4, missing: 0 };
  view = mount(
    <KeyQuestions
      questions={[
        {
          id: 'F12',
          label: 'Fullt spørsmål',
          short_label: 'Rapportering',
          type: 'single',
          mean: 1.5,
          critical: 0.75,
          zone: 1,
          n: 4,
          series: [
            {
              key: 'F12',
              label: 'Rapportering',
              n: 4,
              mean: null,
              nps: null,
              buckets: [
                { id: 'nei', label: 'Nei', score: 2, cell },
                { id: 'ja', label: 'Ja', score: 0, cell: { suppressed: true } },
              ],
            },
          ],
        },
      ]}
    />,
    true,
  );
  await settle();
  expect(view.div.querySelector('svg')?.getAttribute('aria-label')).toBe(
    'Rapportering: 75 % av svara har høg risiko',
  );
  expect(view.div.querySelector('svg .midt-under')?.textContent).toBe('høg risiko');
  expect(view.div.querySelectorAll('svg circle')).toHaveLength(2);
  expect(view.div.textContent).toContain('Nei3 · 75 %');
  expect(view.div.textContent).toContain('Ja–');
  // Points of the question beside the word of its zone; no mean of 3.
  expect(view.div.querySelector('.kake p')?.textContent).toBe('Bør rettast50 av 100 · 4 svar');
  expect(view.div.textContent).not.toContain('snitt');
});
it('KI history column and red marked answers use the server model, with no unsafe HTML', async () => {
  const data: Employees = {
    template: 'ki',
    client: 'daco',
    previous_round: { id: 'old', name: 'Førre KI-runde' },
    summary: { matched: 0, better: 0, worse: 0, same: 0 },
    columns: [{ id: 'K19', label: 'Jobbdata i KI' }],
    questions: [{ id: 'K19', label: 'Jobbdata i KI', text: 'Har du lagt jobbdata i KI?' }],
    rows: [
      {
        submission_id: 'synthetic-id',
        replies: [{ text: 'Ja, ofte', free: null, score: null, shown: true }],
        respondent_key: 'ZZTEST',
        role: 'Kontor',
        client: 'daco',
        client_name: 'Daco',
        mean: null,
        zone: null,
        marked: [],
        columns: [{ id: 'K19', label: 'Privat konto', marked: true }],
        previous: { mean: null, zone: null, label: 'Prøvd, usikker', change: 'opp' },
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(data)))),
  );
  const rowsRead = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([path]) => typeof path === 'string' && path.includes('/rows/'));
  view = mount(<EmployeeSection query="round=synthetic" />, true);
  await settle();
  // Folded at first: no rows are read (or logged) until someone opens the block (2.17).
  expect(rowsRead()).toHaveLength(0);
  openFold(view.div);
  await settle();
  expect(rowsRead()).toHaveLength(1);
  expect(view.div.textContent).toContain('Førre runde');
  expect(view.div.querySelector('td.markert')?.textContent).toBe('Privat konto');
  expect(view.div.textContent).toContain('Prøvd, usikker → opp');
});
it('«Alle svar» waits for the reader and shows every answer of every person, free text too', async () => {
  const data: Employees = {
    template: 'tryggleik',
    client: null,
    previous_round: null,
    summary: { matched: 0, better: 0, worse: 0, same: 0 },
    columns: [],
    questions: [
      { id: 'F2', label: 'Rolle', text: 'Kva rolle har du?' },
      { id: 'F12', label: 'Passord', text: 'Brukar du same passord?' },
    ],
    rows: ['AAAAA', 'BBBBB'].map((key, i) => ({
      submission_id: `s${i}`,
      respondent_key: key,
      role: '–',
      client: 'daco',
      client_name: 'Daco',
      mean: null,
      zone: null,
      marked: [],
      columns: [],
      previous: null,
      replies: [
        { text: 'Anna', free: i ? null : '<b>Lager</b>', score: null, shown: true },
        i
          ? { text: null, free: null, score: null, shown: false }
          : { text: 'Ja', free: null, score: 3, shown: true },
      ],
    })),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(data)))),
  );
  view = mount(<AllAnswersSection query="round=synthetic" />, true);
  await settle();
  expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  openFold(view.div);
  await settle();
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  const heads = [...view.div.querySelectorAll('thead th')].map((t) => t.textContent);
  expect(heads).toEqual(['Spørsmål', 'AAAAADaco', 'BBBBBDaco']);
  const rows = [...view.div.querySelectorAll('tbody tr')].map((r) =>
    [...r.children].map((c) => c.textContent),
  );
  expect(rows).toEqual([
    ['Kva rolle har du?', 'Anna«<b>Lager</b>»', 'Anna'],
    ['Brukar du same passord?', 'Ja', '–'],
  ]);
  expect(view.div.querySelector('td.m3')?.textContent).toBe('Ja');
  expect(view.div.querySelector('.alle-svar-tom')?.getAttribute('title')).toBe(
    'Ikkje vist for denne personen',
  );
  expect(view.div.querySelector('b')).toBeNull();
  expect(view.div.textContent).toContain('2 personar har svart.');
});
it('quotes render as plain text and never invent a role omitted by privacy', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            quotes: [
              {
                submission_id: 'synthetic',
                question: 'K15',
                label: 'Oppgåve',
                text: '<script>syntetisk</script>',
                client: 'daco',
                client_name: 'Daco',
              },
            ],
          }),
        ),
      ),
    ),
  );
  view = mount(<QuotesSection query="round=anonymous" showClient />, true);
  await settle();
  expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  openFold(view.div);
  await settle();
  expect(view.div.querySelector('script')).toBeNull();
  expect(view.div.querySelector('blockquote')?.textContent).toBe('<script>syntetisk</script>');
  expect(view.div.querySelector('.kjelde')?.textContent).toBe('Daco');
});

it('a closed round keeps its finding and links to a newer rule version inside the admin', () => {
  const finding = {
    key: 'tryggleik.f8',
    version: 1,
    latest_version: 2,
    n: 12,
    count: 4,
    share: 4 / 12,
    level: 'high' as const,
    text: 'brukar same passord på fleire tenester',
    action: 'Passordhandterar først.',
    severity: 'risk',
    tal: '4 av 12',
  };
  const moved = vi.fn();
  window.addEventListener('popstate', moved);
  vi.stubGlobal('fetch', sprakFetch());
  view = mount(
    <Findings findings={[finding, { ...finding, key: 'tryggleik.f9', latest_version: 1 }]} />,
    true,
  );
  const links = view.div.querySelectorAll<HTMLAnchorElement>('a.nyare-regel');
  expect(links).toHaveLength(1);
  expect(links[0]!.textContent).toBe('Regelen har ein nyare versjon');
  expect(links[0]!.getAttribute('href')).toBe('/admin/surveys/funn?rule=tryggleik.f8');
  act(() => links[0]!.click());
  expect(window.location.pathname + window.location.search).toBe(
    '/admin/surveys/funn?rule=tryggleik.f8',
  );
  expect(moved).toHaveBeenCalledTimes(1);
  window.removeEventListener('popstate', moved);
  window.history.replaceState(null, '', '/');
});

it('names the thresholds of the rules in the words of the set, or points to «Funn-reglar» (16.10)', () => {
  expect(thresholdText({ min_count: 2, medium: 0.15, high: 0.3 })).toBe(
    'Funn rekna ut frå svara: minst 2 personar og minst 15 % av svara. Ein risiko frå 30 % er «Må følgjast opp», under det «Bør rettast».',
  );
  expect(thresholdText({ min_count: 3, medium: 0.125, high: 0.3 }, 'farge')).toBe(
    'Funn rekna ut frå svara: minst 3 personar og minst 12,5 % av svara. Ein risiko frå 30 % er «Raud», under det «Gul».',
  );
  for (const t of [{ min_count: 2, medium: null, high: 0.3 }, undefined])
    expect(thresholdText(t)).toBe(
      'Funn rekna ut frå svara etter tersklane i kvar regel (sjå «Funn-reglar» under Skjema).',
    );
});
