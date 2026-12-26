// The search (2.36): what waits can be done from it, whatever page is on the screen. A name that is written opens
// what has the name first: Enter does nothing nobody asked for.
import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Arbeid } from '../src/arbeid.js';
import type { Slag } from '../src/nytt.js';
import { Toasts } from '../src/shell.js';
import { fit, Palette } from '../src/sok.js';
import { button, mount, settle } from './support.js';

const ID = '11111111-1111-4111-8111-111111111111';
const clients = [
  { id: ID, name: 'Dalen Bygg AS', archived_at: null, tags: [] },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Bremuseet i Dalen',
    archived_at: null,
    tags: [],
  },
];
const rc = (id: string, client: number, deadline: string) => ({
  id,
  client_id: clients[client]!.id,
  client: { name: clients[client]!.name },
  status: 'open',
  deadline,
  invitation_sent_at: '2026-12-01T10:00:00Z',
});
const reads: Record<string, unknown> = {
  '/api/admin/clients': clients,
  '/api/admin/rounds': [
    {
      id: 'r1',
      name: 'Tryggleik desember',
      status: 'open',
      template_version_id: 'v1',
      created_at: '2026-12-01T10:00:00Z',
      round_clients: [rc('a', 0, '2026-12-26'), rc('b', 1, '2026-12-26')],
    },
  ],
  '/api/admin/rounds/r1/progress': {
    clients: ['a', 'b'].map((id) => ({
      round_client_id: id,
      responses_total: 4,
      last_response_day: null,
      in_progress: { suppressed: true },
      abandoned: { suppressed: true },
      started: { suppressed: true },
      median_duration_s: { suppressed: true },
      stopped: {},
    })),
  },
  '/api/admin/activities': [
    {
      id: 'o1',
      client: { id: ID, name: 'Dalen Bygg AS' },
      kind: 'anna',
      title: 'Øving på dataangrep',
      template: null,
      every_months: 12,
      next: '2026-12-20',
      next_on: '2026-12-20',
      last_on: null,
      planned_on: null,
      state: 'late',
      version: '1',
    },
  ],
  '/api/admin/plans': { today: '2026-12-23', clients: [] },
  '/api/admin/seminars': { seminars: [], contacts_to_review: 0 },
};
let view: ReturnType<typeof mount> | undefined;
let went: string[] = [];
let made: Slag[] = [];
let sent: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T09:00:00') });
  went = [];
  made = [];
  sent = [];
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') sent.push(`${init.method} ${path}`);
    const body =
      path === `/api/admin/clients/${ID}/activities`
        ? { activities: reads['/api/admin/activities'] }
        : path.includes('/invitation?')
          ? { languages: ['nn'], lang: 'nn', text: 'Hei', link: 'https://x.test' }
          : (reads[path] ?? []);
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Page({ path, quiet }: { path: string; quiet: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Toasts>
      <Arbeid where={path}>
        <main>
          <h1>Rundar</h1>
          <button onClick={() => setOpen(true)}>Søk</button>
        </main>
        <Palette
          open={open}
          path={path}
          quiet={quiet}
          onClose={() => setOpen(false)}
          go={(to) => went.push(to)}
          onMake={(slag) => made.push(slag)}
        />
      </Arbeid>
    </Toasts>
  );
}
async function search(text: string, path = '/admin/rounds', quiet = false) {
  view?.close();
  view = mount(<Page path={path} quiet={quiet} />, true);
  await settle();
  const opener = button(view.div, 'Søk');
  opener.focus();
  act(() => opener.click());
  for (let i = 0; i < 3; i++) await settle();
  const field = view.div.querySelector<HTMLInputElement>('[aria-label="Søk"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return {
    hits: [...view.div.querySelectorAll('[role=option] span')].map((el) => el.textContent),
    enter: async () => {
      act(() => {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      for (let i = 0; i < 4; i++) await settle();
    },
  };
}
const dialog = () => view!.div.querySelector<HTMLElement>('[role=dialog]');

it('before anything is written: what waits, in the order of «I dag»', async () => {
  const { hits } = await search('');
  expect(hits.slice(0, 3)).toEqual([
    'Påminning: Bremuseet i Dalen',
    'Påminning: Dalen Bygg AS',
    'Gjort i dag: Dalen Bygg AS',
  ]);
  expect(hits).toHaveLength(8);
});

it('«påminning» sends a reminder from any page: the panel opens over it, and gives the focus back', async () => {
  const { hits, enter } = await search('påm');
  expect(hits).toEqual(['Påminning: Bremuseet i Dalen', 'Påminning: Dalen Bygg AS']);
  await enter();
  await vi.waitFor(async () => {
    await settle();
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Påminning til Bremuseet i Dalen');
  });
  expect([went, sent]).toEqual([[], []]);
  // The page under the panel is out of reach, not only covered.
  expect(view!.div.querySelector('main')!.inert).toBe(true);
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  await settle();
  expect(dialog()).toBeNull();
  expect(view!.div.querySelector('main')!.inert).toBe(false);
  expect(document.activeElement?.textContent).toBe('Søk');
});

it('a name opens the client; what can be done with it comes after', async () => {
  const { hits, enter } = await search('dalen');
  expect(hits.slice(0, 2)).toEqual(['Dalen Bygg AS', 'Bremuseet i Dalen']);
  expect(hits).toContain('Gjort i dag: Dalen Bygg AS');
  expect(hits).toContain('Funn hos Dalen Bygg AS');
  await enter();
  expect(went).toEqual([`/admin/clients/${ID}`]);
  expect(sent).toEqual([]);
  expect(fit('Gjort i dag: Dalen Bygg AS', ['dalen'])).toBeGreaterThan(
    fit('Dalen Bygg AS', ['dalen']),
  );
});

it('marks something as done, with the way back', async () => {
  const { hits, enter } = await search('gjort');
  expect(hits).toEqual(['Gjort i dag: Dalen Bygg AS']);
  await enter();
  expect(sent).toEqual([`PUT /api/admin/clients/${ID}/activities/o1`]);
  expect(view!.div.querySelector('.toast')?.textContent).toContain(
    'er merkt som gjort i dag.Angre',
  );
});

it('makes something new: for the client on the screen, else it asks for the client', async () => {
  await (await search('nytt tiltak')).enter();
  expect([made.map((s) => s.label), went]).toEqual([['Tiltak'], []]);
  await (await search('nytt tiltak', `/admin/clients/${ID}/funn`)).enter();
  expect(went).toEqual([`/admin/clients/${ID}/tiltaksplan?ny=1`]);
  await (await search('ny runde')).enter();
  expect(went.at(-1)).toBe('/admin/rounds?ny=1');
});

it('finds the places that left the menu by the names they had', async () => {
  expect((await search('samtalar')).hits).toContain('Samtalar');
  expect((await search('sjekk')).hits).toContain('Sjekklister');
  const { hits, enter } = await search('tiltak');
  expect(hits).toEqual(expect.arrayContaining(['Kva som kjem', 'Tiltakskatalog', 'Nytt tiltak']));
  expect((await search('finst ikkje')).hits).toEqual([]);
  expect(view!.div.textContent).toContain('Ingen treff.');
  void enter;
});

it('Enter does nothing nobody asked for: not before a word is written, not when the line is gone', async () => {
  const { hits, enter } = await search('');
  expect(hits.length).toBeGreaterThan(0);
  expect(view!.div.querySelector('[aria-selected=true]')).toBeNull();
  await enter();
  expect([went, made, sent]).toEqual([[], [], []]);
  expect(view!.div.querySelector('.palett')).not.toBeNull();
  // A colleague did it meanwhile: the next line does not slip in under the key.
  const again = await search('gjort');
  expect(again.hits).toEqual(['Gjort i dag: Dalen Bygg AS']);
  act(() => {
    view!.client.setQueryData(['innsikt', 'activities'], []);
    for (const q of view!.client.getQueryCache().getAll())
      if (JSON.stringify(q.state.data ?? '').includes('Øving på dataangrep')) q.setData([]);
  });
  await settle();
  await again.enter();
  expect(sent).toEqual([]);
});

it('a name that is written waits for the clients, and opens the client', async () => {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  const reach = globalThis.fetch;
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/admin/clients') await held;
    return reach(path, init);
  });
  const { hits, enter } = await search('dalen');
  expect(hits).toEqual([]);
  expect(view!.div.querySelector('.palett-tom')?.textContent).toBe('Hentar …');
  // Pressed before they are here, Enter waits for them too.
  await enter();
  expect(went).toEqual([]);
  await act(async () => {
    release();
    await held;
  });
  for (let i = 0; i < 3; i++) await settle();
  expect(went).toEqual([`/admin/clients/${ID}`]);
});

it('at the table of a client it does not show what waits for others before it is asked for', async () => {
  const { hits } = await search('', '/admin/rounds', true);
  expect(hits.join()).not.toMatch(/Dalen|Bremuseet/);
  expect((await search('påm', '/admin/rounds', true)).hits).toHaveLength(2);
});
