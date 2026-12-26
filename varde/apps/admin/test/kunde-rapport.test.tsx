// «Rapport» on the client page (2.24; an editor since 2.43): the sheet that is written in, the findings that are in it
// and those that are not, what is worth a look, and the way out: read through, printed as the server gives it, saved
// when somebody says so, sent by hand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import * as clientApi from '../src/api.js';
import { activateSession, drafts, pauseSession } from '../src/draft-session.js';
import type { FindingRow } from '../src/funnliste-models.js';
import { KundeRapport } from '../src/kunde-rapport.js';
import { RapportLagring } from '../src/rapport-lagring.js';
import { type Report, type ReportItem, sjekk, useReport } from '../src/rapport-models.js';
import { teikn } from '../src/rapport-dokument.js';
import { heil } from '../src/rapport-verktoy.js';
import { Toasts } from '../src/shell.js';
import { eksempel } from './rapport-dok-eksempel.js';
import { funna, item, rad, rapport } from './rapport-felles.js';
import { mount, pending, settle } from './support.js';

describe('what is worth a look before it is sent', () => {
  const ord = (l: string) =>
    ({ kritisk: 'Må følgjast opp', bor: 'Bør rettast', ok: 'I orden' })[l]!;
  it('says when the text still names the level it had', () => {
    const talk = 'I samtalen vart dette vurdert som «Må følgjast opp».';
    expect(sjekk([item(1, { comment: talk })], ord)).toEqual([]);
    expect(sjekk([item(1, { comment: talk, level: 'bor' })], ord)[0]?.text).toBe(
      '«Funn 1» står som «Bør rettast», men teksten seier «Må følgjast opp».',
    );
  });
  const keys = (...items: ReportItem[]) => sjekk(items, ord).map((m) => m.key);
  it('is nothing when every finding has its words and its measure', () => {
    expect(keys(item(1), item(2, { level: 'ok', action: '' }))).toEqual([]);
  });
  it('names a finding without a comment or a measure, one whose source has changed, and one that is gone', () => {
    expect(
      keys(
        item(1, { comment: ' ' }),
        item(2, { action: '' }),
        item(3, { stale: true }),
        item(4, { available: false }),
        item(5, { included: false, comment: '' }),
      ),
    ).toEqual(['borte', 'kommentar', 'tiltak', 'endra']);
  });
  it('says when a theme and a finding are about the same, with the theme first', () => {
    const [m] = sjekk(
      [item(1), item(2, { about: 'tryggleik.f1', kind: 'theme', title: 'Passord' })],
      ord,
    );
    expect(m).toMatchObject({ key: 'likt:tryggleik.f1', items: ['i2', 'i1'] });
    expect(m!.text).toBe('«Passord» og «Funn 1» handlar om det same.');
  });
});

it('an address is written as people write it, and nothing else becomes a link', () => {
  expect(heil('vardahei.no')).toBe('https://vardahei.no');
  expect(heil(' post@vardahei.no ')).toBe('mailto:post@vardahei.no');
  expect(heil('https://a.no/b?c=1')).toBe('https://a.no/b?c=1');
  for (const bad of ['', 'ord', 'javascript:alert(1)', 'data:text/html,x', 'http://a b'])
    expect(heil(bad), bad).toBeNull();
});

it('the printed sheet is the document, with no sign of the editor', () => {
  const box = document.createElement('div');
  box.append(teikn('k1', eksempel()));
  expect(box.querySelector('h2')?.textContent).toBe('IT-status for Daco');
  expect(box.querySelectorAll('.a-funn')).toHaveLength(2);
  expect(box.querySelectorAll('.a-rad')).toHaveLength(2);
  expect(box.textContent).not.toContain('Skriv kva kunden bør vite');
  expect(box.querySelector('[style], [contenteditable]')).toBeNull();
});

let data: Report;
let rows: FindingRow[] = [];
let answer: (url: string, method: string, body: unknown) => Response | Promise<Response> | null;
const sent: { url: string; method: string; body: unknown }[] = [];
let view: ReturnType<typeof mount> | undefined;
let print = vi.fn();
beforeEach(() => {
  activateSession('person');
  vi.spyOn(clientApi, 'reauthenticate').mockImplementation(() => undefined);
  sent.length = 0;
  rows = [];
  answer = () => null;
  print = vi.fn();
  vi.stubGlobal('print', print);
  // Nothing is loaded here: a picture is as ready as it gets.
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      if (method !== 'GET') {
        sent.push({ url: url.replace(/^.*\/clients\/[^/]+/, ''), method, body });
        const own = await answer(url, method, body);
        if (own) return own;
        if (url.endsWith('/export')) {
          const { confirm } = (body ?? {}) as { confirm?: string };
          if (confirm)
            data = {
              ...data,
              report: {
                ...data.report,
                version: 5,
                exported: { by: 'Kari', at: '2026-12-10T10:00:00.000Z' },
              },
            };
          return Response.json({ sheet: { doc: data.document.doc }, mark: data.report.mark });
        }
        const field = body as { field?: string; value?: unknown };
        if (field?.field === 'read')
          data = {
            ...data,
            report: {
              ...data.report,
              read: field.value ? { by: 'Kari', at: '2026-12-10T10:00:00.000Z' } : null,
            },
          };
        return Response.json({ value: null });
      }
      if (url === '/api/admin/sprak') return Response.json({});
      if (url.includes('/findings')) return Response.json(funna(rows));
      return Response.json(data);
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  pauseSession();
});
async function open() {
  view = mount(
    <Toasts>
      <KundeRapport client={data.client.id} innsikt="/admin/clients/x/funn" />
    </Toasts>,
    true,
  );
  for (let i = 0; i < 3; i++) await settle();
  return view.div;
}
const knapp = (div: HTMLElement, name: string) =>
  [...div.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  )!;
const press = async (b: HTMLElement) => {
  act(() => b.click());
  for (let i = 0; i < 3; i++) await settle();
};
const ark = (div: HTMLElement) => div.querySelector<HTMLElement>('.kr-ark[contenteditable]')!;
const tick = (div: HTMLElement) => div.querySelector<HTMLInputElement>('.klar input')!;

describe('the page', () => {
  it('shows the report to write in, what is in it, and what is not', async () => {
    data = rapport();
    rows = [rad(1, { in_report: true }), rad(7), rad(8, { kind: 'theme', level: 'ok' })];
    const div = await open();
    expect(ark(div).getAttribute('role')).toBe('textbox');
    expect(ark(div).textContent).toContain('IT-status for Daco');
    expect(div.querySelector('#ri-med')?.textContent).toBe('Med i rapporten (2)');
    expect(div.querySelector('#ri-ute')?.textContent).toBe('Ikkje med (1)');
    expect(div.querySelector('.ri-sjekk')?.textContent).toContain(
      'Eitt funn som må følgjast opp, er ikkje med.',
    );
    await press(knapp(div, 'Legg til: Funn 7'));
    expect(sent.at(-1)).toMatchObject({
      url: '/findings/report',
      body: { on: true, mark: { kind: 'finding', ref: { finding: '7' } } },
    });
  });
  it('opens the choices of a finding, and takes it out', async () => {
    data = rapport();
    const div = await open();
    await press(knapp(div, 'Val for: Funn 1'));
    const level = div.querySelector<HTMLSelectElement>('#rp-i1-niva')!;
    expect([...level.options].map((o) => o.textContent)).toEqual([
      'Må følgjast opp',
      'Bør rettast',
      'I orden',
    ]);
    expect(div.querySelector('#rp-i1-tiltak')).toBeNull();
    await press(knapp(div, 'Ta ut av rapporten'));
    expect(sent.at(-1)).toMatchObject({
      url: '/report/items/i1',
      body: { field: 'included', value: false, expect: true },
    });
  });
  it('asks for a measure where there is none, and not to name who said it in a conversation', async () => {
    data = rapport({}, [item(1, { action: '', kind: 'interview', origin: 'samtale' })]);
    const div = await open();
    await press(knapp(div, 'Val for: Funn 1'));
    expect(div.querySelector('#rp-i1-tiltak')).not.toBeNull();
    expect(div.textContent).toContain('skriv ikkje kven som sa det');
  });
  it('has the text of a finding as Varde writes it, and lets nobody be asked: «Angre» is there', async () => {
    data = rapport({}, [item(1, { from: 'eige' }), item(2, { comment: '' })]);
    const div = await open();
    await press(knapp(div, 'Val for: Funn 2'));
    await press(knapp(div, 'Skriv forslag til tekst'));
    expect(sent.at(-1)).toMatchObject({
      url: '/report/items/i2/draft',
      body: { expect: '', whole: false },
    });
    await press(knapp(div, 'Val for: Funn 1'));
    await press(knapp(div, 'Hent opphavleg tekst'));
    expect(sent.at(-1)).toMatchObject({
      url: '/report/items/i1/draft',
      body: { expect: 'Kommentar 1', whole: true },
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.textContent).toContain('Den opphavlege teksten er henta.');
  });
  it('says at the tools that the text can be written in, then what the cursor stands in', async () => {
    data = rapport();
    const div = await open();
    const row = () => div.querySelector('.vt-rad.to')!;
    expect(row().textContent).toContain('Klikk i teksten for å endre han.');
    expect(row().textContent).toContain('Lagra');
    await press(div.querySelectorAll<HTMLButtonElement>('.ri-tekst')[1]!);
    expect(row().getAttribute('aria-label')).toBe('Funn');
    expect(knapp(div, 'Ta funnet ut av rapporten')).toBeDefined();
    const level = div.querySelector<HTMLSelectElement>('#vt-niva')!;
    await act(async () => {
      level.value = 'bor';
      level.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((done) => setTimeout(done, 900));
    });
    expect(sent.at(-1)).toMatchObject({
      url: '/report/items/i2',
      body: { field: 'level', value: 'bor' },
    });
  });
  it('keeps the finding that is open where it is while its level is chosen', async () => {
    data = rapport({}, [item(1), item(2), item(3)]);
    const div = await open();
    const order = () =>
      [...div.querySelectorAll('.ri-rad:not(.ute) .ri-tekst')].map((x) => x.textContent.slice(-6));
    await press(knapp(div, 'Val for: Funn 1'));
    data = {
      ...data,
      items: data.items.map((i) => (i.id === 'i1' ? { ...i, level: 'ok' as const } : i)),
    };
    await act(async () => void (await view!.client.invalidateQueries()));
    for (let i = 0; i < 3; i++) await settle();
    expect(order()).toEqual(['Funn 1', 'Funn 2', 'Funn 3']);
    await press(knapp(div, 'Val for: Funn 1'));
    expect(order()).toEqual(['Funn 2', 'Funn 3', 'Funn 1']);
  });
  it('puts back what was deleted, of a finding or a whole part, only where something is gone', async () => {
    data = rapport();
    data.document = { ...data.document, own: ['tal/boksar'], gone: ['tiltak/no/i1'] };
    const div = await open();
    expect(knapp(div, 'Hent opphavleg tekst: Samandrag')).toBeUndefined();
    await press(knapp(div, 'Hent opphavleg tekst: Nøkkeltal'));
    expect(sent.at(-1)).toMatchObject({
      url: '/report/document/reset',
      body: { keys: ['tal/'], from: 'd1' },
    });
    await press(knapp(div, 'Val for: Funn 2'));
    expect(knapp(div, 'Set inn att det som er sletta')).toBeUndefined();
    await press(knapp(div, 'Val for: Funn 1'));
    await press(knapp(div, 'Set inn att det som er sletta'));
    expect(sent.at(-1)).toMatchObject({ body: { keys: ['tiltak/no/i1'] } });
  });
  it('shows the finding it was opened for, also when the report was read before the page', async () => {
    data = rapport();
    // The page it is opened from has read the report already.
    const Fyrst = () => <p>{useReport(data.client.id).data?.client.name}</p>;
    view = mount(<Fyrst />, true);
    for (let i = 0; i < 3; i++) await settle();
    expect(view.div.textContent).toBe('Daco');
    view.rerender(
      <Toasts>
        <KundeRapport client={data.client.id} innsikt="/admin/clients/x/funn" point="h2" />
      </Toasts>,
    );
    for (let i = 0; i < 3; i++) await settle();
    const { div } = view;
    expect(document.body.textContent).not.toContain('Fann ikkje punktet');
    expect(document.activeElement).toBe(ark(div));
    expect(document.getSelection()?.anchorNode?.textContent).toBe('Ingen testa kopi');
  });
  it('an empty next report has the way back, and is written in all the same', async () => {
    data = rapport({ number: 2 }, []);
    const div = await open();
    expect(div.textContent).toContain('Den nye rapporten er tom.');
    expect(knapp(div, 'Gå tilbake til førre rapport')).toBeDefined();
    expect(ark(div)).not.toBeNull();
  });
});

describe('two reports, one after the other', () => {
  it('a new report is on the sheet as soon as it is started, and is what is written in', async () => {
    data = rapport();
    data.document = { ...data.document, doc: eksempel({ samandrag: 'Den førre rapporten.' }) };
    const div = await open();
    expect(ark(div).textContent).toContain('Den førre rapporten.');
    data = {
      ...data,
      report: { ...data.report, number: 2, rev: 2 },
      document: { ...data.document, hash: 'd2', doc: eksempel({ samandrag: 'Den nye.' }) },
    };
    await act(async () => void (await view!.client.invalidateQueries()));
    for (let i = 0; i < 3; i++) await settle();
    expect(ark(div).textContent).toContain('Den nye.');
    expect(ark(div).textContent).not.toContain('Den førre rapporten.');
  });
  it('a sheet this version cannot draw is not written in', async () => {
    data = rapport();
    data.document = { ...data.document, doc: { type: 'doc', content: [{ type: 'framtid' }] } };
    const div = await open();
    expect(div.textContent).toContain('Rapporten kan ikkje visast i denne utgåva av Varde.');
    expect(ark(div)).toBeNull();
    expect(sent.filter((s) => s.url.endsWith('/document'))).toEqual([]);
  });
});

describe('the way out', () => {
  it('prints what the server gives, once, and counts it as saved only when somebody says so', async () => {
    data = rapport();
    const div = await open();
    await press(knapp(div, 'Lagre som PDF'));
    expect(print).toHaveBeenCalledOnce();
    expect(div.querySelector('.rapport-utskrift')?.textContent).toContain('IT-status for Daco');
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(div.querySelector('.rapport-utskrift')?.textContent).toBe('');
    // Cancelled in the print window: nothing is recorded.
    await press(knapp(div, 'Avbryt'));
    expect(sent.filter((s) => s.url.endsWith('/export')).map((s) => s.body)).toEqual([null]);
    await press(knapp(div, 'Lagre som PDF'));
    await press(knapp(div, 'Eg har lagra PDF-en'));
    expect(sent.at(-1)).toMatchObject({ url: '/report/export', body: { confirm: 'ark-1' } });
    expect(div.querySelector('.klar-sendt')?.textContent).toContain('Versjon 5 · ikkje sendt');
  });
  it('is closed until the report is read through, for the sheet that is shown', async () => {
    data = rapport({ read: null });
    const div = await open();
    expect(knapp(div, 'Lagre som PDF').hasAttribute('disabled')).toBe(true);
    await press(tick(div));
    expect(sent.at(-1)).toMatchObject({
      url: '/report',
      body: { field: 'read', value: true, expect: false, seen: 'ark-1' },
    });
    expect(knapp(div, 'Lagre som PDF').hasAttribute('disabled')).toBe(false);
  });
  it('waits for the tick that is on its way, and makes no PDF of one that is refused', async () => {
    data = rapport({ read: null });
    const div = await open();
    const { wait, release } = pending();
    answer = (_, method) =>
      method === 'PUT'
        ? wait.then(() => Response.json({ message: 'Rapporten er endra.' }, { status: 409 }))
        : null;
    act(() => tick(div).click());
    await settle();
    act(() => knapp(div, 'Lagre som PDF').click());
    await settle();
    expect(sent.some((s) => s.url.endsWith('/export'))).toBe(false);
    release();
    for (let i = 0; i < 4; i++) await settle();
    expect(sent.some((s) => s.url.endsWith('/export'))).toBe(false);
    expect(tick(div).checked).toBe(false);
    expect(document.body.textContent).toContain('Rapporten er endra.');
  });
  it('says how much there is to look at, and stops nobody', async () => {
    data = rapport({ read: null }, [item(1, { comment: '' }), item(2, { action: '' })]);
    const div = await open();
    expect(div.querySelector('.klar')?.textContent).toContain('2 ting er verde å sjå på først.');
    expect(tick(div).disabled).toBe(false);
  });
});

it('keeps rejected text after a session expires, including sync and reload', async () => {
  activateSession('person');
  const redirect = vi.spyOn(clientApi, 'reauthenticate').mockImplementation(() => undefined);
  const key = 'i:field:comment';
  const store = new RapportLagring('offline-test');
  const api = vi.fn(() => Promise.resolve(new Response('{}', { status: 401 })));
  vi.stubGlobal('fetch', api);
  try {
    store.sync({ [key]: 'A' });
    store.set(key, 'B');
    expect(await store.flush()).toBe(false);
    store.sync({ [key]: 'A' });
    expect(store.text(key)).toBe('B');
    expect(store.state).toMatchObject({
      kind: 'error',
      message: 'Logg inn igjen med same konto for å lagre teksten.',
    });
    expect(store.blocked).toBe(true);
    expect(redirect).toHaveBeenCalledOnce();
    expect(drafts.getItem('varde:rapport:offline-test')).toContain('"B"');
    expect(localStorage.getItem('varde:rapport:offline-test')).toBeNull();
    pauseSession();
    activateSession('person');
    api.mockImplementation(() => Promise.resolve(new Response('{}')));
    const reopened = new RapportLagring('offline-test');
    reopened.sync({ [key]: 'A' });
    expect(await reopened.flush()).toBe(true);
    expect(reopened.saved(key)).toBe('B');
    expect(drafts.getItem('varde:rapport:offline-test')).toBeNull();
  } finally {
    redirect.mockRestore();
    activateSession('');
    vi.unstubAllGlobals();
  }
});
