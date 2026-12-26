// The page of a round (2.36): one table instead of cards. Each client has the one thing to do now, in the words of
// «I dag»; the rest is in the panel behind «…». What cannot be undone asks first.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Arbeid } from '../src/arbeid.js';
import { RundePage } from '../src/runde-page.js';
import { Toasts } from '../src/shell.js';
import { button, mount, settle } from './support.js';

const rc = (id: string, name: string, more: object = {}) => ({
  id,
  client_id: `c-${id}`,
  client: { name },
  status: 'open',
  deadline: '2026-12-26',
  invitation_sent_at: null,
  reminder_sent_at: null,
  report_sent_at: null,
  released: false,
  ...more,
});
const answers = (id: string, n: number) => ({
  round_client_id: id,
  responses_total: n,
  last_response_day: n ? '2026-12-20' : null,
  in_progress: { suppressed: true },
  abandoned: { suppressed: true },
  started: { suppressed: true },
  median_duration_s: { suppressed: true },
  stopped: {},
});
let round: Record<string, unknown> & { round_clients: ReturnType<typeof rc>[] };
let sent: { path: string; method: string; body: unknown }[] = [];
let answer: ((path: string) => Promise<void>) | undefined;
let view: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T09:00:00') });
  sent = [];
  answer = undefined;
  round = {
    id: 'r1',
    name: 'Tryggleik desember',
    status: 'open',
    type: 'regular',
    template_version_id: 'v1',
    created_at: '2026-12-01T09:00:00Z',
    opened_at: '2026-12-02T09:00:00Z',
    closed_at: null,
    round_clients: [
      rc('a', 'Dalen Bygg AS', { invitation_sent_at: '2026-12-03T10:00:00Z' }),
      rc('b', 'Hamnelageret AS', { deadline: '2027-01-15' }),
      rc('c', 'Strandkroa', { deadline: '2026-12-21' }),
      rc('d', 'Tindevegen', { deadline: '2027-01-15' }),
      rc('e', 'Vikøyri', { reminder_sent_at: '2026-12-22T10:00:00Z' }),
      rc('f', 'Ny AS', { status: 'draft', deadline: '2027-01-15' }),
      rc('g', 'Sein AS', { status: 'draft', deadline: '2026-12-01' }),
      rc('h', 'Stengd AS', { status: 'closed' }),
    ],
  };
  vi.stubGlobal('confirm', () => true);
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (answer) await answer(path);
    if (method !== 'GET') {
      sent.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : null });
      return new Response('{}');
    }
    const body = path.endsWith('/progress')
      ? {
          clients: [
            ['a', 7],
            ['b', 6],
            ['c', 4],
            ['d', 0],
            ['e', 2],
            ['f', 0],
            ['g', 0],
            ['h', 3],
          ].map(([id, n]) => answers(id as string, n as number)),
        }
      : path.includes('/invitation?')
        ? { languages: ['nn', 'en'], lang: 'nn', text: 'Hei alle!', link: 'https://x.test/r?c=1' }
        : path === '/api/admin/rounds'
          ? [round]
          : path === '/api/admin/clients'
            ? [{ id: 'c-x', name: 'Endå ein', tags: [], archived_at: null }]
            : path === '/api/admin/versions'
              ? [
                  {
                    id: 'v1',
                    label: 'v1',
                    version_no: 1,
                    title: 'IT i kvardagen',
                    template: { key: 't' },
                  },
                ]
              : [];
    return new Response(JSON.stringify(body));
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function show(search = '', tab = 'kundar') {
  window.history.replaceState(null, '', `/admin/rounds/r1/${tab}${search}`);
  view = mount(
    <Toasts>
      <main>
        <Arbeid where="/admin/rounds/r1">
          <RundePage id="r1" tab={tab} rc={undefined} search={search} />
        </Arbeid>
      </main>
    </Toasts>,
    true,
  );
  for (let i = 0; i < 4; i++) await settle();
  return view.div;
}
const press = async (b: Element | null | undefined) => {
  if (!b) throw new Error('missing');
  act(() => (b as HTMLElement).click());
  for (let i = 0; i < 3; i++) await settle();
};
const row = (name: string) =>
  [...view!.div.querySelectorAll<HTMLElement>('.rundetabell-rad')].find((r) =>
    r.textContent.includes(name),
  )!;
const cells = (name: string) =>
  [...row(name).querySelectorAll(':scope > [role=cell]')].map((c) => c.textContent.trim());
const dialog = () => view!.div.querySelector<HTMLElement>('[role="dialog"]');
async function more(name: string) {
  await press(row(name).querySelector('.meny-knapp'));
  await vi.waitFor(async () => {
    await settle();
    expect(dialog()?.querySelector('h2')?.textContent).toBe(name);
  });
  for (let i = 0; i < 2; i++) await settle();
  return dialog()!;
}
const toasts = () => [...view!.div.querySelectorAll('.toast')].map((t) => t.textContent);

describe('the table of an open round', () => {
  it('says how each client stands, and offers the one thing to do now', async () => {
    const div = await show();
    expect([...div.querySelectorAll('[role=columnheader]')].map((h) => h.textContent)).toEqual([
      'Kunde',
      'Svar',
      'Frist',
      'Invitasjon',
      'Kva som kan gjerast',
    ]);
    expect(cells('Dalen Bygg AS')).toEqual([
      'Dalen Bygg AS',
      '7 svar',
      '26. des.',
      'Sendt 3. des.',
      'Påminning…',
    ]);
    // Weeks left and answers coming: nothing to do. Whoever has answered, has got the invitation.
    expect(cells('Hamnelageret AS').slice(2)).toEqual(['15. jan.', 'Sendt', '…']);
    expect(cells('Strandkroa').slice(2)).toEqual(['21. des.', 'Sendt', 'Steng eller flytt…']);
    expect(row('Strandkroa').querySelector('.rt-frist')?.className).toContain('sein');
    expect(cells('Tindevegen').slice(1)).toEqual([
      '0 svar',
      '15. jan.',
      'Ikkje merkt',
      'Invitasjon…',
    ]);
    expect(cells('Vikøyri').at(-1)).toBe('Påminna 22. des.…');
    expect(cells('Ny AS').slice(3)).toEqual(['Ikkje opna', 'Opne for svar…']);
    expect(cells('Sein AS').at(-1)).toBe('Vel ny frist…');
    expect(cells('Stengd AS').slice(2)).toEqual(['Stengd', 'Sendt', '…']);
    // The name leads to the client; nothing on the page is a card any more.
    expect(row('Strandkroa').querySelector('a')?.getAttribute('href')).toBe('/admin/clients/c-c');
    expect(div.querySelector('article')).toBeNull();
  });

  it('comes when the buttons are known: none of them moves in under the pointer', async () => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    answer = (path) => (path.endsWith('/progress') ? held : Promise.resolve());
    const div = await show();
    expect(div.querySelector('.rundetabell')).toBeNull();
    expect(div.textContent).toContain('Hentar kundane og svara …');
    await act(async () => {
      release();
      await held;
    });
    for (let i = 0; i < 3; i++) await settle();
    expect(row('Dalen Bygg AS').textContent).toContain('Påminning');
  });

  it('a count that could not be read is «–», never zero, and offers nothing that builds on it', async () => {
    answer = (path) =>
      path.endsWith('/progress') ? Promise.reject(new Error('Ikkje svar.')) : Promise.resolve();
    const div = await show();
    expect(div.querySelector('[role=alert]')?.textContent).toBe('Ikkje svar.');
    expect(cells('Tindevegen').slice(1)).toEqual(['– svar', '15. jan.', 'Ikkje merkt', '…']);
  });

  it('opens one client, or all that can be, and says so', async () => {
    const div = await show();
    await press(button(row('Ny AS'), 'Opne for svar'));
    expect(sent).toEqual([{ path: '/api/admin/round-clients/f/open', method: 'POST', body: null }]);
    expect(toasts()).toEqual(['Ny AS er open for svar.']);
    // Only one can be opened: no button for all.
    expect(div.textContent).not.toContain('Opne for alle');
    view!.close();
    sent = [];
    round.status = 'draft';
    round.round_clients = [
      rc('f', 'Ny AS', { status: 'draft', deadline: '2027-01-15' }),
      rc('g', 'Sein AS', { status: 'draft', deadline: '2026-12-01' }),
      rc('i', 'Tredje AS', { status: 'draft', deadline: '2027-01-15' }),
    ];
    await show();
    await press(button(view!.div, 'Opne for alle 2'));
    // The one whose day is over waits for a new day.
    expect(sent.map((s) => s.path)).toEqual([
      '/api/admin/round-clients/f/open',
      '/api/admin/round-clients/i/open',
    ]);
  });

  it('marks the client the way here was about, and opens its text when the address asks', async () => {
    // A newer Chrome answers with a promise; handed to React as the way back, it took the page down (23.12).
    const scroll = vi.fn(() => Promise.resolve());
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });
    await show('?vald=d&gjer=invitasjon');
    expect(scroll).toHaveBeenCalled();
    expect([...view!.div.querySelectorAll('[data-vald]')]).toEqual([row('Tindevegen')]);
    await vi.waitFor(async () => {
      await settle();
      expect(dialog()?.querySelector('h2')?.textContent).toBe('Invitasjon til Tindevegen');
    });
    // Asked once: a reload does not ask again.
    expect(window.location.search).toBe('?vald=d');
    view!.close();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    await show('?vald=finst-ikkje');
    expect(view!.div.textContent).toContain('Denne kunden er ikkje med i runden.');
  });
});

describe('one client of the round, behind «…»', () => {
  it('has the marks, the link and its posters', async () => {
    await show();
    const panel = await more('Dalen Bygg AS');
    expect(panel.querySelector('.rk-fakta')?.textContent).toBe(
      'StatusOpen for svarSvar7, siste 20. desemberFrist26. desember',
    );
    expect(panel.querySelector('.sendt-liste')?.textContent).toContain('Sendt 3. desember');
    expect(panel.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(
      'https://x.test/r?c=1',
    );
    expect(
      [...panel.querySelectorAll('a[target=_blank]')].map((a) => a.getAttribute('href')),
    ).toEqual(['/admin/poster/a?lang=nn', '/admin/poster/a?lang=en']);
    // Somebody has answered: the client cannot be taken out.
    expect(panel.textContent).not.toContain('Ta ut av runden');
  });

  it('makes a new link, and takes a client out, only after a question that says what goes', async () => {
    await show();
    let panel = await more('Tindevegen');
    await press(button(panel, 'Lag ny lenkje'));
    expect(sent).toEqual([]);
    expect(panel.textContent).toContain('Den gamle lenkja sluttar å verke');
    await press(button(panel, 'Avbryt'));
    expect(panel.textContent).not.toContain('Den gamle lenkja');
    await press(button(panel, 'Lag ny lenkje'));
    await press(button(panel, 'Lag ny lenkje'));
    expect(sent).toEqual([
      { path: '/api/admin/round-clients/d/reissue', method: 'POST', body: null },
    ]);
    panel = dialog()!;
    await press(button(panel, 'Ta ut av runden'));
    expect(sent).toHaveLength(1);
    await press(button(panel, 'Ta ut av runden'));
    expect(sent[1]).toEqual({ path: '/api/admin/round-clients/d', method: 'DELETE', body: null });
    expect(dialog()).toBeNull();
    expect(toasts()).toEqual(['Tindevegen er teken ut av runden.']);
  });

  it('a text that was typed goes with the link it was typed for', async () => {
    await show();
    const text = () => dialog()!.querySelector('textarea')!;
    await press(button(await more('Tindevegen'), 'Hent invitasjon'));
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, 'value', 'Eigen tekst', text());
      text().dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Back and forth it is kept; with a new link the old text would lead to a page that is shut.
    await press(
      button(dialog()!, 'Lenkja åleine, plakat med QR-kode og resten av kunden i runden'),
    );
    await press(button(dialog()!, 'Hent invitasjon'));
    expect(text().value).toBe('Eigen tekst');
    await press(
      button(dialog()!, 'Lenkja åleine, plakat med QR-kode og resten av kunden i runden'),
    );
    await press(button(dialog()!, 'Lag ny lenkje'));
    await press(button(dialog()!, 'Lag ny lenkje'));
    await press(button(dialog()!, 'Hent invitasjon'));
    expect(text().value).toBe('Hei alle!');
  });

  it('moves a deadline that is not over from the day it is, and closes from the same panel', async () => {
    await show();
    await press(button(await more('Hamnelageret AS'), 'Endre fristen'));
    let panel = dialog()!;
    expect(panel.querySelector('h2')?.textContent).toBe('Frist for Hamnelageret AS');
    expect([...panel.querySelectorAll('.arb-val')].map((v) => v.textContent)).toEqual([
      expect.stringContaining('Flytt til fredag 22. januar 2027'),
      expect.stringContaining('Flytt til fredag 29. januar 2027'),
      expect.stringContaining('Vel ein annan dag'),
      expect.stringContaining('Steng for svar'),
    ]);
    await press(button(panel, 'Flytt fristen'));
    expect(sent).toEqual([
      {
        path: '/api/admin/round-clients/b/deadline',
        method: 'PATCH',
        body: { deadline: '2027-01-22' },
      },
    ]);
    await press(button(await more('Hamnelageret AS'), 'Steng for svar'));
    panel = dialog()!;
    // Chosen, and said what it means; pressed here it is done.
    expect(panel.textContent).toContain('kan ikkje opnast att i denne runden. Dei 6 svara er med');
    expect(sent).toHaveLength(1);
    await press(panel.querySelector('.panel-fot .btn'));
    expect(sent[1]!.path).toBe('/api/admin/round-clients/b/close');
  });

  it('a client that is not opened gets a new day, and is not offered to be closed', async () => {
    await show();
    await press(button(row('Sein AS'), 'Vel ny frist'));
    await vi.waitFor(async () => {
      await settle();
      expect(dialog()?.querySelector('h2')?.textContent).toBe('Frist for Sein AS');
    });
    const panel = dialog()!;
    expect(panel.textContent).toContain('Kunden er ikkje opna for svar enno.');
    expect(panel.querySelectorAll('.arb-val')).toHaveLength(3);
    await press(button(panel, 'Flytt fristen'));
    expect(sent[0]!.body).toEqual({ deadline: '2026-12-26' });
  });
});

describe('the whole round', () => {
  it('ends only when the button is held, after what happens then is said', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-23T09:00:00') });
    const div = await show();
    await press(button(div, 'Avslutt runden'));
    const box = dialog()!;
    expect(box.textContent).toContain('5 kundar er opne for svar. 2 er ikkje opna.');
    expect(box.textContent).toContain('Du kan ikkje opne runden att.');
    const hold = button(box, 'Avslutt runden');
    act(() => hold.click());
    expect(sent).toEqual([]);
    act(() => {
      hold.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
      await Promise.resolve();
    });
    for (let i = 0; i < 3; i++) await settle();
    expect(sent.map((s) => s.path)).toEqual(['/api/admin/rounds/r1/close']);
  });

  it('takes one client more, with its deadline', async () => {
    const div = await show();
    await press(button(div, 'Legg til kunde'));
    const box = dialog()!;
    const write = (el: HTMLElement, value: string) =>
      act(() => {
        Reflect.set(Object.getPrototypeOf(el) as object, 'value', value, el);
        el.dispatchEvent(
          new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
        );
      });
    expect(button(box, 'Legg til kunden').disabled).toBe(true);
    write(box.querySelector('select')!, 'c-x');
    write(box.querySelector('input')!, '2026-12-01');
    expect(box.textContent).toContain('Vel i dag eller seinare.');
    expect(button(box, 'Legg til kunden').disabled).toBe(true);
    write(box.querySelector('input')!, '2027-02-01');
    act(() => {
      box
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    for (let i = 0; i < 3; i++) await settle();
    expect(sent).toEqual([
      {
        path: '/api/admin/rounds/r1/clients',
        method: 'POST',
        body: { client_id: 'c-x', deadline: '2027-02-01' },
      },
    ]);
    expect(dialog()).toBeNull();
  });

  it('when it is over, each client says how its report stands, and the queue starts at the top', async () => {
    round.status = 'closed';
    round.closed_at = '2026-12-20T09:00:00Z';
    const ready = { status: 'closed', released: true, report_has_results: true };
    round.round_clients = [
      rc('a', 'Dalen Bygg AS', { ...ready, report_sent_at: '2026-12-21T09:00:00Z' }),
      rc('b', 'Hamnelageret AS', ready),
      rc('c', 'Strandkroa', { ...ready, report_has_results: false }),
      rc('d', 'Tindevegen', { status: 'closed' }),
    ];
    const div = await show();
    expect(cells('Dalen Bygg AS').slice(2)).toEqual(['Sendt 21. des.', 'Sjå rapporten…']);
    expect(cells('Hamnelageret AS').slice(2)).toEqual(['Ikkje sendt', 'Les og send…']);
    expect(cells('Strandkroa').slice(2)).toEqual(['For få svar', 'Sjå arket…']);
    expect(cells('Tindevegen').slice(2)).toEqual(['Ingen tal', '…']);
    expect(row('Dalen Bygg AS').querySelector('.rt-gjer a')?.getAttribute('href')).toBe(
      '/admin/rounds/r1/rapportar/a',
    );
    expect(button(div, 'Les og send rapporten').className).toContain('primary');
    // A client with no answers cannot leave a round that is over: the server says no.
    expect((await more('Tindevegen')).textContent).not.toContain('Ta ut av runden');
    // It has ended: nobody more, and nothing to end.
    expect(div.textContent).not.toContain('Legg til kunde');
    expect(div.textContent).not.toContain('Avslutt runden');
  });
});
