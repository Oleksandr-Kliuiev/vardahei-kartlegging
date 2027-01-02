// «Tiltaksplan» and «Tiltak» (2.31): what is chosen goes to the server as it is chosen, a
// status that has to say something opens the measure, and the lists count what the server sent.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planTodos } from '../src/idag-saker.js';
import { KundeTiltaksplan } from '../src/kunde-tiltaksplan.js';
import { KvaKjem } from '../src/kva-kjem.js';
import { PlanArk } from '../src/tiltaksplan-ark.js';
import type { Plan, PlanAction, PlanOverview, PlanSheet } from '../src/tiltak-models.js';
import { button, mount, pending, settle, i2026 } from './support.js';

i2026();

const counts = { hog: 1, middels: 1, lag: 0 };
const progress = {
  total: 2,
  done: 0,
  doing: 0,
  open: 2,
  accepted: 0,
  dropped: 0,
  overdue: 1,
  all: counts,
  left: counts,
};
const action = (over: Partial<PlanAction>): PlanAction => ({
  id: 'a1',
  title: 'Del nettet i VLAN',
  detail: '',
  reason: 'Eitt flatt nett',
  priority: 'hog',
  area: 'nett',
  party: 'vardahei',
  person: '',
  due_on: '2026-12-01',
  status: 'open',
  outcome: '',
  done_on: null,
  note: '',
  overdue: true,
  origin: 'tech',
  updated_by: null,
  version: '2026-12-20T10:00:00.000Z',
  ...over,
});
const plan: Plan = {
  client: { id: 'c1', name: 'Fjordhuset' },
  plan: { agreed_on: null, agreed_with: '', next_review_on: null, version: null },
  progress,
  checks: null,
  actions: [
    action({}),
    action({ id: 'a2', title: 'Øv på phishing', party: 'kunde', overdue: false, due_on: null }),
  ],
  candidates: ['f1', 'f2'].map((id) => ({
    from: 'tech',
    id,
    source: 'Synfaring',
    title: `Tilråding ${id}`,
    detail: '',
    reason: '',
    priority: 'middels',
    area: 'nett',
    due_on: '2027-03-23',
  })),
};
const overview: PlanOverview = {
  today: '2026-12-23',
  clients: [
    {
      id: 'c1',
      name: 'Fjordhuset',
      agreed_on: null,
      next_review_on: '2026-12-28',
      progress,
      pending: plan.actions,
    },
    {
      id: 'c2',
      name: 'Strandkroa',
      agreed_on: null,
      next_review_on: '2027-06-01',
      progress: { ...progress, overdue: 0 },
      pending: [action({ id: 'b1', title: 'Byt PC', due_on: '2027-01-10', overdue: false })],
    },
  ],
};

const sent: { path: string; method: string; body: unknown }[] = [];
let view: ReturnType<typeof mount> | undefined;
/** A list that is slow to come. */
let wait: Promise<void> | undefined;
beforeEach(() => {
  sent.length = 0;
  wait = undefined;
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      sent.push({
        path,
        method: init.method,
        body: init.body ? JSON.parse(init.body as string) : null,
      });
      return Promise.resolve(new Response(JSON.stringify({ added: 1, version: 'x' })));
    }
    return Promise.resolve(wait).then(
      () =>
        new Response(
          JSON.stringify(
            path === '/api/admin/plans'
              ? overview
              : path === '/api/admin/activities' || path === '/api/admin/clients'
                ? []
                : plan,
          ),
        ),
    );
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const pick = (el: HTMLSelectElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    const proto =
      el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });
const show = async () => {
  view = mount(<KundeTiltaksplan client="c1" />, true);
  await settle();
  return view.div;
};
const status = (div: HTMLElement, title: string) =>
  div.querySelector<HTMLSelectElement>(`select[aria-label="Status: ${title}"]`)!;

describe('the plan of a client', () => {
  it('takes the ticked candidates only', async () => {
    const div = await show();
    act(() => div.querySelector<HTMLInputElement>('.tp-velje input')!.click());
    act(() => button(div, 'Legg til 1').click());
    await settle();
    expect(sent).toEqual([
      {
        path: '/api/admin/clients/c1/plan/fill',
        method: 'POST',
        body: { tech: ['f2'], report: [] },
      },
    ]);
  });
  it('saves «I arbeid» at once, and asks why before a risk is accepted', async () => {
    const div = await show();
    pick(status(div, 'Del nettet i VLAN'), 'doing');
    await settle();
    expect(sent[0]).toMatchObject({
      path: '/api/admin/clients/c1/plan/actions/a1',
      method: 'PUT',
      body: { version: '2026-12-20T10:00:00.000Z', status: 'doing' },
    });
    pick(status(div, 'Del nettet i VLAN'), 'accepted');
    const dialog = div.querySelector<HTMLElement>('[role="dialog"]')!;
    act(() => button(dialog, 'Lagre').click());
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Skriv kvifor');
    expect(sent).toHaveLength(1);
    pick(dialog.querySelector('textarea')!, 'Kunden vil vente.');
    act(() => button(dialog, 'Lagre').click());
    await settle();
    expect(sent[1]?.body).toMatchObject({ status: 'accepted', outcome: 'Kunden vil vente.' });
    expect(div.querySelector('[role="dialog"]')).toBeNull();
  });
  it('keeps the dialog until the list is new, so the next change is not refused as somebody else’s', async () => {
    const div = await show();
    act(() => div.querySelector<HTMLElement>('[aria-label="Endre: Del nettet i VLAN"]')!.click());
    const dialog = () => div.querySelector<HTMLElement>('[role="dialog"]');
    const slow = pending();
    wait = slow.wait;
    act(() => button(dialog()!, 'Lagre').click());
    await settle();
    // Saved, and the list on the screen is still the one from before.
    expect(sent).toHaveLength(1);
    expect(dialog()).not.toBeNull();
    slow.release();
    await settle();
    expect(dialog()).toBeNull();
  });
  it('filters by what is late and by who is to do it, and asks before it deletes', async () => {
    const div = await show();
    const titles = () =>
      [...div.querySelectorAll('.plan-liste .tp-namn')].map((b) => b.textContent);
    expect(titles()).toEqual(['Del nettet i VLAN', 'Øv på phishing']);
    act(() => button(div, 'Over fristen 1').click());
    expect(titles()).toEqual(['Del nettet i VLAN']);
    act(() => button(div, 'Kunden').click());
    expect(titles()).toEqual(['Øv på phishing']);
    // The name opens the measure, and it is taken away from there.
    act(() => div.querySelector<HTMLElement>('[aria-label="Endre: Øv på phishing"]')!.click());
    act(() => button(div, 'Slett').click());
    expect(sent).toEqual([]);
    expect(div.textContent).toContain('Tiltaket blir borte frå planen');
    act(() => button(div, 'Ja, slett tiltaket').click());
    await settle();
    expect(sent[0]).toMatchObject({ method: 'DELETE' });
    expect(sent[0]!.path).toContain('/actions/a2?version=2026-12-20');
  });
});

it('«Kva som kjem» has every measure that waits: one line per client and month, what is late first, no day last', async () => {
  view = mount(<KvaKjem />, true);
  await settle();
  const { div } = view;
  const groups = [...div.querySelectorAll('.idag-gruppe')].map((g) => [
    g.querySelector('h2')!.textContent,
    ...[...g.querySelectorAll('.ting')].map((t) => t.textContent),
  ]);
  const flat = groups.flat().join('\n');
  expect(flat).toContain('Del nettet i VLAN');
  expect(groups[0]!.slice(1).some((t) => t.endsWith('Over tida'))).toBe(true);
  expect(flat).toContain('Byt PC');
  expect(groups.at(-1)![0]).toBe('Utan frist 1');
  expect(groups.at(-1)![1]).toContain('Øv på phishing');
  // Each leads to the plan it belongs to.
  expect(
    [...div.querySelectorAll('.ting-tekst')].every((a) =>
      a.getAttribute('href')!.endsWith('/tiltaksplan'),
    ),
  ).toBe(true);
});

it('«I dag» names a client once for what is late and once for what is due, and a status meeting within a week', () => {
  expect(planTodos(overview).map((t) => [t.nar, t.who, t.title])).toEqual([
    [0, 'Fjordhuset', 'Del nettet i VLAN'],
    [1, 'Fjordhuset', 'Statusmøte måndag 28. desember'],
  ]);
  const [client] = overview.clients;
  const due = (id: string, due_on: string | null) => ({ ...client!.pending[0]!, id, due_on });
  const many = planTodos({
    today: '2026-12-23',
    clients: [
      {
        ...client!,
        next_review_on: null,
        pending: [
          due('a', '2026-12-01'),
          due('b', '2026-12-22'),
          due('c', '2026-12-23'),
          due('d', '2026-12-30'),
          due('e', '2026-12-31'),
          due('f', null),
        ],
      },
    ],
  });
  expect(many.map((t) => [t.title, t.act])).toEqual([
    [
      '2 tiltak over fristen',
      { word: 'Oppdater', job: { type: 'measure', client: client!.id, ids: ['a', 'b'] } },
    ],
    [
      '2 tiltak med frist dei neste sju dagane',
      { word: 'Oppdater', job: { type: 'measure', client: client!.id, ids: ['c', 'd'] } },
    ],
  ]);
});

it('the sheet says why a risk is accepted and what is late, in words', () => {
  const row = {
    id: 'r',
    title: 'Del nettet',
    detail: '',
    reason: '',
    area: 'Nettverk',
    priority: 'hog' as const,
    priority_word: 'Høg',
    who: 'Kunden (Kari)',
    status: 'Ikkje starta',
    due: '1. desember 2026',
    overdue: true,
    done: null,
    outcome: '',
  };
  const sheet: PlanSheet = {
    title: 'Tiltaksplan for Fjordhuset',
    meta: 'Fjordhuset',
    intro: '0 av 2 tiltak er gjennomførte.',
    agreed: null,
    next: null,
    progress,
    checks: null,
    changes: {
      title: 'Dette har endra seg',
      rows: [
        {
          key: 'k',
          what: 'Kontrollpunkt vi har sett på fleire gonger',
          before: '5 av 14 i orden',
          before_when: 'Første gong',
          now: '11 av 14 i orden',
          now_when: 'Sist',
          turn: 'betre',
          word: 'Betre',
        },
      ],
      fixed: { points: ['Gjestenettet er skilt frå nettet'], more: 3 },
      lost: { points: [], more: 0 },
      note: null,
    },
    groups: [
      { key: 'left', title: 'Dette står att', rows: [row] },
      {
        key: 'accepted',
        title: 'Risiko kunden har akseptert',
        rows: [{ ...row, id: 's', overdue: false, outcome: 'Vil vente.' }],
      },
    ],
    footer: ['Vardahei IT', 'Tiltaksplan · Fjordhuset'],
  };
  view = mount(<PlanArk sheet={sheet} />);
  expect(view.div.textContent).toContain('Over fristen');
  expect(view.div.textContent).toContain('Grunngjeving: Vil vente.');
  // What the work has led to stands before what is left, in words and not in a colour alone.
  const change = view.div.querySelector('.ark-endring')!;
  expect(change.textContent).toContain('5 av 14 i orden');
  expect(change.querySelector('.ark-betre')?.textContent).toBe('Betre');
  const said = view.div.textContent;
  expect(said.indexOf('Dette har endra seg')).toBeLessThan(said.indexOf('Dette står att'));
  expect(said).toContain('Hadde avvik, er no i orden');
  expect(said).toContain('og 3 til');
  expect(said).not.toContain('Var i orden, har no avvik');
});
