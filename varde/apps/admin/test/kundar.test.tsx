// Wave A: tags on a client, one way of picking clients (search, tags, «Vel alle viste»), and
// «Legg til fleire kundar». What these tests hold is the work with 48 clients, not with three.
import { act } from 'react';
import { afterEach, expect, it, vi, describe } from 'vitest';
import { KundarPage } from '../src/kundar-page.js';
import { framsyn, parseLinje } from '../src/kundar-bolk.js';
import { Kundeval } from '../src/kundeval.js';
import type { Client } from '../src/models.js';
import { todayValue } from '../src/overview.js';
import { Toasts } from '../src/shell.js';
import { mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});

const client = (name: string, tags: string[] = []): Client => ({
  id: name.toLowerCase(),
  name,
  slug: name.toLowerCase(),

  tags,
  archived_at: null,
});
const CLIENTS = [
  client('Daco', ['it']),
  client('Gasta', ['it', 'bio']),
  client('Årdal Transport', ['bio']),
  client('Amla Sag'),
];
const button = (div: HTMLElement, text: string) =>
  [...div.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const names = (div: HTMLElement) =>
  [...div.querySelectorAll('.kval-namn')].map((n) => n.firstChild?.textContent);
/** React keeps its own value tracker; a plain assignment never reaches onChange. */
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    Reflect.set(Object.getPrototypeOf(el) as object, 'value', value, el);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('eitt kundeval', () => {
  function open(onChange = vi.fn()) {
    view = mount(
      <Kundeval clients={CLIENTS} chosen={[]} onChange={onChange} legend="Kundar i runden" />,
    );
    return { div: view.div, onChange };
  }
  it('lists the clients in Norwegian order and says how many are picked', () => {
    const { div } = open();
    expect(names(div)).toEqual(['Amla Sag', 'Daco', 'Gasta', 'Årdal Transport']);
    expect(div.querySelector('legend')?.textContent).toContain('0 valde');
  });
  it('narrows by the search', () => {
    const { div } = open();
    const search = div.querySelector<HTMLInputElement>('input[type="search"]')!;
    type(search, 'ga');
    expect(names(div)).toEqual(['Gasta']);
  });
  it('narrows by a tag, and «Vel alle viste» takes exactly that tag', () => {
    const { div, onChange } = open();
    act(() => button(div, 'it').click());
    expect(names(div)).toEqual(['Daco', 'Gasta']);
    act(() => button(div, 'Vel alle viste (2)').click());
    expect(onChange).toHaveBeenCalledWith(['daco', 'gasta']);
  });
  it('says so when nothing matches, instead of showing an empty box', () => {
    const { div } = open();
    const search = div.querySelector<HTMLInputElement>('input[type="search"]')!;
    type(search, 'finst ikkje');
    expect(div.textContent).toContain('Ingen kundar passar');
  });
});

describe('kundelista', () => {
  const idOf = (name: string, clients: Client[] = CLIENTS) =>
    clients.find((c) => c.name === name)!.id;
  let standing: object[] = [];
  let broken = '';
  function serve(clients = CLIENTS) {
    const [late, soon] = [idOf('Årdal Transport', CLIENTS), idOf('Gasta', CLIENTS)];
    const plan = (id: string, over: object) => ({
      id,
      name: '',
      agreed_on: null,
      next_review_on: null,
      progress: { total: 4, done: 1, open: 3, doing: 0, overdue: 0 },
      pending: [],
      ...over,
    });
    const due = { id: 'm', title: 'Slå på MFA', party: 'vardahei', person: '', status: 'open' };
    const reads: Record<string, unknown> = {
      '/api/admin/clients': clients,
      '/api/admin/clients/work/standing': standing,
      '/api/admin/plans': {
        today: todayValue(),
        clients: [
          plan(late, { pending: [{ ...due, due_on: '2020-01-01' }] }),
          plan(soon, { next_review_on: '2999-01-14' }),
        ],
      },
      '/api/admin/seminars': {
        contacts_to_review: 0,
        seminars: [
          {
            id: 's',
            status: 'planned',
            starts_at: '2999-01-02T08:00:00.000Z',
            clients: [{ id: soon, name: '' }],
          },
        ],
      },
      '/api/admin/cutover/reminder': null,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url === broken
            ? new Response(JSON.stringify({ message: 'Prøv om litt.' }), { status: 500 })
            : new Response(JSON.stringify(url in reads ? reads[url] : [])),
        ),
      ),
    );
  }
  const visit = async (clients?: Client[]) => {
    view?.close();
    serve(clients);
    view = mount(
      <Toasts>
        <KundarPage />
      </Toasts>,
      true,
    );
    for (let i = 0; i < 3; i++) await settle();
    return view.div;
  };
  const list = () => [...view!.div.querySelectorAll('.kt-namn a')].map((a) => a.textContent);
  const row = (name: string) =>
    [...view!.div.querySelectorAll('.kundetabell-rad')]
      .find((r) => r.querySelector('a')?.textContent === name)!
      .querySelectorAll('[role="cell"]');
  afterEach(() => {
    standing = [];
    broken = '';
    window.history.replaceState(null, '');
  });

  it('who needs somebody stands first, with what it is, how the plan goes and what comes next', async () => {
    standing = [{ id: idOf('Gasta'), zone: { zone: 3 }, urgent: 2 }];
    const div = await visit();
    expect(list()).toEqual(['Årdal Transport', 'Amla Sag', 'Daco', 'Gasta']);
    expect([...row('Årdal Transport')].map((c) => c.textContent)).toEqual([
      'Årdal Transportbio',
      'Ikkje vurdert',
      'Slå på MFA',
      '1 av 4',
      'Ikkje avtalt',
    ]);
    expect(row('Årdal Transport')[2]!.querySelector('.sein')).not.toBeNull();
    // The seminar comes before the status meeting.
    expect(row('Gasta')[1]!.textContent).toBe('Må følgjast opp');
    expect(row('Gasta')[4]!.textContent).toBe('2. jan. 2999 Seminar');
    const seg = [...div.querySelectorAll('[aria-label="Vis kundar"] button')];
    expect(seg.map((b) => b.textContent)).toEqual([
      'Alle 4',
      'Treng deg 1',
      'Over tida 1',
      'Alvorleg funn utan tiltak 1',
    ]);
    act(() => (seg[3] as HTMLButtonElement).click());
    expect(list()).toEqual(['Gasta']);
    act(() => (seg[2] as HTMLButtonElement).click());
    expect(list()).toEqual(['Årdal Transport']);
  });

  it('counts what the filter shows, and the tags stand in the rows', async () => {
    const div = await visit();
    const status = () => div.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe('4 kundar');
    expect(row('Daco')[0]!.querySelector('.merkelappar')?.textContent).toBe('it');
    act(() => button(div, 'bio').click());
    expect(status()).toBe('2 av 4 kundar');
    // The one that is late comes first here too.
    expect(list()).toEqual(['Årdal Transport', 'Gasta']);
  });

  it('does not say that all is well before it is known', async () => {
    broken = '/api/admin/clients/work/standing';
    const div = await visit();
    act(() => button(div, 'Alvorleg funn utan tiltak').click());
    expect(div.textContent).not.toContain('Alle alvorlege funn har eit tiltak.');
    expect(div.querySelector('[role="alert"]')?.textContent).toContain('ufullstendig');
    broken = '';
    act(() => button(div, 'Prøv igjen').click());
    for (let i = 0; i < 2; i++) await settle();
    expect(div.querySelector('.tom')?.textContent).toBe('Alle alvorlege funn har eit tiltak.');
  });

  it('nobody on the list is good news, not a failed search', async () => {
    const div = await visit([client('Daco', ['it'])]);
    act(() => button(div, 'Over tida 0').click());
    expect(div.querySelector('.tom')?.textContent).toBe('Ingenting er over tida hos nokon kunde.');
  });

  it('says when something could not be read, and still shows the clients', async () => {
    broken = '/api/admin/plans';
    const div = await visit();
    expect(div.querySelector('[role="alert"]')?.textContent).toContain(
      'Lista kan vere ufullstendig.',
    );
    expect(list()).toHaveLength(4);
    broken = '';
    act(() => button(div, 'Prøv igjen').click());
    for (let i = 0; i < 2; i++) await settle();
    expect(div.querySelector('[role="alert"]')).toBeNull();
    expect(list()[0]).toBe('Årdal Transport');
  });

  it('a remembered filter that points to nothing any more does not empty the list', async () => {
    const archived = { ...client('Kviknes', ['bio']), archived_at: '2026-12-01' };
    await visit([...CLIENTS, archived]);
    act(() => button(view!.div, 'Arkiverte (1)').click());
    act(() => button(view!.div, 'bio').click());
    expect(list()).toEqual(['Kviknes']);
    // Nothing is read about how an archived client stands, so nothing is said of it.
    expect(view!.div.querySelector('.kunde-arkivliste')?.textContent).toBe('Kviknesbio');
    // Back from the client, who is no longer archived and has no tag.
    await visit([client('Daco', ['it'])]);
    expect(list()).toEqual(['Daco']);
    expect(view!.div.querySelector('h2')?.textContent).toBe('Alle kundar');
  });
});

describe('legg til fleire kundar', () => {
  it('reads a name and tags from one line; a head count of the old form is passed over', () => {
    expect(parseLinje('Daco')).toEqual({ name: 'Daco', tags: [] });
    expect(parseLinje('Daco;IT, BIO')).toEqual({ name: 'Daco', tags: ['it', 'bio'] });
    expect(parseLinje('Daco;25;IT, BIO')).toEqual({ name: 'Daco', tags: ['it', 'bio'] });
    expect(parseLinje('Daco;25')).toEqual({ name: 'Daco', tags: [] });
    expect(parseLinje('  ')).toBeNull();
  });
  it('tells the new ones from those that are clients already, whatever the case', () => {
    const { nye, finst, repeated } = framsyn('Daco\nNy AS;12;BIO\n\ndaco\nGASTA', CLIENTS);
    expect(nye.map((c) => c.name)).toEqual(['Ny AS']);
    expect(nye[0]?.tags).toEqual(['bio']);
    expect(finst).toEqual(['Daco', 'GASTA']);
    expect([...repeated]).toEqual(['daco']);
    const pasted = framsyn('Ny AS;bio\nNY AS;it', CLIENTS);
    expect(pasted.nye).toEqual([{ name: 'Ny AS', tags: ['bio'] }]);
    expect(pasted.finst).toEqual([]);
    expect([...pasted.repeated]).toEqual(['ny as']);
  });
});
