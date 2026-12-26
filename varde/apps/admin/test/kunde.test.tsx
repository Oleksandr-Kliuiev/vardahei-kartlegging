// «Status» on the client page (2.34): what waits, how the client stands, what was found, how far the plan is,
// what is planned and done, and what matters most; and the contacts (2.17), which load only on request and
// leave with «Skjul».
import { kortDag } from '../src/norsk.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { KundePage } from '../src/kunde-page.js';
import type { FindingRow } from '../src/funnliste-models.js';
import { button, mount, settle } from './support.js';

const C = 'c1';
const seminar = {
  id: 's1',
  topic_nn: 'Phishing og falske fakturaer',
  topic_en: null,
  starts_at: '2026-11-12T08:00:00.000Z',
  ends_at: '2026-11-12T10:00:00.000Z',
  clients: [{ id: C, name: 'Daco' }],
  status: 'planned',
  registrations: { total: 2, companies: [{ company: 'Daco', n: 2 }], other: 0 },
};
const rc = {
  id: 'rc',
  client_id: C,
  client: { name: 'Daco' },
  status: 'closed',
  deadline: null,
};
const round = (id: string, name: string, status = 'closed') => ({
  id,
  name,
  status,
  template_version_id: 'v',
  has_data: true,
  closed_at: status === 'closed' ? '2026-10-16T10:00:00.000Z' : null,
  round_clients: [{ ...rc, id: `rc-${id}`, status }],
});
const finding = (key: string, over: Partial<FindingRow> = {}): FindingRow => ({
  key,
  kind: 'finding',
  ref: { finding: key },
  level: 'kritisk',
  opportunity: false,
  title: `Funn ${key}`,
  advice: 'Gjer noko med det.',
  why: '',
  note: '',
  place: '',
  detail: '',
  source: { id: 'r2', name: 'Runde 2', day: '2026-10-16T10:00:00.000Z' },
  highlight: null,
  in_report: false,
  plan: null,
  saved: null,
  due_on: '2027-01-23',
  ...over,
});
const scored = {
  id: 'r2',
  name: 'Runde 2',
  closed: '2026-10-16T10:00:00.000Z',
  respondents: 14,
  zone: { mean: 1.42, zone: 1, critical: 0.37 },
  change: { before: 1.71, now: 1.42, round: 'Vår 2026' },
  hidden_themes: 0,
  hidden_groups: [],
};
// A survey about AI has no score: the latest one that has says how the client stands.
const unscored = {
  ...scored,
  id: 'ki',
  name: 'KI 2026-10-12',
  zone: { mean: null, zone: null, critical: null },
  change: null,
};
const progress = { total: 0, done: 0, doing: 0, open: 0, overdue: 0 };
const activity = (over: object = {}) => ({
  id: 'a1',
  kind: 'anna',
  title: 'Øving på dataangrep',
  template: null,
  every_months: 12,
  next_on: null,
  last_on: null,
  paused: false,
  last: null,
  by_hand: false,
  next: '2026-10-20',
  state: 'late',
  note: '',
  version: '2026-10-20T10:00:00.000Z',
  ...over,
});
let rows: FindingRow[] = [];
let activities: object[] = [];
let plan: object = { plan: {}, progress, actions: [], candidates: [] };
let sprak: object = {};
let broken = '';
let waits: object[] = [];
let rounds = [round('ki', 'KI 2026-10-12'), round('r2', 'Runde 2')];
let counted = { total: 2, review: 1 };
const contacts = {
  rows: [
    {
      id: 'k1',
      name: 'ZZ Kari Syntetisk',
      email: 'kari@example.test',
      role: 'dagleg leiar',
      invite: true,
      last_confirmed_at: '2026-10-16T10:00:00.000Z',
      review: false,
      seminars: [{ id: 's1', topic: seminar.topic_nn, starts_at: seminar.starts_at }],
    },
    {
      id: 'k2',
      name: 'ZZ Ola Syntetisk',
      email: 'ola@example.test',
      role: null,
      invite: false,
      last_confirmed_at: '2025-09-01T10:00:00.000Z',
      review: true,
      seminars: [],
    },
  ],
};
const fetcher = vi.fn((path: string, init?: RequestInit) => {
  void init;
  if (broken && path.includes(broken))
    return Promise.resolve(
      new Response(JSON.stringify({ message: 'Kan ikkje lesast no.' }), { status: 400 }),
    );
  const reads: Record<string, unknown> = {
    '/api/admin/clients': [{ id: C, name: 'Daco', slug: 'daco', tags: [], archived_at: null }],
    '/api/admin/rounds': rounds,
    '/api/admin/seminars': { seminars: [seminar], contacts_to_review: 1 },
    '/api/admin/sprak': sprak,
    '/api/admin/clients/work/pending': waits,
    '/api/admin/activities': activities.map((a) => ({ ...a, client: { id: C, name: 'Daco' } })),
    '/api/admin/plans': { today: '2026-10-22', clients: [] },
    [`/api/admin/clients/${C}/activities`]: { activities, other: [] },
    [`/api/admin/clients/${C}/plan`]: plan,
    [`/api/admin/clients/${C}/tech`]: [],
    [`/api/admin/clients/${C}/report`]: {
      report: {
        id: 'r',
        sections: { funn: true, bra: true },
        exported: { by: 'A', at: '2026-10-20T10:00:00.000Z' },
        version: 1,
        sent: null,
      },
      items: [
        {
          highlight: 'h',
          included: true,
          available: true,
          level: 'kritisk',
          comment: 'Les dette.',
          status: 'godkjend',
        },
      ],
    },
    [`/api/admin/clients/${C}/interviews`]: [],
    [`/api/admin/clients/${C}/contacts/count`]: counted,
    [`/api/admin/clients/${C}/contacts`]: contacts,
    [`/api/admin/clients/${C}/findings`]: {
      client: { id: C, name: 'Daco' },
      k: 3,
      rounds: [unscored, scored],
      // The newest round has no points: the one that says how the client stands is named (2.44).
      assessed: scored.id,
      round_pending: null,
      interview: null,
      interview_pending: null,
      documents: 0,
      rows,
    },
  };
  const body = path.startsWith('/api/admin/dashboard?')
    ? { zones: path.includes('round=r2') ? { mean: 1.42, critical: 0.37, zone: 1, n: 14 } : null }
    : (reads[path] ?? {});
  return Promise.resolve(new Response(JSON.stringify(body)));
});
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  fetcher.mockClear();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  rounds = [round('ki', 'KI 2026-10-12'), round('r2', 'Runde 2')];
  counted = { total: 2, review: 1 };
  rows = [];
  activities = [];
  plan = { plan: {}, progress, actions: [], candidates: [] };
  sprak = {};
  broken = '';
  waits = [];
  localStorage.clear();
});
const calls = (match: string) => fetcher.mock.calls.filter(([p]) => p === match);
const region = (name: string) =>
  [...view!.div.querySelectorAll('section')].find(
    (s) => s.querySelector('h2')?.textContent === name,
  )!;
async function open() {
  view = mount(<KundePage id={C} />, true);
  for (let i = 0; i < 4; i++) await settle();
}

describe('the client page: contacts (2.17)', () => {
  it('shows how many first; names and e-mail only on request, once, never in the query cache', async () => {
    await open();
    const card = region('Kontaktar');
    expect(card.textContent).toContain('2 kontaktar hos Daco.');
    const check = card.querySelector<HTMLAnchorElement>('a[href="/admin/personvern/kontaktar"]');
    expect(check?.textContent).toBe('1 ventar på den årlege sjekken');
    expect(card.textContent).not.toContain('ZZ Kari');
    expect(calls(`/api/admin/clients/${C}/contacts/count`)).toHaveLength(1);
    expect(calls(`/api/admin/clients/${C}/contacts`)).toHaveLength(0);
    // One button that stays: the focus stays on it when the list opens and closes.
    const toggle = button(card, 'Vis kontaktane');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.focus();
    act(() => {
      toggle.click();
    });
    await settle();
    await settle();
    expect(calls(`/api/admin/clients/${C}/contacts`)).toHaveLength(1);
    expect(toggle.textContent).toBe('Skjul kontaktane');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe('kunde-kontaktliste');
    expect(document.activeElement).toBe(toggle);
    const items = [...card.querySelectorAll('#kunde-kontaktliste li')].map((li) => li.textContent);
    expect(items).toEqual([
      `ZZ Kari Syntetiskkari@example.test · dagleg leiar · invitasjonar: ja · sist sjekka ${kortDag('2026-10-16')}SlettPåmeld: Phishing og falske fakturaer (${kortDag('2026-11-12')})`,
      `ZZ Ola SyntetiskÅrleg sjekkola@example.test · invitasjonar: nei · sist sjekka ${kortDag('2025-09-01')}Slett`,
    ]);
    expect(card.querySelector('a[href="mailto:kari@example.test"]')).not.toBeNull();
    expect(card.querySelector('.kontakt-liste a[href="/admin/seminars/s1"]')).not.toBeNull();
    const cached = JSON.stringify(
      view!.client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    );
    expect(cached).not.toContain('ZZ Kari');
    expect(cached).not.toContain('kari@example.test');
    act(() => {
      toggle.click();
    });
    await settle();
    expect(card.textContent).not.toContain('ZZ Kari');
    expect(toggle.textContent).toBe('Vis kontaktane');
    expect(document.activeElement).toBe(toggle);
  });

  it('a new count (a registration, a deletion) takes the names off the screen', async () => {
    await open();
    const card = region('Kontaktar');
    act(() => {
      button(card, 'Vis kontaktane').click();
    });
    await settle();
    await settle();
    expect(card.textContent).toContain('ZZ Ola');
    counted = { total: 1, review: 0 };
    await act(async () => {
      await view!.client.invalidateQueries({ queryKey: ['seminars'] });
    });
    await settle();
    expect(card.textContent).toContain('1 kontakt hos Daco.');
    expect(card.textContent).not.toContain('ZZ Ola');
    expect(button(card, 'Vis kontaktane').getAttribute('aria-expanded')).toBe('false');
    expect(calls(`/api/admin/clients/${C}/contacts`)).toHaveLength(1);
  });
});

const card = (name: string) =>
  [...view!.div.querySelectorAll<HTMLElement>('.status-kort > div')].find(
    (d) => d.querySelector('h2')?.textContent === name,
  )!;
const waiting = () =>
  [...view!.div.querySelectorAll<HTMLAnchorElement>('.ting-kort a.ting-tekst')].map((a) => [
    a.querySelector('b')?.textContent?.trim(),
    a.getAttribute('href'),
  ]);

describe('the client page: «Status» (2.34)', () => {
  it('says how the client stands by the latest survey with a score, and what is not taken on', async () => {
    rows = [
      finding('a'),
      finding('b'),
      finding('c', { plan: { id: 'p', status: 'open' }, in_report: true }),
      finding('d', { level: 'bor' }),
      finding('e', { plan: { id: 'q', status: 'done' } }),
    ];
    plan = {
      plan: {},
      progress: { ...progress, total: 4, done: 1, open: 3 },
      actions: [],
      candidates: [],
    };
    await open();
    expect(card('Siste vurdering').textContent).toContain('Bør rettast');
    expect(card('Siste vurdering').textContent).toContain('53 av 100, opp frå 43 i «Vår 2026»');
    expect(card('Siste vurdering').textContent).toContain('Runde 2 · 14 svar');
    expect(card('Funn').textContent).toContain('43 må følgjast opp. 3 er ikkje tekne vidare.');
    expect(card('Tiltaksplan').textContent).toContain('1 av 4 gjort');
    // What matters most has no measure yet.
    expect([...region('Viktigast no').querySelectorAll('b')].map((b) => b.textContent)).toEqual([
      'Funn a',
      'Funn b',
    ]);
    // Two serious ones ask for a decision: that is the next step.
    expect(waiting()).toContainEqual(['Gå gjennom funna', `/admin/clients/${C}/funn`]);
  });

  it('«Ord» says it in shares, and «Farge» in colours', async () => {
    sprak = { visning: 'ord', ordsett: 'farge' };
    await open();
    expect(card('Siste vurdering').textContent).toContain('Gul');
    expect(card('Siste vurdering').textContent).toContain(
      '37 % av svara har høg risiko, betre enn i «Vår 2026»',
    );
    expect(card('Siste vurdering').textContent).not.toContain('av 100');
    expect(view!.div.querySelector('.status-skala')).toBeNull();
    expect(view!.div.querySelector('.tid-vurdering')?.textContent).toContain('Gul');
  });

  it('an activity that is late is said once, and leads to where it is marked as done', async () => {
    activities = [activity()];
    await open();
    expect(waiting()).toEqual([['Øving på dataangrep', `/admin/clients/${C}#kunde-opplegg`]]);
    expect(region('Treng deg no')).toBeDefined();
    expect(button(view!.div, 'Gjort i dag')).toBeDefined();
  });

  it('of a report that waits it says what is left to do, on one line', async () => {
    waits = [{ kind: 'report', id: C, client: 'Daco', client_id: C, round: '' }];
    rows = [finding('a', { highlight: 'h', in_report: true, plan: { id: 'p', status: 'open' } })];
    await open();
    expect(waiting()).toEqual([
      ['Følg opp kunderapporten', `/admin/clients/${C}/rapport?steg=sending`],
    ]);
  });

  it('lists what goes on and what is done under «I dag», newest first', async () => {
    rounds = [round('r2', 'Runde 2'), round('ny', 'Runde 3', 'open')];
    await open();
    const line = [...view!.div.querySelectorAll('ol.tid > li')].map((li) => li.textContent);
    // A seminar that is planned stands over the line, with what is planned here.
    expect(line[0]).toContain('Phishing og falske fakturaer');
    expect(line[0]).not.toContain('I gang');
    expect(line[1]).toBe('I dag');
    expect(line[2]).toContain('Runde 3');
    expect(line[2]).toContain('I gang');
    expect(line[3]).toContain('Runde 2');
    expect(line[3]).toContain('53 av 100 · 14 svar');
  });

  it.each(['/interviews', '/findings', '/work/pending'])(
    'never says that nothing waits when %s could not be read',
    async (path) => {
      broken = path;
      await open();
      expect(view!.div.textContent).not.toContain('Ingenting ventar på deg no.');
      const alert = [...view!.div.querySelectorAll('[role="alert"]')].find((a) =>
        a.textContent?.includes('ufullstendig'),
      )!;
      expect(alert.textContent).toContain('Kan ikkje lesast no.');
      if (path === '/interviews') expect(view!.div.textContent).not.toContain('Ingenting er gjort');
      broken = '';
      act(() => button(alert as HTMLElement, 'Prøv igjen').click());
      for (let i = 0; i < 4; i++) await settle();
      expect(view!.div.textContent).not.toContain('ufullstendig');
    },
  );
});
