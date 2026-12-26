import { activateSession, drafts } from '../src/draft-session.js';
// «I dag», the journal areas and «Hald fram» (2.17): what waits and in which order, what is left
// out, calendar days to a deadline, and the place in the workshop kept in this browser.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { lastNode, placeName, sidan } from '../src/hald-fram.js';
import { IdagPage } from '../src/idag-page.js';
import { byTime, todos, withQueues } from '../src/idag-saker.js';
import type { Progress, Round } from '../src/models.js';
import { coverage } from '../src/opne-rundar.js';
import { daysTo } from '../src/overview.js';
import type { SurveySummary } from '../src/survey-models.js';
import { button, mount, pending, settle } from './support.js';

it.each(['contacts', 'archive', 'error'])(
  'shows no false empty queue while waiting for %s',
  async (source) => {
    const response = pending();
    let failed = source === 'error';
    const archive = '/api/admin/cutover/reminder';
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === (source === 'archive' ? archive : '/api/admin/seminars')) {
        await response.wait;
        if (failed)
          return new Response(JSON.stringify({ message: 'Prøv om litt' }), { status: 500 });
        return new Response(
          JSON.stringify(
            source === 'archive'
              ? { delete_by: '2026-12-09', overdue: true }
              : { seminars: [], contacts_to_review: 1 },
          ),
        );
      }
      return new Response(path === archive ? 'null' : path === '/api/admin/seminars' ? '{}' : '[]');
    });
    const view = mount(<IdagPage />, true);
    try {
      await settle();
      const check = () => {
        expect(view.div.textContent).not.toMatch(/Ingenting ventar|Alt er gjort/);
        expect(view.div.querySelector('h1')?.textContent).toBe('I dag');
        expect(view.div.querySelector('.idag-ventar .tom')).toBeNull();
      };
      check();
      response.release();
      await settle();
      if (failed) {
        check();
        expect(view.div.querySelector('[role="alert"]')?.textContent).toContain('ufullstendig');
        failed = false;
        act(() => button(view.div, 'Prøv igjen').click());
        await settle();
      }
      expect(view.div.querySelector('.idag-ventar .idag-tal')?.textContent).toBe('1');
      expect(view.div.textContent).toContain(
        source === 'archive' ? 'Arkivet frå kartlegging' : 'Éin kontakt ventar',
      );
    } finally {
      view.close();
      vi.unstubAllGlobals();
    }
  },
);

const NOW = new Date('2026-10-17T15:00:00').getTime();
const day = (n: number) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T00:00:00.000Z`;
};
const rc = (id: string, name: string, deadline: string | null, extra: object = {}) => ({
  id,
  client_id: `c-${id}`,
  client: { name },
  status: 'open',
  deadline,
  ...extra,
});
const cell = { suppressed: true } as const;
const answered = (id: string, n: number): [string, Progress] => [
  id,
  {
    round_client_id: id,
    responses_total: n,
    last_response_day: null,
    in_progress: cell,
    abandoned: cell,
    started: cell,
    median_duration_s: cell,
    stopped: {},
  },
];
const rounds: Round[] = [
  {
    id: 'open',
    name: 'Haust',
    status: 'open',
    template_version_id: 'v',
    round_clients: [
      rc('far', 'Kviknes', day(12)),
      rc('soon', 'Gasta', day(2)),
      rc('late', 'Daco', day(-1)),
      rc('done', 'Tharaso', day(1)),
      rc('closed', 'SFHS', day(1), { status: 'closed' }),
    ],
  },
  {
    id: 'closed',
    name: 'Runde 2',
    status: 'closed',
    template_version_id: 'v',
    opened_at: new Date(NOW - 30 * 86_400_000).toISOString(),
    closed_at: new Date(NOW - 3 * 86_400_000).toISOString(),
    round_clients: [
      rc('r1', 'Daco', null, { status: 'closed', released: true, report_has_results: true }),
    ],
  },
  {
    id: 'old',
    name: 'Runde 1',
    status: 'closed',
    template_version_id: 'v',
    opened_at: new Date(NOW - 90 * 86_400_000).toISOString(),
    closed_at: new Date(NOW - 40 * 86_400_000).toISOString(),
    round_clients: [rc('r2', 'Daco', null, { status: 'closed', released: true })],
  },
  {
    // Imported history: closed by the import, never opened in Varde.
    id: 'import',
    name: 'Forms',
    type: 'regular',
    status: 'closed',
    template_version_id: 'v',
    closed_at: new Date(NOW - 1 * 86_400_000).toISOString(),
    round_clients: [rc('r3', 'Daco', null, { status: 'closed', released: true })],
  },
  { id: 'new', name: 'Vår', status: 'draft', template_version_id: 'v', round_clients: [] },
];
const surveys = [
  { id: 's', key: 'tryggleik', title: 'IT-sikkerheit', draft: { id: 'd', version_no: 3, left: 2 } },
  { id: 't', key: 'ki', title: 'KI', draft: null },
] as unknown as SurveySummary[];

describe('«I dag»', () => {
  it('counts clients with responses separately from the total and never infers a zero from a missing row', () => {
    const round = {
      ...rounds[0]!,
      round_clients: [rc('one', 'Fjord', null), rc('two', 'Fjell', null)],
    };
    const progress = new Map([answered('one', 12)]);
    expect(coverage({ round, progress })).toBeNull();
    expect(todos({ rounds: [round], progress, surveys: [], contacts: 0, reminder: null })).toEqual(
      [],
    );
    progress.set('two', answered('two', 0)[1]);
    expect(coverage({ round, progress })).toEqual({ responses: 12, reached: 1 });
    progress.set('two', answered('two', 3)[1]);
    expect(coverage({ round, progress })).toEqual({ responses: 15, reached: 2 });
  });
  it('separates publishable and suppressed results within the same closed round', () => {
    const closed = rounds.find((r) => r.id === 'closed')!;
    const low = rc('low', 'Prøvekunde', null, {
      status: 'closed',
      released: true,
      report_has_results: false,
    });
    const items = todos({
      rounds: [{ ...closed, round_clients: [...closed.round_clients, low] }],
      progress: new Map(),
      surveys: [],
      contacts: 0,
      reminder: null,
      now: NOW,
    });
    expect(items.map((t) => [t.who, t.title, t.to])).toEqual([
      ['Prøvekunde', 'For få svar til ei vurdering', '/admin/rounds/closed/rapportar/low'],
      ['Daco', 'Rapporten frå «Runde 2»', '/admin/rounds/closed/rapportar/r1'],
    ]);
  });
  it('lists overdue and close deadlines first, then reports, drafts, rounds not opened and contacts', () => {
    const items = todos({
      rounds,
      progress: new Map([
        answered('soon', 6),
        answered('late', 3),
        answered('done', 10),
        answered('far', 0),
      ]),
      surveys,
      contacts: 2,
      reminder: null,
      now: NOW,
    });
    // Ten answers are not «all» (01.12: no head count), so Tharaso's deadline is named too.
    expect(items.map((t) => [t.nar, t.who, t.title])).toEqual([
      [0, 'Daco', 'Fristen gjekk ut i går'],
      [1, 'Tharaso', 'Fristen er i morgon'],
      [1, 'Gasta', 'Fristen er måndag 19. oktober'],
      [2, 'Kviknes', 'Invitasjonen er ikkje merkt som send'],
      [2, 'Daco', 'Rapporten frå «Runde 2»'],
      [2, undefined, 'Utkast v3 av «IT-sikkerheit»'],
      [2, undefined, '«Vår» er ikkje opna enno'],
      [2, undefined, '2 kontaktar ventar på den årlege sjekken'],
    ]);
    expect(byTime(items).map((g) => [g.name, g.rows.length])).toEqual([
      ['Over tida', 1],
      ['Dei neste sju dagane', 2],
      ['Når det passar', 5],
    ]);
    expect(byTime(items.slice(3)).map((g) => g.name)).toEqual(['Når det passar']);
    expect(items[0]!.text).toBe('3 svar i «Haust».');
    expect(items[2]!.text).toBe('6 svar i «Haust».');
    // Each has the button that does it (2.35).
    expect(items.map((t) => t.act?.word)).toEqual([
      'Steng eller flytt',
      'Påminning',
      'Påminning',
      'Invitasjon',
      'Les og send',
      'Hald fram',
      'Gå til runden',
      'Sjå over',
    ]);
    expect(withQueues(items)[1]!.act).toEqual({
      word: 'Påminning',
      job: { type: 'message', kind: 'reminder', rc: 'done', queue: ['done', 'soon'] },
    });
    // Past the deadline the card of the client opens, not the text of a reminder.
    expect(items[0]!.to).toBe('/admin/rounds/open/utsending?vald=late');
    expect(items[2]!.to).toBe('/admin/rounds/open/utsending?kunde=soon');
    expect(items[3]!.to).toBe('/admin/rounds/open/utsending?kunde=far&tekst=invitasjon');
    expect(items[4]!.to).toBe('/admin/rounds/closed/rapportar/r1');
    expect(items[5]!.text).toBe('2 ting att før publisering.');
  });
  it('a report waits until it is marked as sent, however long ago the round closed (23.12)', () => {
    const list = (over: object) =>
      todos({
        rounds: rounds
          .filter((r) => r.id === 'old')
          .map((r) => ({ ...r, round_clients: r.round_clients.map((x) => ({ ...x, ...over })) })),
        progress: new Map(),
        surveys: [],
        contacts: 0,
        reminder: null,
        now: NOW,
      });
    expect(list({ report_has_results: true }).map((t) => t.title)).toEqual([
      'Rapporten frå «Runde 1»',
    ]);
    expect(list({ report_has_results: true, report_sent_at: new Date(NOW).toISOString() })).toEqual(
      [],
    );
    // Too few answers can never be sent, so that one is only news for a month.
    expect(list({ report_has_results: false })).toEqual([]);
  });
  it('a report marked as sent leaves the list, and so does a deadline somebody is reminded of this week', () => {
    const sent = rounds.map((r) => ({
      ...r,
      round_clients: r.round_clients.map((rc) =>
        rc.id === 'r1'
          ? { ...rc, report_sent_at: new Date(NOW).toISOString() }
          : rc.id === 'soon'
            ? { ...rc, reminder_sent_at: new Date(NOW - 86_400_000).toISOString() }
            : rc,
      ),
    }));
    const items = todos({
      rounds: sent,
      progress: new Map([answered('soon', 6), answered('late', 3)]),
      surveys: [],
      contacts: 0,
      reminder: null,
      now: NOW,
    });
    expect(items.map((t) => t.title)).not.toContain('Rapporten frå «Runde 2»');
    expect(items.map((t) => t.key)).not.toContain('frist:soon');
    expect(items.map((t) => t.key)).toContain('frist:late');
    // A reminder from another month was for another deadline: it is named, and a new one is offered.
    const old = todos({
      rounds: [
        {
          ...rounds[0]!,
          round_clients: [
            rc('soon', 'Gasta', day(2), {
              reminder_sent_at: new Date(NOW - 20 * 86_400_000).toISOString(),
            }),
          ],
        },
      ],
      progress: new Map([answered('soon', 6)]),
      surveys: [],
      contacts: 0,
      reminder: null,
      now: NOW,
    });
    expect(old[0]!.text).toBe('6 svar i «Haust». Påminning sendt 27. september.');
  });
  it('names the next step in an open round: clients still closed, invitations nobody has answered', () => {
    const open = [
      {
        ...rounds[0]!,
        round_clients: [
          rc('a', 'Kviknes', day(20), { status: 'draft' }),
          rc('b', 'Gasta', day(20), { status: 'draft' }),
          rc('c', 'Daco', day(20)),
          rc('d', 'Tharaso', day(20), { invitation_sent_at: new Date(NOW).toISOString() }),
          rc('e', 'SFHS', day(20)),
        ],
      },
    ] as Round[];
    const items = todos({
      rounds: open,
      progress: new Map([answered('e', 2), answered('c', 0)]),
      surveys: [],
      contacts: 0,
      reminder: null,
      now: NOW,
    });
    // One line per round and kind; an invitation marked as sent or already answered is not named.
    expect(items.map((t) => [t.who, t.title])).toEqual([
      ['2 kundar', 'Ikkje opna for svar'],
      ['Daco', 'Invitasjonen er ikkje merkt som send'],
    ]);
    expect(items.map((t) => t.to)).toEqual([
      '/admin/rounds/open/utsending?oppgave=opne',
      '/admin/rounds/open/utsending?kunde=c&tekst=invitasjon',
    ]);
  });
  it('has only one next step for an unconfirmed invitation and no suggested reminder on error', () => {
    const input = {
      rounds: [{ ...rounds[0]!, round_clients: [rc('check', 'Testfirma', day(0))] }],
      surveys: [],
      contacts: 0,
      reminder: null,
      now: NOW,
    };
    const list = todos({ ...input, progress: new Map([answered('check', 0)]) });
    expect(list).toHaveLength(1);
    expect(list[0]!.text).toContain('Sjekk om invitasjonen');
    expect(list[0]!.to).toContain('kunde=check&tekst=invitasjon');
    expect(todos({ ...input, progress: new Map() })).toHaveLength(0);
  });
  it('an open round nobody can answer any more is there to be ended, or no report comes', () => {
    const list = (...status: string[]) =>
      todos({
        rounds: [
          {
            ...rounds[0]!,
            round_clients: status.map((s, i) => rc(`x${i}`, `Kunde ${i}`, day(20), { status: s })),
          },
        ],
        progress: new Map([answered('x0', 4), answered('x1', 4)]),
        surveys: [],
        contacts: 0,
        reminder: null,
        now: NOW,
      });
    expect(list('closed', 'closed').map((t) => [t.who, t.title, t.act?.word])).toEqual([
      ['2 kundar', '«Haust» kan avsluttast', 'Gå til runden'],
    ]);
    expect(list('closed', 'open')).toEqual([]);
  });
  it('an archive deadline comes first and has no link: the deletion is done outside Varde', () => {
    const [first] = todos({
      rounds: [],
      progress: new Map(),
      surveys: [],
      contacts: 0,
      reminder: { delete_by: '2026-12-31', overdue: true },
      now: NOW,
    });
    expect(first).toMatchObject({ title: 'Arkivet frå kartlegging', nar: 0 });
    expect(first!.to).toBeUndefined();
    expect(first!.text).toContain('Fristen har gått ut. Slett arkivet seinast 2026-12-31.');
  });
  it('counts calendar days, so late in the evening tomorrow is still «i morgon»', () => {
    const evening = new Date('2026-10-17T23:30:00').getTime();
    expect(daysTo('2026-10-18T00:00:00.000Z', evening)).toBe(1);
    expect(daysTo('2026-10-17', evening)).toBe(0);
    expect(daysTo('2026-10-16', evening)).toBe(-1);
    expect(daysTo(null, evening)).toBeNull();
  });
  it('renders the list with links, and nothing waits says so', async () => {
    const fetcher = vi.fn((path: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            path === '/api/admin/rounds'
              ? rounds
              : path === '/api/admin/surveys'
                ? surveys
                : path === '/api/admin/seminars'
                  ? { seminars: [], contacts_to_review: 1 }
                  : path.endsWith('/progress')
                    ? { clients: [answered('soon', 6)[1]] }
                    : null,
          ),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const view = mount(<IdagPage />, true);
    await settle();
    await settle();
    const links = [...view.div.querySelectorAll<HTMLAnchorElement>('a.ting-tekst')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toContain('/admin/personvern/kontaktar');
    expect(links).toContain('/admin/surveys/d');
    expect(view.div.querySelector('.opne-rundar b')?.textContent).toBe('Haust');
    expect(view.div.querySelector('h1')?.textContent).toMatch(/^I dag: \d+ ting er over tida$/);
    view.close();
    vi.unstubAllGlobals();
  });
});

describe('«Hald fram»', () => {
  beforeEach(() => {
    sessionStorage.clear();
    activateSession('synthetic');
  });
  afterEach(() => vi.unstubAllGlobals());
  const content = { questions: [{ id: 'F5' }] } as unknown as TemplateContent;
  it('starts the same version on the node left last time, if it is still there', () => {
    drafts.setItem(
      'varde:hald-fram',
      JSON.stringify({ id: 'v1', title: 'IT', node: 'F5', at: '' }),
    );
    expect(lastNode('v1', content)).toBe('F5');
    expect(lastNode('v2', content)).toBeNull();
    drafts.setItem(
      'varde:hald-fram',
      JSON.stringify({ id: 'v1', title: 'IT', node: 'F9', at: '' }),
    );
    expect(lastNode('v1', content)).toBeNull();
    drafts.setItem(
      'varde:hald-fram',
      JSON.stringify({ id: 'v1', title: 'IT', node: ':slutt', at: '' }),
    );
    expect(lastNode('v1', content)).toBe(':slutt');
    drafts.setItem('varde:hald-fram', '{not json');
    expect(lastNode('v1', content)).toBeNull();
  });
  it('names the place and the time in words', () => {
    expect(placeName('F5')).toBe('F5');
    expect(placeName(':velkomen')).toBe('velkomsten');
    expect(placeName(':seksjon:2')).toBe('ein seksjon');
    const at = new Date(NOW - 4 * 60_000).toISOString();
    expect(sidan(at, NOW)).toBe('for 4 minutt sidan');
    expect(sidan(new Date(NOW - 2 * 3_600_000).toISOString(), NOW)).toBe('for 2 timar sidan');
    expect(sidan(new Date(NOW - 26 * 3_600_000).toISOString(), NOW)).toBe('i går');
    expect(sidan(new Date(NOW - 5 * 86_400_000).toISOString(), NOW)).toBe('for 5 dagar sidan');
  });
});

it('keeps ongoing talks and outstanding documents on the home page without a survey', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.endsWith('/work/pending')
              ? [
                  { kind: 'talk', id: 'one', client: 'Test AS', round: 'Vinter' },
                  { kind: 'referat', id: 'two', client: 'Test AS', round: 'Haust' },
                  { kind: 'report', id: 'client', client: 'Test AS', round: '' },
                ]
              : [],
          ),
        ),
      ),
    ),
  );
  const view = mount(<IdagPage />, true);
  await settle();
  expect(view.div.textContent).not.toContain('Ingenting ventar på deg');
  for (const path of ['samtalar/one', 'samtalar/two/referat', 'clients/client/rapport']) {
    expect(view.div.querySelector(`a[href="/admin/${path}"]`)).toBeTruthy();
  }
  view.close();
  vi.unstubAllGlobals();
});
