import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProgressRound } from '../src/progress-page.js';
import { mount, settle } from './support.js';
import type { Round } from '../src/models.js';

let view: ReturnType<typeof mount>;
afterEach(() => {
  view.close();
  vi.unstubAllGlobals();
});
it('shows the exact common count with no head count or share (01.12), and hides suppressed stop cells', async () => {
  const round: Round = {
    id: 'round',
    name: 'Syntetisk runde',
    status: 'open',
    template_version_id: 'version',
    round_clients: [
      {
        id: 'rc',
        client_id: 'client',
        client: { name: 'Syntetisk kunde' },
        status: 'open',
        deadline: null,
      },
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            class: 'aggregate',
            clients: [
              {
                round_client_id: 'rc',
                responses_total: 4,
                last_response_day: '2026-10-14',
                in_progress: { suppressed: false, value: 3 },
                abandoned: { suppressed: true },
                started: { suppressed: false, value: 9 },
                median_duration_s: { suppressed: false, value: 120 },
                stopped: { '2': { suppressed: true }, '4': { suppressed: false, value: 3 } },
              },
            ],
          }),
        ),
      ),
    ),
  );
  view = mount(<ProgressRound round={round} />, true);
  await settle();
  const cells = [...view.div.querySelectorAll('tbody td')].map((e) => e.textContent);
  expect(cells).toEqual(['4', '3', '–', expect.stringMatching(/^14\. oktober( 2026)?$/), '2 min.']);
  expect(view.div.querySelector('[data-question="2"]')).toBeNull();
  expect(view.div.querySelector('[data-question="4"]')?.textContent).toBe('Spørsmål 4: 3 avbrote');
  expect(view.div.querySelector('progress')).toBeNull();
  act(() => {
    view.client.setQueryData(['progress', 'round'], {
      clients: [
        {
          round_client_id: 'rc',
          responses_total: 4,
          last_response_day: null,
          in_progress: { suppressed: true },
          abandoned: { suppressed: true },
          started: { suppressed: true },
          median_duration_s: { suppressed: true },
          stopped: {},
        },
      ],
    });
  });
  await settle();
  expect(view.div.querySelector('tbody td')?.textContent).toBe('4');
  expect(view.div.querySelector('progress')).toBeNull();
  expect(view.div.querySelector('table')?.textContent).not.toMatch(/tilsette|%|oppslutning/i);
});

const quiet = (id: string, answers: number) => ({
  round_client_id: id,
  responses_total: answers,
  last_response_day: '2026-10-14',
  in_progress: { suppressed: true },
  abandoned: { suppressed: true },
  started: { suppressed: true },
  median_duration_s: { suppressed: false, value: 120 },
  stopped: {},
});
const two = (status: string): Round => ({
  id: 'round',
  name: 'Syntetisk runde',
  status,
  template_version_id: 'version',
  closed_at: status === 'closed' ? '2026-10-20T10:00:00.000Z' : null,
  round_clients: ['a', 'b'].map((id) => ({
    id,
    client_id: `client-${id}`,
    client: { name: id === 'a' ? 'Alfa' : 'Beta' },
    status,
    deadline: '2026-10-19',
  })),
});
const answers = (...clients: object[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ class: 'aggregate', clients })))),
  );
it('a closed round has nothing live: no active sessions, no deadline, no cards about the last day (09.12)', async () => {
  answers(quiet('a', 7), quiet('b', 2));
  view = mount(<ProgressRound round={two('closed')} />, true);
  await settle();
  const text = view.div.textContent ?? '';
  expect(text).not.toMatch(/Svarar no|Aktive|Frist|Kvar stoppar folk|Færre enn 3/);
  expect(text).toMatch(/Avslutta20\. oktober( 2026)?/);
  expect([...view.div.querySelectorAll('thead th')].map((e) => e.textContent)).toEqual([
    'Kunde',
    'Svar',
    'Siste svardag',
    'Median svartid',
  ]);
  expect(view.div.querySelectorAll('.spor-rad > *')).toHaveLength(6);
});
it('an open round says «fewer than 3 sessions» once, not in a card per client (09.12)', async () => {
  answers(quiet('a', 7), {
    ...quiet('b', 2),
    started: { suppressed: false, value: 5 },
    stopped: { '3': { suppressed: false, value: 3 } },
  });
  view = mount(<ProgressRound round={two('open')} />, true);
  await settle();
  expect(view.div.querySelector('[data-stille]')?.textContent).toBe(
    'Færre enn 3 økter siste døgn hos Alfa, så tala blir ikkje viste.',
  );
  expect([...view.div.querySelectorAll('.skjemablokk h3')].map((e) => e.textContent)).toEqual([
    'Beta',
  ]);
  expect(view.div.textContent).toContain('Svarar no');
});
it('the first numbers stand at once, and «–» stands while they are fetched (09.12)', async () => {
  let send: (r: Response) => void = () => undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (send = resolve))),
  );
  view = mount(<ProgressRound round={two('open')} />, true);
  await settle();
  const big = () => [...view.div.querySelectorAll('.talkort .stort')].map((e) => e.textContent);
  expect(big().slice(0, 2)).toEqual(['–', '– ']);
  send(
    new Response(JSON.stringify({ class: 'aggregate', clients: [quiet('a', 78), quiet('b', 0)] })),
  );
  await settle();
  // No frame in between: 78 at once, not a count on its way up from zero.
  expect(big().slice(0, 2)).toEqual(['78', '1 av 2']);
});
