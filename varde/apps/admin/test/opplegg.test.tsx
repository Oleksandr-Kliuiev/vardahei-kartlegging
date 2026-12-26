// «Opplegg» (2.32): what is planned for a client as chosen, never as a whole with parts missing; what is due
// for several clients is one round; a line of the dialog is sent as it is written.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { comingTodos } from '../src/idag-saker.js';
import { KundeTid } from '../src/kunde-tid.js';
import { dueRounds } from '../src/opplegg-kjem.js';
import {
  type ClientActivity,
  type Coming,
  every,
  type Opplegg,
  startRound,
} from '../src/opplegg-models.js';
import { button, mount, settle } from './support.js';

const activity = (over: Partial<ClientActivity>): ClientActivity => ({
  id: 'o1',
  kind: 'runde',
  title: 'Undersøking blant tilsette',
  template: { id: 't', key: 'tryggleik', name: null },
  every_months: 6,
  next_on: null,
  last_on: null,
  paused: false,
  last: '2026-06-20',
  by_hand: false,
  next: '2026-12-20',
  state: 'late',
  note: '',
  version: '2026-12-20T10:00:00.000Z',
  ...over,
});
const coming = (client: string, over: Partial<ClientActivity> = {}): Coming => ({
  ...activity({ id: client, ...over }),
  client: { id: client, name: `Kunde ${client}` },
});
let now: Opplegg;
const sent: { path: string; method: string; body: Record<string, unknown> }[] = [];
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  now = { activities: [], other: [] };
  sent.length = 0;
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      const body = JSON.parse((init.body as string | undefined) ?? '{}') as Record<string, unknown>;
      sent.push({ path, method: init.method, body });
      return Promise.resolve(new Response(JSON.stringify({ added: 1, skipped: 0, version: 'x' })));
    }
    return Promise.resolve(new Response(JSON.stringify(path.endsWith('/activities') ? now : [])));
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const show = async () => {
  view = mount(<KundeTid client="c1" history={<li>Runde 1</li>} />, true);
  await settle();
  return view.div;
};
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('a client with nothing planned lacks nothing, and what was done stands under «I dag»', async () => {
  const div = await show();
  expect(div.textContent).toContain('Ingenting er planlagt');
  const line = [...div.querySelectorAll('ol > li')].map((li) => li.textContent);
  expect(line.slice(-2)).toEqual(['I dag', 'Runde 1']);
  expect(div.textContent).not.toMatch(/\d av \d/);
});

it('adds one of the usual ones and one of its own, each with its interval', async () => {
  const div = await show();
  act(() => button(div, 'Planlegg noko').click());
  const dialog = div.querySelector<HTMLElement>('[role="dialog"]')!;
  const press = () => act(() => [...dialog.querySelectorAll('button')].at(-1)!.click());
  press();
  expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Vel minst éin aktivitet.');
  const field = (label: string) =>
    dialog.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  type(field('Kor mange månader mellom: Undersøking blant tilsette'), '4');
  type(field('Namn: Noko anna'), 'Øving');
  type(field('Kor mange månader mellom: Øving'), 'to');
  press();
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('eit heilt tal');
  type(field('Kor mange månader mellom: Øving'), '');
  press();
  await settle();
  expect(sent).toEqual([
    {
      path: '/api/admin/activities',
      method: 'POST',
      body: {
        clients: ['c1'],
        activities: [
          {
            kind: 'runde',
            title: 'Undersøking blant tilsette',
            every_months: 4,
            next_on: null,
            template: null,
          },
          { kind: 'anna', title: 'Øving', every_months: null, next_on: null, template: null },
        ],
      },
    },
  ]);
});

it('a survey that is due starts a round filled in; something of its own is marked done', async () => {
  now.activities = [
    activity({}),
    activity({ id: 'o2', kind: 'anna', title: 'Øving', template: null, state: 'open', last: null }),
    activity({ id: 'o3', title: 'Ikkje no', state: 'planned' }),
  ];
  const div = await show();
  const link = [...div.querySelectorAll('a')].filter((a) => a.textContent === 'Start runde');
  expect(link).toHaveLength(1);
  const q = new URL(link[0]!.href).searchParams;
  expect([q.get('kundar'), q.get('skjema')]).toEqual(['c1', 'tryggleik']);
  act(() => button(div, 'Gjort i dag').click());
  await settle();
  expect(sent[0]).toMatchObject({
    path: '/api/admin/clients/c1/activities/o2',
    method: 'PUT',
    body: { version: '2026-12-20T10:00:00.000Z', next_on: null },
  });
  expect(sent[0]!.body['last_on']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it('the same survey due for several clients is one round and one line of «I dag»', () => {
  const list = [
    coming('a'),
    coming('b', { next: '2026-12-27', state: 'soon' }),
    coming('c', { next: '2027-06-01', state: 'planned' }),
    coming('d', { template: null }),
    coming('e', {
      kind: 'anna',
      title: 'Øving',
      template: null,
      next: '2026-12-24',
      state: 'soon',
    }),
  ];
  expect(dueRounds(list).map((g) => g.map((a) => a.client.id))).toEqual([['a', 'b'], ['d']]);
  expect(
    comingTodos(list, new Date('2026-12-23T08:00:00Z')).map((t) => [t.who, t.title, t.to]),
  ).toEqual([
    ['2 kundar', 'Tid for undersøking blant tilsette', '/admin?vis=kjem'],
    ['Kunde d', 'Tid for undersøking blant tilsette', '/admin/clients/d'],
    ['Kunde e', 'Øving', '/admin/clients/e'],
  ]);
});

it('says an interval as people do, and names the round by its month', () => {
  expect([null, 1, 6, 12, 24].map(every)).toEqual([
    'Éin gong',
    'Kvar månad',
    'Kvar 6. månad',
    'Kvart år',
    'Kvart 2. år',
  ]);
  const q = new URL(startRound(activity({}), ['a', 'b'], new Date(2027, 2, 1)), 'https://x.test');
  expect(q.searchParams.get('namn')).toBe('Undersøking blant tilsette, mars 2027');
  expect(q.searchParams.get('kundar')).toBe('a,b');
});
