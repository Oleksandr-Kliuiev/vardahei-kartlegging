// «Til kunden» on the client page (2.28, 2.34): every document to the client with one state, the client report
// first, then what is not sent; and «Samtalar» under «Funn» with points or «6 av 23 punkt: må følgjast opp».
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
const highlight = (n: number) => ({
  key: `theme:s${n}`,
  kind: 'theme',
  level: 'bor',
  highlight: `h${n}`,
  in_report: true,
  plan: null,
});

let sprak: object = {};
let rounds: unknown[] = ROUNDS();
let talks: unknown[] = TALKS();
let highlights = [1, 2, 3, 4, 5].map(highlight);
let sent: unknown = null;
let exported: unknown = null;
let plan: object = {};
const fetcher = vi.fn((path: string) => {
  const reads: Record<string, unknown> = {
    '/api/admin/clients': [{ id: C, name: 'ZZ Test AS', slug: 'zz', tags: [], archived_at: null }],
    '/api/admin/rounds': rounds,
    '/api/admin/seminars': { seminars: [], contacts_to_review: 0 },
    '/api/admin/sprak': sprak,
    [`/api/admin/clients/${C}/interviews`]: talks,
    [`/api/admin/clients/${C}/findings`]: { rounds: [], rows: highlights },
    [`/api/admin/clients/${C}/report`]: {
      client: { id: C, name: 'ZZ Test AS' },
      report: {
        id: 'r',
        exported: sent ? { by: 'A', at: '2026-12-08T09:00:00.000Z' } : exported,
        sent,
      },
      items: highlights.map((h) => ({ highlight: h.highlight, included: true })),
    },
    [`/api/admin/clients/${C}/contacts/count`]: { total: 0, review: 0 },
    [`/api/admin/clients/${C}/finding-status`]: { rows: [] },
    [`/api/admin/clients/${C}/plan`]: plan,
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
  plan = {};
});
async function open(tab = 'til-kunden') {
  view = mount(<KundePage id={C} tab={tab} />, true);
  for (let i = 0; i < 5; i++) await settle();
}
const region = (name: string) =>
  [...view!.div.querySelectorAll<HTMLElement>('section')].find(
    (s) => s.querySelector('h2')?.textContent === name,
  )!;
const rows = () =>
  [...region('Til kunden').querySelectorAll<HTMLElement>('.til-kunden-liste > li')].map((li) => [
    li.querySelector('.ting-tekst')!.textContent,
    li.querySelector('.chip')?.textContent ?? null,
    li.querySelector('a, button')!.textContent,
    // What is read and sent in the panel has no address here (2.35).
    li.querySelector('a')?.getAttribute('href') ?? 'panel',
  ]);

describe('«Samtalar» in one language (2.28)', () => {
  it('«Poeng»: 54 av 100 and the counts most urgent first; no send links here', async () => {
    await open('samtalar');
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
  });

  it('«Ord»: 6 av 23 punkt: må følgjast opp', async () => {
    sprak = { visning: 'ord' };
    await open('samtalar');
    const first = region('Samtalar').querySelector('.sm-kunde-tal')!;
    expect([...first.children].map((c) => c.textContent)).toEqual([
      '24 av 27 vurderte · førebels',
      '6 av 23 punkt: må følgjast opp',
      'Må følgjast opp 6',
      'Bør rettast 9',
      'I orden 8',
    ]);
  });

  it('another set of words: «Farge»', async () => {
    sprak = { ordsett: 'farge', visning: 'ord' };
    await open('samtalar');
    const first = region('Samtalar').querySelector('.sm-kunde-tal')!;
    expect([...first.children].map((c) => c.textContent)).toEqual([
      '24 av 27 vurderte · førebels',
      '6 av 23 punkt: raud',
      'Raud 6',
      'Gul 9',
      'Grøn 8',
    ]);
  });
});

describe('«Til kunden» (2.28)', () => {
  it.each(['findings', 'report', 'error'])(
    'does not announce an empty list during a pending or failed %s',
    async (source) => {
      rounds = [];
      talks = [];
      exported = { at: '2026-12-08T09:00:00.000Z', by: 'A' };
      const gate = pending();
      let failed = source === 'error';
      vi.stubGlobal('fetch', async (path: string) => {
        if (path.endsWith(source === 'findings' ? '/findings' : '/report')) {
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

  /** The client report's own line, always first. */
  const samla = (word: string | null, open: string, under = '5 funn er valde under «Funn»') => [
    'Samla kunderapport' + under,
    word,
    open,
    `/admin/clients/${C}/rapport`,
  ];
  const tab = () =>
    [...view!.div.querySelectorAll('nav[aria-label="Kundesider"] a')].at(-1)!.textContent;

  it('lists what goes to the client: the client report, then not sent newest first, then sent', async () => {
    await open();
    expect(tab()).toBe('Til kunden 2');
    expect(rows()).toEqual([
      samla(null, 'Skriv og les'),
      ['Rapport frå «Runde 2 IT-tryggleik»' + 'Avslutta 9. desember', null, 'Les og send', 'panel'],
      [
        'Samtalereferat' + 'Haust 2026 · 9. desember · 24 av 27 vurderte',
        null,
        'Les og send',
        '/admin/samtalar/i1/referat',
      ],
      [
        'Rapport frå «KI runde 1»' + 'Avslutta 2. desember',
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
        'Rapport frå «Runde 1 frå Forms»' + 'Avslutta 20. januar',
        'Ikkje merkt',
        'Opne',
        '/admin/rounds/old/rapportar/rc-old',
      ],
    ]);
    // Each button says what it opens; and a short list needs no filter.
    const links = [...region('Til kunden').querySelectorAll('.til-kunden-liste :is(a, button)')];
    expect(links[1]!.getAttribute('aria-label')).toBe(
      'Les og send: rapport frå «runde 2 it-tryggleik», Avslutta 9. desember',
    );
    expect(view!.div.querySelector('[aria-label="Dokumentstatus"]')).toBeNull();
  });

  it('has the sheet of the plan among them, never waiting: it is a status and nobody marks it as sent', async () => {
    const each = { hog: 0, middels: 0, lag: 0 };
    plan = {
      client: { id: C, name: 'ZZ Test AS' },
      plan: { agreed_on: null, agreed_with: '', next_review_on: null, version: null },
      progress: {
        total: 5,
        done: 3,
        doing: 0,
        open: 2,
        accepted: 0,
        dropped: 0,
        overdue: 0,
        all: each,
        left: each,
      },
      checks: null,
      actions: [],
      candidates: [],
    };
    await open();
    expect(tab()).toBe('Til kunden 2');
    expect(rows()[1]).toEqual([
      'Tiltaksplan' + '3 av 5 tiltak gjennomførte',
      null,
      'Opne',
      `/admin/clients/${C}/tiltaksplan?vis=ark`,
    ]);
  });

  it('filters a long list: what waits and what is sent, apart from drafts and older unmarked reports', async () => {
    rounds = [
      ...ROUNDS(),
      round('v1', 'Vår 1', '2026-04-01T10:00:00.000Z', {
        round_clients: [rc('v1', { report_sent_at: '2026-04-04T10:00:00.000Z' })],
      }),
      round('v2', 'Vår 2', '2026-04-02T10:00:00.000Z', {
        round_clients: [rc('v2', { report_sent_at: '2026-04-04T10:00:00.000Z' })],
      }),
    ];
    await open();
    const card = region('Til kunden');
    const original = rows();
    act(() => button(card, 'Ventar 2').click());
    expect(rows().map((row) => row[2])).toEqual(['Les og send', 'Les og send']);
    act(() => button(card, 'Sende').click());
    expect(rows().map((row) => row[1])).toEqual([
      'Sendt 4. des.',
      'Sendt 6. mai',
      'Sendt 4. apr.',
      'Sendt 4. apr.',
    ]);
    act(() => button(card, 'Alle').click());
    expect(rows()).toEqual(original);
  });

  it('a client report saved as PDF and not marked as sent waits like the others, and is counted', async () => {
    exported = { by: 'A', at: '2026-12-08T09:00:00.000Z' };
    await open();
    expect(rows()[0]).toEqual(samla('Ikkje sendt', 'Opne'));
    expect(tab()).toBe('Til kunden 3');
  });

  it('says «Sendt» for a client report marked as sent, and opens it', async () => {
    sent = { by: 'Syntetisk admin', at: '2026-12-08T10:00:00.000Z' };
    await open();
    expect(rows()[0]).toEqual(samla('Sendt 8. des.', 'Opne'));
  });

  it('with nothing to send it says what comes, and does not ask for a client report nobody has begun', async () => {
    rounds = [];
    talks = [];
    highlights = [];
    await open();
    expect(rows()).toEqual([
      [
        'Samla kunderapport' + 'Ingen funn er valde enno',
        null,
        'Vel funn',
        `/admin/clients/${C}/funn`,
      ],
    ]);
    expect(region('Til kunden').textContent).toContain(
      'Rapporten frå ein runde kjem når runden er avslutta',
    );
    expect(tab()).toBe('Til kunden');
    expect(fetcher.mock.calls.some(([p]) => p === `/api/admin/clients/${C}/report`)).toBe(false);
  });
});
