// Eitt språk (2.28) on the client page's «Oversikt»: «Samtalar» with points or «6 av 23 punkt: må
// følgjast opp» and the counts in the portal's words, «Over tid» with the zone as a word and points or the
// share of answers with high risk, and the new card «Til kunden»: every document to the client with one
// state, what is not sent first, «Samla kunderapport» last, and a calm line when there is nothing.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KundePage } from '../src/kunde-page.js';
import { button, mount, pending, settle } from './support.js';

const C = 'c1';
const counts = { ivaretatt: 8, forbetring: 9, manglar: 6, ikkje_aktuelt: 1, none: 3 };
const rc = (round: string, over: object = {}) => ({
  id: `rc-${round}`,
  client_id: C,
  client: { name: 'ZZ Test AS' },
  status: 'closed',
  deadline: null,
  released: true,
  report_has_results: true,
  report_sent_at: null,
  ...over,
});
const round = (id: string, name: string, closed: string | null, over: object = {}) => ({
  id,
  name,
  status: closed ? 'closed' : 'open',
  template_version_id: 'v',
  has_data: true,
  opened_at: '2026-11-01T10:00:00.000Z',
  closed_at: closed,
  round_clients: [rc(id)],
  ...over,
});
const ROUNDS = () => [
  // An import from before Varde: its report can be opened, but it is not asked for («Ikkje merkt»).
  round('old', 'Runde 1 frå Forms', '2026-01-20T10:00:00.000Z', { opened_at: null }),
  round('ki', 'KI runde 1', '2026-12-02T10:00:00.000Z', {
    round_clients: [rc('ki', { report_sent_at: '2026-12-04T10:00:00.000Z' })],
  }),
  round('r2', 'Runde 2 IT-tryggleik', '2026-12-09T10:00:00.000Z'),
  round('open', 'Runde 3', null, { round_clients: [rc('open', { status: 'open' })] }),
];
const TALKS = () => [
  {
    id: 'i-planned',
    status: 'planned',
    held_on: null,
    done_at: null,
    referat_sent_at: null,
    round: { id: 's3', name: 'Vinter 2027' },
    counts: { ...counts, ivaretatt: 0, forbetring: 0, manglar: 0, ikkje_aktuelt: 0, none: 27 },
    score: null,
  },
  {
    id: 'i1',
    status: 'done',
    held_on: '2026-12-09',
    done_at: '2026-12-09T12:00:00.000Z',
    referat_sent_at: null,
    round: { id: 's2', name: 'Haust 2026' },
    counts,
    score: 54,
  },
  {
    id: 'i0',
    status: 'done',
    held_on: '2026-05-04',
    done_at: '2026-05-04T12:00:00.000Z',
    referat_sent_at: '2026-05-06T09:00:00.000Z',
    round: { id: 's1', name: 'Vår 2026' },
    counts,
    score: 48,
  },
];
const zones = {
  mean: 1.23,
  critical: 0.37,
  zone: 1,
  n: 18,
  questions: [],
  persons: [],
  grid: [],
};
const dashboard = (z: unknown) => ({
  template: 'tryggleik',
  mode: 'initials',
  source: 'released',
  roles: [],
  suppression_note: '',
  findings: [],
  zones: z,
  questions: [],
});
const highlight = (n: number) => ({ id: `h${n}`, kind: 'theme', source: `s${n}`, level: 'bor' });

let sprak: object = {};
let rounds: unknown[] = ROUNDS();
let talks: unknown[] = TALKS();
let highlights = [1, 2, 3, 4, 5].map(highlight);
let sent: unknown = null;
let exported: unknown = null;
const fetcher = vi.fn((path: string) => {
  const reads: Record<string, unknown> = {
    '/api/admin/clients': [{ id: C, name: 'ZZ Test AS', slug: 'zz', tags: [], archived_at: null }],
    '/api/admin/rounds': rounds,
    '/api/admin/seminars': { seminars: [], contacts_to_review: 0 },
    '/api/admin/sprak': sprak,
    [`/api/admin/clients/${C}/interviews`]: talks,
    [`/api/admin/clients/${C}/insight`]: { highlights },
    [`/api/admin/clients/${C}/report`]: {
      client: { id: C, name: 'ZZ Test AS' },
      report: {
        id: 'r',
        exported: sent ? { by: 'A', at: '2026-12-08T09:00:00.000Z' } : exported,
        sent,
      },
      items: [],
    },
    [`/api/admin/clients/${C}/contacts/count`]: { total: 0, review: 0 },
    [`/api/admin/clients/${C}/finding-status`]: { rows: [] },
    [`/api/admin/clients/${C}/interview-actions`]: { rows: [] },
  };
  const body = path.startsWith('/api/admin/dashboard?round=r2')
    ? dashboard(zones)
    : path.startsWith('/api/admin/dashboard?')
      ? dashboard(null)
      : (reads[path] ?? {});
  return Promise.resolve(new Response(JSON.stringify(body)));
});

let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  // Only the clock: the dates are said without a year in the year they are of.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));
  fetcher.mockClear();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  sprak = {};
  rounds = ROUNDS();
  talks = TALKS();
  highlights = [1, 2, 3, 4, 5].map(highlight);
  sent = null;
  exported = null;
});
async function open() {
  view = mount(<KundePage id={C} />, true);
  for (let i = 0; i < 5; i++) await settle();
}
const region = (name: string) =>
  [...view!.div.querySelectorAll<HTMLElement>('section')].find(
    (s) => s.querySelector('h2')?.textContent === name,
  )!;
const rows = () =>
  [...region('Til kunden').querySelectorAll<HTMLElement>('.dok-liste > li')].map((li) => [
    li.querySelector('.dok-kva')!.textContent,
    li.querySelector('.chip')!.textContent,
    li.querySelector('a')!.textContent,
    li.querySelector('a')!.getAttribute('href'),
  ]);

describe('«Samtalar» and «Over tid» in one language (2.28)', () => {
  it('«Poeng»: 54 av 100 and the counts most urgent first; points from the mean; no send links here', async () => {
    await open();
    const samtalar = region('Samtalar');
    const tal = [...samtalar.querySelectorAll('.sm-kunde-tal')].map((p) =>
      [...p.children].map((c) => c.textContent),
    );
    expect(tal).toEqual([
      [
        '24 av 27 vurderte · førebels',
        '54 av 100',
        'Må følgjast opp 6',
        'Bør rettast 9',
        'I orden 8',
      ],
      [
        '24 av 27 vurderte · førebels',
        '48 av 100',
        'Må følgjast opp 6',
        'Bør rettast 9',
        'I orden 8',
      ],
    ]);
    // The referat is sent from «Til kunden», not from here.
    expect(samtalar.textContent).not.toContain('Samtalereferat');
    expect(samtalar.querySelector('a[href$="/referat"]')).toBeNull();

    const tid = region('Over tid');
    const steg = [...tid.querySelectorAll<HTMLElement>('.tidslinje > li')];
    const r2 = steg.find((li) => li.textContent?.includes('Runde 2 IT-tryggleik'))!;
    expect(r2.querySelector('.vmerke')?.className).toBe('vmerke gul');
    expect(r2.querySelector('.tid-tal')?.textContent).toBe('Bør rettast59 av 100 · 18 svar');
    const ki = steg.find((li) => li.textContent?.includes('KI runde 1'))!;
    expect(ki.textContent).toContain('Runden har inga samla vurdering.');
    expect(tid.textContent).not.toContain('Rapport frå runden');
    expect(tid.textContent).not.toContain('sendt');
  });

  it('«Ord»: 6 av 23 punkt: må følgjast opp, and the share of answers with high risk', async () => {
    sprak = { visning: 'ord' };
    await open();
    const first = region('Samtalar').querySelector('.sm-kunde-tal')!;
    expect([...first.children].map((c) => c.textContent)).toEqual([
      '24 av 27 vurderte · førebels',
      '6 av 23 punkt: må følgjast opp',
      'Må følgjast opp 6',
      'Bør rettast 9',
      'I orden 8',
    ]);
    expect(region('Over tid').textContent).toContain(
      'Bør rettast37 % av svara har høg risiko · 18 svar',
    );
    expect(region('Over tid').textContent).not.toContain('av 100');
  });

  it('another set of words: «Farge» keeps the four colours of a zone', async () => {
    sprak = { ordsett: 'farge', visning: 'ord' };
    await open();
    const first = region('Samtalar').querySelector('.sm-kunde-tal')!;
    expect([...first.children].map((c) => c.textContent)).toEqual([
      '24 av 27 vurderte · førebels',
      '6 av 23 punkt: raud',
      'Raud 6',
      'Gul 9',
      'Grøn 8',
    ]);
    expect(region('Over tid').querySelector('.vmerke')?.textContent).toBe('Gul');
  });
});

describe('«Til kunden» (2.28)', () => {
  it.each(['insight', 'report', 'error'])(
    'does not announce an empty list during a pending or failed %s',
    async (source) => {
      rounds = [];
      talks = [];
      exported = { at: '2026-12-08T09:00:00.000Z', by: 'A' };
      const gate = pending();
      let failed = source === 'error';
      vi.stubGlobal('fetch', async (path: string) => {
        if (path.endsWith(source === 'insight' ? '/insight' : '/report')) {
          await gate.wait;
          if (failed)
            return new Response(JSON.stringify({ message: 'Feil ved henting' }), { status: 500 });
        }
        return fetcher(path);
      });
      view = mount(<KundePage id={C} tab="til-kunden" />, true);
      for (let i = 0; i < 4; i++) await settle();
      const card = region('Til kunden');
      expect(card.textContent).toContain('Hentar dokument');
      expect(card.textContent).not.toContain('Ingenting å sende');
      gate.release();
      await settle();
      await settle();
      if (failed) {
        expect(card.textContent).not.toContain('Ingenting å sende');
        expect(card.textContent).toContain('ufullstendig');
        failed = false;
        act(() => button(card, 'Prøv igjen').click());
        await settle();
      }
      expect(rows().map((r) => r[1])).toEqual(['Ikkje sendt']);
    },
  );

  it('filters waiting and sent documents separately from drafts and older unmarked reports', async () => {
    view = mount(<KundePage id={C} tab="til-kunden" />, true);
    for (let i = 0; i < 5; i++) await settle();
    const card = region('Til kunden');
    const original = rows();
    act(() => button(card, 'Ventar 2').click());
    expect(rows().map((row) => row[1])).toEqual(['Ikkje sendt', 'Ikkje sendt']);
    act(() => button(card, 'Sende').click());
    expect(rows().map((row) => row[1])).toEqual(['Sendt 4. des.', 'Sendt 6. mai']);
    act(() => button(card, 'Alle').click());
    expect(rows()).toEqual(original);
  });

  it('lists what goes to the client: not sent first, newest first, then sent, the client report last', async () => {
    await open();
    const card = region('Til kunden');
    expect(card.querySelector('.kort-hovud')?.textContent).toBe('Til kunden2 ikkje sende');
    expect(rows()).toEqual([
      [
        'Rapport frå runden' + 'Runde 2 IT-tryggleik · avslutta 9. desember',
        'Ikkje sendt',
        'Opne',
        '/admin/rounds/r2/rapportar/rc-r2',
      ],
      [
        'Samtalereferat' + 'Haust 2026 · 9. desember · 24 av 27 vurderte',
        'Ikkje sendt',
        'Opne',
        '/admin/samtalar/i1/referat',
      ],
      [
        'Rapport frå runden' + 'KI runde 1 · avslutta 2. desember',
        'Sendt 4. des.',
        'Opne',
        '/admin/rounds/ki/rapportar/rc-ki',
      ],
      [
        'Samtalereferat' + 'Vår 2026 · 4. mai · 24 av 27 vurderte',
        'Sendt 6. mai',
        'Opne',
        '/admin/samtalar/i0/referat',
      ],
      [
        'Rapport frå runden' + 'Runde 1 frå Forms · avslutta 20. januar',
        'Ikkje merkt',
        'Opne',
        '/admin/rounds/old/rapportar/rc-old',
      ],
      [
        'Samla kunderapport' + '5 høgdepunkt valde',
        'Utkast',
        'Hald fram',
        `/admin/clients/${C}/rapport`,
      ],
    ]);
    const chips = [...card.querySelectorAll('.dok-liste .chip')].map((c) => c.className);
    expect(chips).toEqual(['chip warn', 'chip warn', 'chip ok', 'chip ok', 'chip', 'chip']);
    // Each «Opne» says what it opens.
    expect(card.querySelector('a')?.getAttribute('aria-label')).toBe(
      'Opne: rapport frå runden, Runde 2 IT-tryggleik · avslutta 9. desember',
    );
    // The card sits first in the right-hand column, before «Funn».
    const side = card.parentElement!;
    expect(side.firstElementChild).toBe(card);
  });

  it('a client report saved as PDF and not marked as sent waits like the others: «Ikkje sendt», counted', async () => {
    exported = { by: 'A', at: '2026-12-08T09:00:00.000Z' };
    await open();
    expect(rows().at(-1)).toEqual([
      'Samla kunderapport' + '5 høgdepunkt valde',
      'Ikkje sendt',
      'Opne',
      `/admin/clients/${C}/rapport`,
    ]);
    expect(region('Til kunden').querySelector('.kort-hovud')?.textContent).toBe(
      'Til kunden3 ikkje sende',
    );
  });

  it('says «Sendt» for a client report marked as sent, and opens it', async () => {
    sent = { by: 'Syntetisk admin', at: '2026-12-08T10:00:00.000Z' };
    await open();
    expect(rows().at(-1)).toEqual([
      'Samla kunderapport' + '5 høgdepunkt valde',
      'Sendt 8. des.',
      'Opne',
      `/admin/clients/${C}/rapport`,
    ]);
  });

  it('has a calm line when there is nothing to send, and does not ask for a client report without highlights', async () => {
    rounds = [];
    talks = [];
    highlights = [];
    await open();
    const card = region('Til kunden');
    expect(card.querySelector('.dok-liste')).toBeNull();
    expect(card.textContent).toContain('Ingenting å sende enno.');
    expect(card.querySelector('a[href$="/innsikt"]')?.textContent).toContain('Vel høgdepunkt');
    expect(card.querySelector('a[href="/admin/samtalar"]')).toBeTruthy();
    expect(card.querySelector('a[href="/admin/rounds"]')).toBeTruthy();
    expect(fetcher.mock.calls.some(([p]) => p === `/api/admin/clients/${C}/report`)).toBe(false);
  });
});
