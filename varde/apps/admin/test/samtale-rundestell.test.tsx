// One round of conversations (10.11; laid out as a round of surveys since 2.36): «Kundar» (find a client by name,
// filter by state, the one thing to do next, a bin per conversation), and at the top a name that can be corrected,
// more clients, the end of the round and its deletion.
// Closing deletes nothing, opening it again undoes it, and the page has to say so.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SamtaleRundePage } from '../src/samtale-runde-page.js';
import { Toasts } from '../src/shell.js';
import { button, mount, settle } from './support.js';

const counts = { planned: 1, in_progress: 0, done: 0, total: 1 };
const guide = { id: 'g1', label: 'v1', title: 'Kartlegging', question_count: 27 };
const round = (id: string, name: string, status: string) => ({
  id,
  name,
  status,
  created_at: '2026-11-10T08:00:00Z',
  guide: { id: guide.id, label: guide.label, title: guide.title },
  counts,
});
const none = { ivaretatt: 0, forbetring: 0, manglar: 0, ikkje_aktuelt: 0, none: 27 };
const interview = (id: string, name: string, status: string) => ({
  id,
  client: { id: `c-${id}`, name },
  status,
  held_on: status === 'planned' ? null : '2026-11-10',
  interviewees: status === 'planned' ? [] : [{ role: 'dagleg leiar', name: 'Kari' }],
  interviewers: [],
  done_at: status === 'done' ? '2026-11-10T10:00:00Z' : null,
  updated_at: '2026-11-10T08:00:00Z',
  counts:
    status === 'planned' ? none : { ...none, ivaretatt: 9, forbetring: 9, manglar: 9, none: 0 },
  score: status === 'done' ? 50 : null,
});

let rounds: ReturnType<typeof round>[];
let interviews: ReturnType<typeof interview>[];
let sent: { url: string; method: string; body: unknown }[];
let asked: string[];
let view: ReturnType<typeof mount> | undefined;
const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  rounds = [round('r1', 'Kartkegging', 'open'), round('r2', 'Gamal runde', 'closed')];
  interviews = [interview('iv1', 'Autohuset', 'planned')];
  sent = [];
  asked = [];
  window.history.pushState({}, '', '/admin/samtalar/runde/r1');
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') asked.push(url);
      if (method !== 'GET') {
        sent.push({ url, method, body: init?.body ? JSON.parse(init.body as string) : null });
        if (url.endsWith('/name')) {
          const name = (JSON.parse(init!.body as string) as { name: string }).name;
          rounds = rounds.map((r) => (r.id === 'r1' ? { ...r, name } : r));
          return res({ name });
        }
        if (url.endsWith('/close')) {
          rounds = rounds.map((r) => (r.id === 'r1' ? { ...r, status: 'closed' } : r));
          return res({ status: 'closed' }, 201);
        }
        if (method === 'DELETE') {
          rounds = rounds.filter((r) => r.id !== 'r1');
          return res({ id: 'r1' });
        }
        if (url.endsWith('/reopen')) {
          rounds = rounds.map((r) => (r.id === 'r1' ? { ...r, status: 'open' } : r));
          return res({ status: 'open' }, 201);
        }
        return res({}, 201);
      }
      if (url === '/api/admin/interview-rounds') return res(rounds);
      if (url.startsWith('/api/admin/interview-rounds/')) {
        const id = url.split('/').pop()!;
        const r = rounds.find((x) => x.id === id)!;
        return res({ ...r, guide, interviews });
      }
      if (url === '/api/admin/interview-guides') return res([guide]);
      if (url === '/api/admin/clients') return res([{ id: 'c1', name: 'Autohuset', tags: [] }]);
      return res([]);
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});

async function page(tab?: string) {
  view = mount(
    <Toasts>
      <SamtaleRundePage id="r1" tab={tab} search="" />
    </Toasts>,
    true,
  );
  // The page waits for several answers: one `settle()` is too short on a loaded machine.
  await vi.waitFor(async () => {
    await settle();
    expect(view!.div.textContent).not.toContain('Hentar');
  });
  return view.div;
}
const typeInto = (field: HTMLInputElement, text: string) =>
  act(() => {
    // React listens to the value setter, so a plain assignment would not reach it.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const names = (div: HTMLElement) =>
  [...div.querySelectorAll('.sm-rundliste .sm-rundnamn b')].map((b) => b.textContent);
const search = (div: HTMLElement) => div.querySelector('input[type="search"]') as HTMLInputElement;

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
/** A press that lasts: a click on these buttons only says how they work. */
async function hold(b: HTMLElement) {
  act(() => {
    b.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  await act(async () => {
    vi.advanceTimersByTime(1300);
    await Promise.resolve();
  });
  await settle();
}

it('heads the page with the round, not with a chooser', async () => {
  const div = await page();
  expect(div.querySelector('h1')?.textContent).toBe('Kartkegging');
  // The question count comes from the separate list of guides.
  await vi.waitFor(async () => {
    await settle();
    expect(div.querySelector('.sidetittel p')?.textContent).toContain('27 spørsmål');
  });
  const tabs = [...div.querySelectorAll('nav[aria-label="Runden"] a')];
  expect(tabs.map((a) => a.textContent)).toEqual(['Kundar', 'Resultat']);
  expect(tabs[0]!.getAttribute('aria-current')).toBe('page');
});

it('finds a client by name and filters by state, going on first', async () => {
  interviews = [
    interview('iv1', 'Vestre Bygg', 'planned'),
    interview('iv2', 'Søre Tre', 'done'),
    interview('iv3', 'Austre Hotell', 'planned'),
    interview('iv4', 'Nordre Maskin', 'in_progress'),
  ];
  const div = await page();
  expect(names(div)).toEqual(['Nordre Maskin', 'Austre Hotell', 'Vestre Bygg', 'Søre Tre']);
  typeInto(search(div), 'aus');
  expect(names(div)).toEqual(['Austre Hotell']);
  typeInto(search(div), 'xyz');
  expect(div.textContent).toContain('Ingen kundar i runden passar til «xyz».');
  typeInto(search(div), '');
  act(() => button(div, 'Fullførte 1').click());
  expect(names(div)).toEqual(['Søre Tre']);
});

it('opens a finished conversation on its summary and one going on at its questions', async () => {
  interviews = [interview('iv2', 'Søre Tre', 'done'), interview('iv4', 'Nordre', 'in_progress')];
  const div = await page();
  const links = [...div.querySelectorAll('.sm-kunderad-gjer a')];
  expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['Hald fram', '/admin/samtalar/iv4'],
    ['Opne', '/admin/samtalar/iv2/oppsummering'],
  ]);
});

it('invites an open and empty round to add clients, and not a closed one', async () => {
  interviews = [];
  let div = await page();
  expect(div.textContent).toContain('Legg til kundane de skal snakke med.');
  view!.close();
  rounds = [round('r1', 'Tom runde', 'closed')];
  div = await page();
  await vi.waitFor(async () => {
    await settle();
    expect(div.textContent).toContain('Runden er avslutta, så du kan ikkje leggje til fleire.');
  });
  expect([...div.querySelectorAll('button')].some((b) => b.textContent === 'Legg til kundar')).toBe(
    false,
  );
});

it('corrects the name of the round where it stands', async () => {
  const div = await page();
  act(() => div.querySelector<HTMLButtonElement>('button[title="Endre namn"]')!.click());
  const field = div.querySelector<HTMLInputElement>('.runde-namnskjema input')!;
  expect(field.value).toBe('Kartkegging');
  expect(div.textContent).toContain('Kunden ser namnet i referatet.');
  typeInto(field, 'Kartlegging');
  act(() => button(div, 'Lagre namnet').click());
  await settle();
  expect(sent).toEqual([
    { url: '/api/admin/interview-rounds/r1/name', method: 'PUT', body: { name: 'Kartlegging' } },
  ]);
  expect(div.querySelector('h1')?.textContent).toBe('Kartlegging');
});

it('closes the round after saying what is left, stops new conversations and opens it again', async () => {
  const div = await page();
  expect(button(div, 'Start samtale').disabled).toBe(false);
  act(() => button(div, 'Avslutt runden').click());
  expect(dialog().textContent).toContain(
    '1 av 1 samtale er ikkje fullført: 0 i gang, 1 ikkje starta.',
  );
  expect(dialog().textContent).toContain('Du kan opne runden att når som helst.');
  expect(sent).toEqual([]);
  act(() => {
    dialog()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  await settle();
  expect(sent.at(-1)).toMatchObject({
    url: '/api/admin/interview-rounds/r1/close',
    method: 'POST',
  });
  // The round says what it is now, and offers no new conversation and no more clients.
  expect(div.querySelector('.sidetittel .chip')?.textContent).toBe('Avslutta');
  expect(div.textContent).toContain('Runden er avslutta. Du kan ikkje starte nye samtalar');
  expect(button(div, 'Start samtale').disabled).toBe(true);
  expect(div.textContent).not.toContain('Legg til kundar');
  act(() => button(div, 'Opne runden att').click());
  await settle();
  await settle();
  expect(sent.at(-1)).toMatchObject({
    url: '/api/admin/interview-rounds/r1/reopen',
    method: 'POST',
  });
  expect(button(div, 'Start samtale').disabled).toBe(false);
});

/** «…» → «Slett runden». */
function askToDelete(div: HTMLElement) {
  act(() => div.querySelector<HTMLButtonElement>('[aria-label="Meir om runden"]')!.click());
  act(() => button(div, 'Slett runden').click());
  return dialog();
}

it('deletes a round nobody has sat down in by a held press, and goes back to the list', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const box = askToDelete(await page());
  expect(box.textContent).toContain('Ingen har sett seg ned i runden enno');
  asked.length = 0;
  await hold(button(box, 'Slett runden'));
  expect(sent.at(-1)).toMatchObject({ url: '/api/admin/interview-rounds/r1', method: 'DELETE' });
  expect(window.location.pathname + window.location.search).toBe('/admin/rounds?slag=samtalar');
  // Nothing asks the server for the round that is gone on the way back to the list.
  await settle();
  expect(asked).not.toContain('/api/admin/interview-rounds/r1');
  vi.useRealTimers();
});

it('says what goes when a round with written conversations is deleted', async () => {
  rounds = [
    {
      ...round('r1', 'Brukt', 'open'),
      counts: { planned: 1, in_progress: 1, done: 2, total: 4 },
    },
  ];
  const text = askToDelete(await page()).textContent;
  expect(text).toContain('alle dei 4 samtalane i han blir sletta for godt');
  expect(text).toContain('2 fullførte og 1 i gang');
  expect(text).toContain('avslutt runden i staden');
});

it('deletes a planned conversation from its row after one question', async () => {
  interviews = [interview('iv1', 'Vestre Bygg', 'planned'), interview('iv2', 'Søre Tre', 'done')];
  const div = await page();
  const bin = div.querySelector(
    'button[aria-label="Slett samtalen med Vestre Bygg"]',
  ) as HTMLButtonElement;
  act(() => bin.click());
  expect(dialog().textContent).toContain('Slett samtalen med Vestre Bygg?');
  expect(dialog().textContent).toContain('ingenting skrive');
  act(() => button(dialog(), 'Slett samtalen').click());
  await settle();
  expect(sent.at(-1)).toMatchObject({ url: '/api/admin/interviews/iv1', method: 'DELETE' });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it('asks for a held press before a written conversation goes', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  interviews = [interview('iv2', 'Søre Tre', 'done')];
  const div = await page();
  act(() =>
    (
      div.querySelector('button[aria-label="Slett samtalen med Søre Tre"]') as HTMLButtonElement
    ).click(),
  );
  expect(dialog().textContent).toContain('Samtalen er fullført.');
  expect(dialog().textContent).toContain('Det kan ikkje angrast.');
  // A click is not enough.
  act(() => button(dialog(), 'Slett samtalen').click());
  await settle();
  expect(sent).toEqual([]);
  await hold(button(dialog(), 'Slett samtalen'));
  expect(sent.at(-1)).toMatchObject({ url: '/api/admin/interviews/iv2', method: 'DELETE' });
  vi.useRealTimers();
});
