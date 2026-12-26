// «Rapport» on the client page (2.24): the concept's `aktive`/`teiknKlar` over what the screen shows, the
// builder with a card per highlight grouped by area, the live sheet, a comment typed into an approved
// item making it a draft again at once (the gate closes, the read-through mark goes), «Lagre som PDF»
// enabled only when all is approved and read, the print of the sheet the export returned, and the empty
// state.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import * as clientApi from '../src/api.js';
import { activateSession, drafts, pauseSession } from '../src/draft-session.js';
import { RapportLagring, rapportStore } from '../src/rapport-lagring.js';
import { KundeRapport } from '../src/kunde-rapport.js';
import { RapportArk } from '../src/rapport-ark.js';
import {
  active,
  klar,
  type Report,
  type ReportItem,
  type Section,
  type Shown,
} from '../src/rapport-models.js';
import { setValue } from './samtale-tiltak-support.js';
import { mount, settle } from './support.js';

const C = '11111111-1111-4111-8111-111111111111';
const ALL: Record<Section, boolean> = {
  samandrag: true,
  tal: true,
  endring: true,
  tiltak: true,
  funn: true,
  bra: true,
  uvisst: true,
  vidare: true,
  grunnlag: true,
};

const item = (n: number, over: Partial<ReportItem> = {}): ReportItem => ({
  id: `i${n}`,
  highlight: `h${n}`,
  kind: 'finding',
  origin: 'runde',
  level: 'kritisk',
  included: true,
  available: true,
  area: 'innlogging',
  due: 'no',
  title: `Funn ${n}`,
  title_default: `Funn ${n}`,
  action: `Tiltak ${n}`,
  comment: `Kommentar ${n}`,
  note: '',
  status: 'godkjend',
  stale: false,
  from: 'mal',
  length: 'kort',
  approved: { by: 'Kari', at: '2026-12-08T10:00:00.000Z' },
  ...over,
});
const shown = (i: ReportItem, s = i.status): Shown => ({ ...i, shown: s });

const sheet = (print = false): Report['sheet'] => ({
  title: 'IT-status for Daco',
  meta: `Daco · Desember 2026${print ? '' : ' · Utkast'}`,
  samandrag: 'Rapporten byggjer på kartlegginga.',
  tal: {
    zone: 1,
    zone_label: 'Samla vurdering i kartlegginga',
    zone_word: 'Bør rettast',
    zone_note: '59 av 100 poeng',
    respondents: 14,
    follow: 2,
  },
  tiltak: [{ item: 'i1', due: 'Så snart som mogleg', area: 'Innlogging', action: 'Tiltak 1' }],
  funn: [
    {
      area: 'innlogging',
      title: 'Innlogging og tilgangar',
      blocks: [
        {
          item: 'i1',
          title: 'Funn 1',
          source: 'Kartlegging',
          level: 'kritisk',
          comment: 'Kommentar 1',
          draft: false,
        },
      ],
    },
  ],
  bra: [],
  grunnlag: 'Rapporten byggjer på kartlegginga.',
  footer: ['Vardahei IT', 'Side 1'],
  print,
});

// The save store lives per client for the whole visit: each test reads a report of its own.
let visit = 0;
function report(items: ReportItem[], read = true): Report {
  visit += 1;
  return {
    client: { id: `${C}-${visit}`, name: 'Daco' },
    report: {
      id: 'r1',
      sections: { ...ALL },
      tone: 'kort',
      read: read ? { by: 'Kari', at: '2026-12-08T10:00:00.000Z' } : null,
      mark: 'sett-ark-1',
      exported: null,
      rev: 1,
      number: 1,
      intro: '',
      has: { endring: false, uvisst: false },
    },
    items,
    sheet: sheet(),
  };
}

describe('aktive and klar', () => {
  it('counts only included, available items whose section is ticked', () => {
    const items = [
      shown(item(1)),
      shown(item(2, { level: 'ok' })),
      shown(item(3, { included: false })),
      shown(item(4, { available: false })),
    ];
    expect(active(items, ALL).map((h) => h.id)).toEqual(['i1', 'i2']);
    expect(active(items, { ...ALL, bra: false }).map((h) => h.id)).toEqual(['i1']);
    expect(active(items, { ...ALL, funn: false }).map((h) => h.id)).toEqual(['i2']);
  });
  it('is ready only with something in, no empty comment and no draft', () => {
    expect(klar([shown(item(1))], ALL)).toEqual({ count: 1, missing: 0, drafts: 0, ready: true });
    expect(klar([shown(item(1, { comment: '  ' }), 'tom')], ALL)).toMatchObject({
      missing: 1,
      ready: false,
    });
    expect(klar([shown(item(1), 'utkast')], ALL)).toMatchObject({ drafts: 1, ready: false });
    expect(klar([], ALL).ready).toBe(false);
    // An item left out does not hold the gate.
    expect(klar([shown(item(1)), shown(item(2, { included: false }), 'tom')], ALL).ready).toBe(
      true,
    );
  });
});

describe('the sheet', () => {
  it('draws the title, numbers, actions and comments, with «Utkast» only on the screen', () => {
    const view = mount(<RapportArk sheet={sheet()} />);
    const text = view.div.textContent ?? '';
    expect(text).toContain('IT-status for Daco');
    expect(text).toContain('Daco · Desember 2026 · Utkast');
    expect(text).toContain('Tiltak 1');
    expect(text).toContain('Kommentar 1');
    view.close();
    const printed = mount(<RapportArk sheet={sheet(true)} />);
    expect(printed.div.textContent).not.toContain('Utkast');
    printed.close();
  });
  it('has no tile for a zone or a count the latest round does not have', () => {
    const view = mount(
      <RapportArk
        sheet={{
          ...sheet(),
          tal: {
            zone: null,
            zone_label: 'Samla vurdering i kartlegginga',
            zone_word: '–',
            zone_note: null,
            respondents: null,
            follow: 2,
          },
        }}
      />,
    );
    const tiles = [...view.div.querySelectorAll('.a-boks span')].map((e) => e.textContent);
    expect(tiles).toEqual(['Punkt å følgje opp']);
    view.close();
  });
});

describe('the builder', () => {
  let data: Report;
  const sent: { url: string; method: string; body: unknown }[] = [];
  let view: ReturnType<typeof mount> | undefined;
  // A read of the report that waits until the test lets it through.
  let hold: Promise<void> | null = null;
  // The same for the read-through mark on its way to the server.
  let tick: Promise<Response> | null = null;
  beforeEach(() => {
    activateSession('builder');
    localStorage.clear();
    sent.length = 0;
    hold = null;
    tick = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        if (method !== 'GET') {
          const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
          sent.push({ url, method, body });
          if (url.endsWith('/export'))
            return Promise.resolve(
              new Response(
                JSON.stringify({ exported_at: null, mark: data.report.mark, sheet: sheet(true) }),
              ),
            );
          if (tick && method === 'PUT' && (body as { field?: string }).field === 'read')
            return tick;
          return Promise.resolve(new Response(JSON.stringify({ value: null })));
        }
        return (hold ?? Promise.resolve()).then(() => new Response(JSON.stringify(data)));
      }),
    );
  });
  afterEach(async () => {
    view?.close();
    view = undefined;
    // Finish debounced writes before the next screen installs a different fetch stub.
    try {
      await rapportStore(data.client.id).flush();
    } finally {
      activateSession('');
      vi.unstubAllGlobals();
    }
  });
  const open = async () => {
    view = mount(<KundeRapport client={C} innsikt={`/admin/clients/${C}/innsikt`} />, true);
    await vi.waitFor(async () => {
      await settle();
      expect(view?.div.querySelector('.klar, .tom')).not.toBeNull();
    });
    return view.div;
  };
  const pdf = (div: HTMLElement) =>
    [...div.querySelectorAll('button')].find((b) => b.textContent?.includes('Lagre som PDF'))!;

  it('shows the empty state with a way back to «Funn»', async () => {
    data = report([]);
    const div = await open();
    expect(div.textContent).toContain('Ingen funn er valde enno.');
    expect(div.querySelector('a')?.getAttribute('href')).toBe(`/admin/clients/${C}/innsikt`);
  });

  it('groups cards by area, puts what works well apart, and opens «Lagre som PDF» when ready', async () => {
    data = report([item(1), item(2, { area: 'backup', level: 'bor' }), item(3, { level: 'ok' })]);
    const div = await open();
    const areas = [...div.querySelectorAll('.omr-tittel')].map((h) => h.textContent);
    expect(areas).toEqual(['Innlogging og tilgangar', 'Backup og beredskap']);
    expect(div.textContent).toContain('3 funn er med i rapporten');
    expect(div.textContent).toContain('Alle har kommentar');
    expect(div.querySelector('[aria-label="Førehandsvising av rapporten"]')?.textContent).toContain(
      'IT-status for Daco',
    );
    expect(pdf(div).disabled).toBe(false);
  });

  it('turns an approved comment into a draft as it is typed: the gate closes', async () => {
    data = report([item(1)]);
    const div = await open();
    expect(pdf(div).disabled).toBe(false);
    const area = [...div.querySelectorAll('textarea')].find((t) => t.value === 'Kommentar 1')!;
    act(() => setValue(area, 'Kommentar 1, endra'));
    expect(div.textContent).toContain('1 utkast er ikkje godkjent');
    expect(pdf(div).disabled).toBe(true);
    const read = [...div.querySelectorAll<HTMLInputElement>('.klar input[type=checkbox]')][0]!;
    expect(read.checked).toBe(false);
  });

  it('retains an invalid action and refuses to approve an older value', async () => {
    data = report([item(1, { status: 'utkast', approved: null })], false);
    const div = await open();
    const field = div.querySelector<HTMLInputElement>('.bk-felt input[type=text]')!;
    act(() => setValue(field, 'x'.repeat(301)));
    const approve = [...div.querySelectorAll('button')].find((b) => b.textContent === 'Godkjenn')!;
    act(() => approve.click());
    await settle();
    expect(field.value).toHaveLength(301);
    expect(div.textContent).toContain('Kort ned teksten til 300 teikn');
    const key = 'varde:rapport:' + data.client.id;
    expect(drafts.getItem(key)).toContain(field.value);
    expect(localStorage.getItem(key)).toBeNull();
    expect(sent.some((s) => s.url.endsWith('/approve'))).toBe(false);
    expect(approve.disabled).toBe(true);
    act(() => setValue(field, 'y'.repeat(300)));
    act(() => approve.click());
    await settle();
    expect(sent.find((s) => s.url.endsWith('/approve'))?.body).toMatchObject({
      action: 'y'.repeat(300),
    });
  });
  it('adds only the agreed follow-up to the actual comment', async () => {
    data = report([item(1)]);
    const div = await open();
    act(() =>
      setValue(div.querySelectorAll<HTMLInputElement>('.bk-avtale input')[1]!, 'Dagleg leiar'),
    );
    expect(div.querySelector<HTMLTextAreaElement>('#kom-i1')!.value).toBe(
      'Kommentar 1\nKven har ansvaret? Dagleg leiar',
    );
    expect(pdf(div).disabled).toBe(true);
    expect(div.querySelector('.bk-avtale')!.textContent).not.toContain('samtale');
  });
  it('asks not to name who said it on a point from a conversation', async () => {
    data = report([item(1, { kind: 'interview' })]);
    const div = await open();
    expect(div.querySelector('.bk-avtale')!.textContent).toContain(
      'Punktet kjem frå ein samtale: skriv ikkje kven som sa det.',
    );
  });
  it('reports the section dependency, including measures without a date', async () => {
    data = report([item(1, { due: null })]);
    const div = await open();
    expect(div.textContent).toContain('Utan frist');
    const count = () => div.querySelector('#seksjon-tiltak')!.closest('.sek-hovud')!.textContent;
    expect(count()).toContain('1 tiltak');
    act(() => div.querySelector<HTMLInputElement>('#seksjon-funn')!.click());
    expect(count()).toContain('0 tiltak');
    expect(div.textContent).toContain('1 tiltak kjem ikkje med');
  });
  it('does not turn a cancelled print into a saved PDF', async () => {
    data = report([item(1)]);
    vi.stubGlobal('print', vi.fn());
    const div = await open();
    act(() => pdf(div).click());
    await settle();
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(div.textContent).toContain('Eg har lagra PDF-en');
    act(() => div.querySelector<HTMLButtonElement>('.bk-pdf button:last-child')!.click());
    expect(div.textContent).not.toContain('Merk som sendt');
    const requests = sent.filter((x) => x.url.endsWith('/export'));
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body).toBeNull();
    act(() => pdf(div).click());
    await settle();
    act(() => div.querySelector<HTMLButtonElement>('.bk-pdf button:first-of-type')!.click());
    await settle();
    expect(sent.at(-1)?.body).toEqual({ confirm: data.report.mark });
  });
  it('opens the title field from the pencil and keeps a typed title on one line', async () => {
    data = report([item(1)]);
    const div = await open();
    const card = div.querySelector('.bk')!;
    expect(card.querySelector('.bk-tittel')).toBeNull();
    const pencil = card.querySelector<HTMLButtonElement>('button[aria-label^="Endre tittelen"]')!;
    expect(pencil.getAttribute('aria-expanded')).toBe('false');
    act(() => pencil.click());
    const field = card.querySelector<HTMLTextAreaElement>('.bk-tittel textarea')!;
    expect(field.value).toBe(card.querySelector('.bk-topp b')!.textContent);
    act(() => setValue(field, 'Ansvar\nfor IT'));
    expect(card.querySelector('.bk-topp b')!.textContent).toBe('Ansvar for IT');
    // A new title is text the client reads: the approval and the read-through mark go.
    expect(pdf(div).disabled).toBe(true);
  });

  it('keeps «Lagre som PDF» closed until the read-through mark is set, and sets it for the sheet shown', async () => {
    data = report([item(1)], false);
    const div = await open();
    expect(pdf(div).disabled).toBe(true);
    expect(div.textContent).toContain('Hak av at du har lese gjennom, så kan du lagre.');
    const read = div.querySelector<HTMLInputElement>('.klar input[type=checkbox]')!;
    act(() => read.click());
    await vi.waitFor(async () => {
      await settle();
      expect(sent.at(-1)?.body).toMatchObject({ field: 'read' });
    });
    expect(sent.at(-1)?.body).toEqual({
      field: 'read',
      value: true,
      expect: false,
      seen: 'sett-ark-1',
    });
  });

  it('approves the comment with the title and the action line the screen shows', async () => {
    data = report([item(1, { status: 'utkast', approved: null })], false);
    const div = await open();
    const approve = [...div.querySelectorAll('button')].find((b) => b.textContent === 'Godkjenn')!;
    await act(async () => {
      approve.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(sent.at(-1)).toMatchObject({
      url: expect.stringMatching(/\/items\/i1\/approve$/) as string,
      body: { expect: 'Kommentar 1', title: 'Funn 1', action: 'Tiltak 1' },
    });
  });

  it('asks before «Skriv på nytt» writes over a comment a person wrote; a draft of the portal is written again at once', async () => {
    data = report(
      [
        item(1, { status: 'utkast', approved: null, from: 'eige' }),
        item(2, { status: 'utkast', approved: null, from: 'mal' }),
      ],
      false,
    );
    const div = await open();
    const again = () =>
      [...div.querySelectorAll('button')].filter((b) => b.textContent === 'Skriv på nytt');
    // Each draft request waits for the store to flush any pending field writes.
    const drafts = () => sent.filter((s) => s.url.endsWith('/draft'));
    act(() => again()[1]!.click());
    await vi.waitFor(async () => {
      await settle();
      expect(drafts()).toHaveLength(1);
      expect(drafts()[0]?.url).toMatch(/\/items\/i2\/draft$/);
    });
    act(() => again()[0]!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('Skrive over kommentaren?');
    expect(drafts()).toHaveLength(1);
    act(() => {
      [...dialog.querySelectorAll('button')]
        .find((b) => b.textContent === 'Skriv forslag')!
        .click();
    });
    await vi.waitFor(async () => {
      await settle();
      expect(drafts()).toHaveLength(2);
      expect(drafts()[1]?.url).toMatch(/\/items\/i1\/draft$/);
    });
  });

  it('says when the source has changed since an approval, and counts the comment as a draft', async () => {
    data = report([item(1, { status: 'utkast', stale: true })], false);
    const div = await open();
    expect(div.textContent).toContain('Kjelda er endra sidan du godkjende.');
    expect(div.textContent).toContain('1 utkast er ikkje godkjent');
    expect(pdf(div).disabled).toBe(true);
  });

  it('forgets the printed sheet after the print, so the page cannot be printed again past the gate', async () => {
    data = report([item(1)]);
    vi.stubGlobal('print', vi.fn());
    const div = await open();
    await act(async () => {
      pdf(div).click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(div.querySelector('.rapport-utskrift')?.textContent).toContain('IT-status for Daco');
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(div.querySelector('.rapport-utskrift')?.textContent).toBe('');
  });

  it('keeps «Lagre som PDF» open while the report is read again in the background: no click is lost', async () => {
    data = report([item(1)], false);
    vi.stubGlobal('print', vi.fn());
    const div = await open();
    let release = () => undefined as void;
    hold = new Promise<void>((r) => (release = r));
    await act(async () => {
      div.querySelector<HTMLInputElement>('.klar input[type=checkbox]')!.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    // The mark is saved and the page is reading the report again; that read has not come back.
    expect(pdf(div).disabled).toBe(false);
    await act(async () => {
      pdf(div).click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(sent.map((s) => `${s.method} ${s.url}`)).toContain(
      `POST /api/admin/clients/${C}/report/export`,
    );
    data = report([item(1)]);
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 20));
    });
  });

  it('«Lagre som PDF» clicked right after the tick waits until the server has the tick', async () => {
    data = report([item(1)], false);
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const div = await open();
    let answer: (r: Response) => void = () => undefined;
    tick = new Promise<Response>((r) => (answer = r));
    const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
    act(() => div.querySelector<HTMLInputElement>('.klar input[type=checkbox]')!.click());
    act(() => pdf(div).click());
    await wait(30);
    const exports = () => sent.filter((s) => s.url.endsWith('/export')).length;
    expect(exports()).toBe(0);
    answer(new Response(JSON.stringify({ value: null })));
    await wait(50);
    expect(exports()).toBe(1);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('a tick the server refused makes no PDF, and the next click works again', async () => {
    data = report([item(1)], false);
    vi.stubGlobal('print', vi.fn());
    const div = await open();
    const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
    tick = Promise.resolve(
      new Response(JSON.stringify({ message: 'Rapporten er endra.' }), { status: 409 }),
    );
    act(() => div.querySelector<HTMLInputElement>('.klar input[type=checkbox]')!.click());
    act(() => pdf(div).click());
    await wait(50);
    const exports = () => sent.filter((s) => s.url.endsWith('/export')).length;
    expect(exports()).toBe(0);
    expect(pdf(div).disabled).toBe(true);
    tick = null;
    act(() => div.querySelector<HTMLInputElement>('.klar input[type=checkbox]')!.click());
    act(() => pdf(div).click());
    await wait(50);
    expect(exports()).toBe(1);
  });

  it('prints the sheet the export returned, without draft marks', async () => {
    data = report([item(1)]);
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const div = await open();
    await act(async () => {
      pdf(div).click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(sent.map((s) => `${s.method} ${s.url}`)).toContain(
      `POST /api/admin/clients/${C}/report/export`,
    );
    expect(print).toHaveBeenCalledTimes(1);
    const out = div.querySelector('.rapport-utskrift');
    expect(out?.textContent).toContain('IT-status for Daco');
    expect(out?.textContent).not.toContain('Utkast');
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

describe('the sheet of a later report (2.41)', () => {
  const text = (over: Partial<Report['sheet']>) => {
    const { div, close } = mount(<RapportArk sheet={{ ...sheet(true), ...over }} />);
    const said = div.textContent ?? '';
    close();
    return said;
  };
  it('says what became of the report before, and what nobody could check', () => {
    const said = text({
      intro: 'Takk for sist.',
      endring: {
        line: 'Av dei 2 punkta i rapporten frå 4. mai 2026: 1 er retta og 1 står att.',
        rows: [],
        points: [
          {
            title: 'Eitt flatt nett',
            became: 'retta',
            now: '3. mai 2026',
            word: 'Retta',
          },
          {
            title: '8 av 12 brukar same passord',
            became: 'att',
            now: '3 av 14',
            where: 'Tryggleik haust',
            word: 'Står att',
          },
          { title: 'Backup', became: 'uvisst', now: 'For få svar', word: 'Usikkert' },
        ],
        note: null,
      },
      orden: ['Kopien er testa'],
      uvisst: ['Skrivaren'],
    });
    for (const part of [
      'Takk for sist.',
      'Sidan førre rapport',
      // How it went is said once, over its points; the word stays where it says more than that.
      'Betre eller retta (1)Eitt flatt nettRetta · 3. mai 2026',
      'Står att (1)8 av 12 brukar same passord3 av 14',
      'Ikkje sikkert (1)BackupFor få svar',
      'Tala for no er frå «Tryggleik haust».',
      'Dette fungerer braKopien er testa',
      'Ikkje kontrollert og opne spørsmålSkrivaren',
    ])
      expect(said).toContain(part);
    expect(text({})).not.toContain('Sidan førre rapport');
  });
  it('names when once over its measures, and says next to each what it is for', () => {
    const { div, close } = mount(<RapportArk sheet={sheet(true)} />);
    const rows = [...div.querySelectorAll('.a-gjer tr')].map((r) => r.textContent);
    const dues = rows.filter((t) => sheet().tiltak!.some((x) => x.due === t));
    expect(new Set(dues).size).toBe(dues.length);
    for (const t of sheet().tiltak!) {
      const found = sheet()
        .funn!.flatMap((g) => g.blocks)
        .find((b) => b.item === t.item)!;
      expect(rows).toContain(t.action + found.title + t.area);
    }
    close();
  });
  it('ends with what comes next and whom to ask', () => {
    const contact = { name: 'Vardahei IT', phone: '+47 00 00 00 00', email: 'post@example.no' };
    expect(text({ vidare: { text: 'Neste statusmøte er 12. januar 2027.', contact } })).toContain(
      'Vegen vidareNeste statusmøte er 12. januar 2027.Vardahei IT\u00a0· +47 00 00 00 00\u00a0· post@example.no',
    );
  });
  it('a finding is never a bare title: a comment that is the advice is said as the advice', () => {
    const funn = (comment: string) =>
      sheet().funn!.map((g) => ({ ...g, blocks: g.blocks.map((b) => ({ ...b, comment })) }));
    expect(text({ funn: funn('Tiltak 1.') })).toContain('Vi tilrår: Tiltak 1.');
    expect(text({ funn: funn('Difor: Tiltak 1.') })).not.toContain('Vi tilrår:');
  });
});
