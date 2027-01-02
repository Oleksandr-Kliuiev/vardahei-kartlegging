// «Funn» on the client page (2.34): what was found, whatever found it, in one list by how serious it is; «Rapport»
// and «Plan» on each and on many at once; the measure is read before it goes on, and nothing typed is lost; the
// follow-up of a survey finding at a seminar (2.17); what is put right, what is in order, and the sources.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asking,
  type FindingRow,
  type Findings,
  parts,
  sourcePage,
} from '../src/funnliste-models.js';
import { KundePage } from '../src/kunde-page.js';
import { type FindingFollowUp, statusBody } from '../src/oppfolging.js';
import { moved } from '../src/routes.js';
import { button, mount, pending, settle, i2026 } from './support.js';

i2026();

const C = '11111111-1111-4111-8111-111111111111';
const R = '22222222-2222-4222-8222-222222222222';
const R0 = '22222222-2222-4222-8222-222222222220';
const seminar = {
  id: 's1',
  topic_nn: 'Phishing og falske fakturaer',
  topic_en: null,
  starts_at: '2026-11-12T08:00:00.000Z',
  ends_at: '2026-11-12T10:00:00.000Z',
  clients: [{ id: C, name: 'Daco' }],
  status: 'planned',
  registrations: { total: 0, companies: [], other: 0 },
};
const at = { id: 's1', topic: seminar.topic_nn, starts_at: seminar.starts_at };
const row = (key: string, over: Partial<FindingRow> = {}): FindingRow => ({
  key,
  kind: key.split(':')[0] as FindingRow['kind'],
  ref: { finding: key.split(':')[1] },
  level: 'kritisk',
  opportunity: false,
  title: `Funn ${key}`,
  advice: 'Gjer noko med det.',
  why: '',
  note: '',
  place: '',
  detail: '',
  source: { id: R, name: 'Tryggleik haust 2026', day: '2026-11-02T10:00:00.000Z' },
  highlight: null,
  in_report: false,
  plan: null,
  saved: null,
  due_on: '2027-01-23',
  ...over,
});
const F12 = row('finding:f12', { title: '4 av 10 veit ikkje', rule: 'tryggleik.f12' });
const F14 = row('finding:f14', { title: '3 av 10 brukar ikkje MFA', rule: 'tryggleik.f14' });
const TECH = row('tech:t1', {
  title: 'Windows 10',
  place: 'Kassa',
  level: 'bor',
  advice: '',
  source: { id: 'g1', name: 'Synfaring', day: '2026-12-15' },
});
const THEME = row('theme:T1', {
  level: 'bor',
  title: 'Passord',
  advice: '',
  score: { zone: 2, mean: 1.9, critical: 0.61 },
});
const findings = (rows: FindingRow[], over: Partial<Findings> = {}): Findings => ({
  client: { id: C, name: 'Daco' },
  k: 3,
  rounds: [
    {
      id: R,
      name: 'Tryggleik haust 2026',
      closed: '2026-11-02T10:00:00.000Z',
      respondents: 14,
      zone: { mean: 1.42, zone: 1, critical: 0.37 },
      change: null,
      hidden_themes: 0,
      hidden_groups: [],
    },
  ],
  round_pending: null,
  interview: null,
  interview_pending: null,
  report: { number: 1, included: 0, versions: 0, settled: null },
  documents: 0,
  rows,
  ...over,
});
const round = (id: string, name: string, closed: string) => ({
  id,
  name,
  status: 'closed',
  template_version_id: 'v',
  has_data: true,
  opened_at: closed,
  closed_at: closed,
  round_clients: [
    { id: `rc-${id}`, client_id: C, client: { name: 'Daco' }, status: 'closed', released: true },
  ],
});
const follow = (rule: string, over: Partial<FindingFollowUp> = {}): FindingFollowUp => ({
  // Kept at an older release of the round, so its id is not the finding's on the list.
  id: `saved-${rule}`,
  round: R,
  rule_key: `tryggleik.${rule}`,
  status: 'open',
  seminar: null,
  changed_by: null,
  changed_at: null,
  ...over,
});

let data: Findings, follows: FindingFollowUp[], rounds: unknown[];
let answer: (
  path: string,
  method: string,
  body: unknown,
) => Response | null | Promise<Response | null>;
const sent: { path: string; method: string; body: unknown }[] = [];
const asked: string[] = [];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  data = findings([F12, F14, TECH, THEME]);
  follows = [
    follow('f12', {
      status: 'in_seminar',
      seminar: at,
      changed_by: 'Syntetisk admin',
      changed_at: '2026-10-17T12:00:00.000Z',
    }),
    follow('f14'),
  ];
  rounds = [round(R, 'Tryggleik haust 2026', '2026-11-02T10:00:00.000Z')];
  answer = () => null;
  sent.length = asked.length = 0;
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(init.body as string) as unknown) : null;
    if (method === 'GET') asked.push(path);
    else sent.push({ path, method, body });
    const own = await answer(path, method, body);
    if (own) return own;
    if (path.startsWith(`/api/admin/clients/${C}/findings`))
      return json(method === 'GET' ? data : { on: true });
    const reads: Record<string, unknown> = {
      '/api/admin/clients': [{ id: C, name: 'Daco', slug: 'daco', tags: [], archived_at: null }],
      '/api/admin/rounds': rounds,
      '/api/admin/seminars': { seminars: [seminar], contacts_to_review: 0 },
      '/api/admin/sprak': {},
      [`/api/admin/clients/${C}/interviews`]: [],
      [`/api/admin/clients/${C}/finding-status`]: { rows: follows },
      [`/api/admin/clients/${C}/interview-actions`]: { rows: [] },
    };
    return json(reads[path] ?? {});
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  localStorage.clear();
  document.querySelectorAll('[data-test-field]').forEach((e) => e.remove());
});
async function open(search = '') {
  view = mount(<KundePage id={C} tab="funn" search={search} />, true);
  for (let i = 0; i < 4; i++) await settle();
  return view.div;
}
const lines = () => [...view!.div.querySelectorAll<HTMLElement>('.funn-del .funn-rad')];
const line = (title: string) => lines().find((l) => l.textContent?.includes(title))!;
const press = async (b: Element | null | undefined) => {
  if (!b) throw new Error('missing button');
  act(() => (b as HTMLElement).click());
  for (let i = 0; i < 2; i++) await settle();
};
const toggle = (word: string, title: string) =>
  view!.div.querySelector<HTMLButtonElement>(`button[aria-label="${word}: ${title}"]`);
const dialog = () => view!.div.querySelector<HTMLElement>('[role="dialog"]');
const type = (el: Element, value: string) =>
  act(() => {
    const proto =
      el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });

describe('the list', () => {
  it('has four tabs, and every finding with its level, its advice and where it comes from', async () => {
    const div = await open();
    const tabs = [...div.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Kundesider"] a')];
    expect(tabs.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Status', `/admin/clients/${C}`],
      ['Funn 3', `/admin/clients/${C}/funn`],
      ['Tiltaksplan', `/admin/clients/${C}/tiltaksplan`],
      ['Til kunden', `/admin/clients/${C}/til-kunden`],
    ]);
    expect(tabs[1]!.getAttribute('aria-current')).toBe('page');
    expect(lines()).toHaveLength(3);
    expect(line('4 av 10').textContent).toContain('Må følgjast opp4 av 10 veit ikkje');
    expect(line('4 av 10').querySelector('small a')?.getAttribute('href')).toBe(
      `/admin/rounds/${R}/resultat`,
    );
    // «Windows 10» on two PCs is two findings, and one without advice says so.
    expect(line('Windows 10').textContent).toContain('Windows 10 (Kassa)');
    expect(line('Windows 10').textContent).toContain('Ingen tilråding enno.');
    // A theme says how it stands: it is no finding, and has no «Plan».
    const calm = div.querySelector('.funn-meir')!;
    expect(calm.textContent).toContain('Tema og det som er i orden (1)');
    expect(calm.textContent).toContain('Passord37 av 100');
    expect(calm.querySelectorAll('.funn-bryter')).toHaveLength(1);
  });

  it('filters by what is not taken on and by where it was found', async () => {
    data = findings([{ ...F12, highlight: 'h', in_report: true }, F14, TECH]);
    const div = await open();
    const seg = [...div.querySelectorAll('[aria-label="Vis funn"] button')];
    expect(seg.map((b) => b.textContent)).toEqual([
      'Alle 3',
      'Ikkje tekne vidare 2',
      'Undersøking 2',
      'Teknisk 1',
    ]);
    await press(seg[1]);
    expect(lines().map((l) => l.querySelector('b')?.textContent)).toEqual([
      '3 av 10 brukar ikkje MFA',
      'Windows 10 (Kassa)',
    ]);
    await press(seg[3]);
    expect(lines()).toHaveLength(1);
  });

  it('puts what is put right and what is in order apart, and says when there is nothing', async () => {
    const rows = [
      { ...F12, plan: { id: 'p', status: 'done' } },
      { ...F14, plan: { id: 'q', status: 'open' } },
      { ...TECH, level: 'ok' as const },
      THEME,
    ];
    expect(parts(rows)).toEqual({
      main: [rows[1]],
      done: [rows[0]],
      good: [rows[2], rows[3]],
      past: [],
    });
    data = findings([rows[0]!]);
    const div = await open();
    expect(div.querySelector('.funn-tomt b')?.textContent).toBe('Alt som vart funne, er retta.');
    expect(div.textContent).toContain('Retta (1)');
    view!.close();
    data = findings([], { rounds: [], round_pending: { name: 'Vinter 2027', open: true } });
    const none = await open();
    expect(none.querySelector('.funn-tomt b')?.textContent).toBe('Ingen funn enno.');
    expect(none.textContent).toContain('«Vinter 2027» er open. Funna kjem når runden er avslutta.');
  });

  it('says what privacy keeps back, without a number', async () => {
    const base = findings([F12, THEME]);
    data = {
      ...base,
      rounds: [
        {
          ...base.rounds[0]!,
          hidden_themes: 2,
          hidden_groups: [{ id: 'leiar', label: 'Leiarar' }],
        },
      ],
    };
    expect((await open()).querySelector('.funn-meir .under')?.textContent).toContain(
      'Grupper under tre personar blir aldri viste: 2 tema og gruppa «Leiarar» er ikkje med her.',
    );
  });

  it('asks for a decision about what must be followed up, and never for ever about the rest', () => {
    const bor = { ...F14, level: 'bor' as const };
    expect(asking([F12, bor])).toBe(1);
    expect(asking([bor, TECH, THEME])).toBe(2);
    expect(asking([{ ...bor, in_report: true }, TECH])).toBe(0);
    expect(asking([{ ...F12, plan: { id: 'p', status: 'open' } }, TECH])).toBe(0);
  });

  it('leads to the page of each source', () => {
    const page = (kind: FindingRow['kind'], id: string | null) =>
      sourcePage({ kind, source: { id, name: '', day: null } }, C);
    expect(page('theme', R)).toBe(`/admin/rounds/${R}/resultat`);
    expect(page('interview', 'i')).toBe('/admin/samtalar/i/oppsummering');
    expect(page('tech', 'g')).toBe(`/admin/clients/${C}/teknisk?gjennomgang=g`);
    expect(page('document', 'd')).toBe(`/admin/clients/${C}/dokument?fil=d`);
    expect(page('finding', null)).toBeNull();
  });
});

describe('«Rapport»', () => {
  it('goes on with what the finding is, and off with its highlight; the button keeps the focus', async () => {
    await open();
    const gate = pending();
    answer = async (path, method) => {
      if (method !== 'PUT') return null;
      await gate.wait;
      return json({ on: true });
    };
    const b = toggle('Rapport', F14.title)!;
    b.focus();
    act(() => b.click());
    await settle();
    // Being saved: it takes no second press, and nobody is thrown off the button.
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.disabled).toBe(false);
    act(() => b.click());
    data = findings([F12, { ...F14, highlight: 'h14', in_report: true }, TECH, THEME]);
    gate.release();
    for (let i = 0; i < 3; i++) await settle();
    expect(sent).toEqual([
      {
        path: `/api/admin/clients/${C}/findings/report`,
        method: 'PUT',
        body: { on: true, mark: { kind: 'finding', ref: { finding: 'f14' } } },
      },
    ]);
    expect(document.activeElement).toBe(toggle('Rapport', F14.title));
    expect(toggle('Rapport', F14.title)!.getAttribute('aria-pressed')).toBe('true');
    await press(toggle('Rapport', F14.title));
    expect(sent[1]!.body).toEqual({ on: false, highlight: 'h14' });
  });

  it('two pressed fast are saved one after the other, and a refusal is said', async () => {
    await open();
    answer = (path, method, body) =>
      method === 'PUT' && JSON.stringify(body).includes('f12')
        ? json({ message: 'Kjelda er ikkje tilgjengeleg lenger.' }, 400)
        : null;
    act(() => toggle('Rapport', F12.title)!.click());
    act(() => toggle('Rapport', F14.title)!.click());
    for (let i = 0; i < 4; i++) await settle();
    expect(sent.map((s) => JSON.stringify(s.body).match(/f1\d/)?.[0])).toEqual(['f12', 'f14']);
    expect(view!.div.querySelector('.funn-del [role="alert"]')?.textContent).toBe(
      'Kjelda er ikkje tilgjengeleg lenger.',
    );
  });

  it('what is out of the report can be deleted, with what was written for it named', async () => {
    data = findings([
      {
        ...F12,
        highlight: 'h12',
        saved: { version: '2026-12-20T10:00:00.000Z', fields: 'kommentar' },
      },
      { ...F14, highlight: 'h14', in_report: true },
      TECH,
    ]);
    const div = await open();
    expect(div.querySelectorAll('button[aria-label^="Slett:"]')).toHaveLength(1);
    await press(div.querySelector(`button[aria-label="Slett: ${F12.title}"]`));
    expect(dialog()!.textContent).toContain('har kommentar i kunderapporten. Det blir borte.');
    expect(sent).toEqual([]);
    await press(button(dialog()!, 'Slett'));
    expect(sent).toMatchObject([
      {
        path: `/api/admin/clients/${C}/highlights/h12?confirm=2026-12-20T10%3A00%3A00.000Z`,
        method: 'DELETE',
      },
    ]);
  });
});

describe('a report that is finished (2.41)', () => {
  const settled = { at: '2026-05-04T10:00:00.000Z', sent: true };
  const OLD = row('finding:old', {
    title: '9 av 12 brukar ikkje MFA',
    highlight: 'h-old',
    in_report: true,
    older: true,
    source: { id: R0, name: 'Tryggleik vår 2026', day: '2026-05-01' },
  });
  beforeEach(() => {
    data = findings([F12, F14, OLD], {
      report: { number: 1, included: 1, versions: 1, settled },
    });
    answer = (path, method) =>
      method === 'POST' && path.endsWith('/report/new') ? json({ number: 2 }) : null;
  });
  const NEW = { path: `/api/admin/clients/${C}/report/new`, method: 'POST', body: { number: 1 } };

  it('keeps what it was about apart, so only what was found since is chosen', async () => {
    const div = await open();
    expect(div.querySelectorAll('.funn-liste-alle')[0]!.textContent).not.toContain('9 av 12');
    expect(div.textContent).toContain('I rapporten som vart send 4. mai (1)');
    expect(button(div, 'Vel dei 2 som må følgjast opp')).toBeTruthy();
  });

  it('asks whether this is the next one, and starts it before the finding goes in', async () => {
    await open();
    await press(toggle('Rapport', F12.title));
    expect(dialog()!.textContent).toContain('Kunderapporten vart send 4. mai.');
    await press(button(dialog()!, 'Avbryt'));
    expect(sent).toEqual([]);
    await press(toggle('Rapport', F12.title));
    await press(button(dialog()!, 'Hald fram'));
    await settle();
    expect(sent).toMatchObject([
      NEW,
      { path: `/api/admin/clients/${C}/findings/report`, method: 'PUT', body: { on: true } },
    ]);
  });

  it('changes the one that is out when that is the answer', async () => {
    await open();
    await press(toggle('Rapport', F12.title));
    const same = dialog()!.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!;
    act(() => same.click());
    await press(button(dialog()!, 'Hald fram'));
    expect(sent.map((s) => s.method)).toEqual(['PUT']);
  });

  it('asks in the panel too, and does not ask when a finding is taken out', async () => {
    const div = await open();
    await press(button(div, 'Vel dei 2 som må følgjast opp'));
    await press(button(div, 'Til rapport og plan'));
    expect(dialog()!.textContent).toContain('Start ny rapport');
    answer = (path, method) =>
      method !== 'POST'
        ? null
        : json(path.endsWith('/new') ? { number: 2 } : { added: 2, unread: 0, asked: 2 });
    await press(button(dialog()!, 'Legg til 2 i rapport og plan'));
    expect(sent.map((s) => s.path)).toEqual([
      NEW.path,
      `/api/admin/clients/${C}/findings/measures`,
    ]);
    sent.length = 0;
    await press(toggle('Rapport', OLD.title));
    expect(dialog()).toBeNull();
    expect(sent).toMatchObject([{ method: 'PUT', body: { on: false, highlight: 'h-old' } }]);
  });
});

describe('«Til rapport og plan»', () => {
  it('takes every serious finding on in few presses, and sends what the screen showed', async () => {
    const div = await open();
    await press(button(div, 'Vel dei 2 som må følgjast opp'));
    expect(div.querySelector('.funn-valde')!.textContent).toContain('2 valde');
    await press(button(div, 'Til rapport og plan'));
    expect(dialog()!.querySelector('h2')?.textContent).toBe('2 tiltak til Daco');
    answer = (path, method) => (method === 'POST' ? json({ added: 2, unread: 0, asked: 2 }) : null);
    await press(button(dialog()!, 'Legg til 2 i rapport og plan'));
    expect(sent).toEqual([
      {
        path: `/api/admin/clients/${C}/findings/measures`,
        method: 'POST',
        body: {
          items: [F12, F14].map((r) => ({
            mark: { kind: 'finding', ref: r.ref },
            title: r.title,
            level: 'kritisk',
            advice: 'Gjer noko med det.',
            why: '',
            text: 'Gjer noko med det.',
          })),
        },
      },
    ]);
    expect(dialog()).toBeNull();
    expect(div.querySelector('.funn-valde')).toBeNull();
  });

  it('shows what the client reads and what is only for us, and sends the words that were read', async () => {
    data = findings([
      row('finding:f8', { why: 'Eitt passord opnar mange dører.', note: 'Pilot først.' }),
    ]);
    await open();
    await press(toggle('Plan', 'Funn finding:f8'));
    const text = dialog()!.textContent;
    expect(text).toContain('Kunden les òg: Eitt passord opnar mange dører.');
    expect(text).toContain('Til oss: Pilot først.');
    answer = (path, method) => (method === 'POST' ? json({ added: 1, unread: 0, asked: 1 }) : null);
    await press(button(dialog()!, 'Legg til 1 i rapport og plan'));
    expect(sent[0]!.body).toMatchObject({ items: [{ why: 'Eitt passord opnar mange dører.' }] });
  });

  it('asks for the words nobody has written, and keeps what is typed when the panel closes', async () => {
    const div = await open();
    await press(toggle('Plan', TECH.title));
    expect(dialog()!.querySelector('label')?.textContent).toBe('Windows 10 (Kassa)');
    await press(button(dialog()!, 'Legg til 1 i rapport og plan'));
    expect(sent).toEqual([]);
    const field = () => dialog()!.querySelector('textarea')!;
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field());
    type(field(), 'Byt PC-en.');
    await press(dialog()!.querySelector('button[aria-label="Lukk"]'));
    await press(toggle('Plan', TECH.title));
    expect(field().value).toBe('Byt PC-en.');
    // Another finding goes on meanwhile: this text, and what is chosen, stays.
    await press(dialog()!.querySelector('button[aria-label="Lukk"]'));
    await press(line('Windows 10').querySelector('input'));
    await press(toggle('Plan', F12.title));
    answer = (path, method) => (method === 'POST' ? json({ added: 1, unread: 0, asked: 1 }) : null);
    await press(button(dialog()!, 'Legg til 1 i rapport og plan'));
    expect(div.querySelector('.funn-valde')!.textContent).toContain('1 valde');
    await press(toggle('Plan', TECH.title));
    expect(field().value).toBe('Byt PC-en.');
  });

  it('when somebody else has changed it, says so, reads it again, and shows both texts', async () => {
    await open();
    await press(toggle('Plan', F12.title));
    type(dialog()!.querySelector('textarea')!, 'Mitt tiltak.');
    answer = (path, method) => {
      if (method !== 'POST') return null;
      data = findings([{ ...F12, highlight: 'h12', advice: 'Tiltaket til Bjarte.' }, F14, TECH]);
      return json({ message: 'Noko er endra sidan du opna lista.' }, 409);
    };
    await press(button(dialog()!, 'Legg til 1 i rapport og plan'));
    for (let i = 0; i < 2; i++) await settle();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain('Noko er endra');
    expect(dialog()!.querySelector('textarea')!.value).toBe('Mitt tiltak.');
    expect(dialog()!.textContent).toContain('I rapporten står det no: «Tiltaket til Bjarte.»');
  });

  it('a measure that is agreed is not pressed again, and one that was dropped says so', async () => {
    data = findings([
      { ...F12, plan: { id: 'p', status: 'open' } },
      { ...F14, plan: { id: 'q', status: 'dropped' } },
    ]);
    const div = await open();
    expect(toggle('Plan', F12.title)).toMatchObject({ disabled: true });
    expect(toggle('Plan', F12.title)!.getAttribute('aria-pressed')).toBe('true');
    expect(toggle('Ikkje i planen', F14.title)!.getAttribute('aria-pressed')).toBe('false');
    expect(div.textContent).not.toContain('som må følgjast opp');
  });
});

describe('the follow-up at a seminar (2.17)', () => {
  it('stands on the finding by its rule, also when it was given at an older release', async () => {
    await open();
    const f12 = line('4 av 10').querySelector('.oppfolging')!;
    expect(f12.querySelector('.chip')?.textContent).toBe('I seminar');
    expect(f12.querySelector('a')?.getAttribute('href')).toBe('/admin/seminars/s1');
    expect(f12.textContent).toContain('Endra av Syntetisk admin 17. okt. 2026');
    // An open one only offers the seminar; other sources have none.
    expect(line('3 av 10').querySelector('.oppfolging')?.textContent).toBe('Ta opp på seminar');
    expect(line('Windows 10').querySelector('.oppfolging')).toBeNull();
  });

  it('a change goes to the saved finding, and the focus comes back', async () => {
    await open();
    const item = line('3 av 10');
    await press(button(item, 'Ta opp på seminar'));
    const select = item.querySelector('select')!;
    expect(document.activeElement).toBe(select);
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Open',
      'I seminar: Phishing og falske fakturaer (12. nov. 2026)',
      'Ferdig',
    ]);
    expect(button(item, 'Lagre').disabled).toBe(true);
    type(select, 'seminar:s1');
    // New answers read every list again: the open editor and its choice stay.
    await act(async () => view!.client.invalidateQueries());
    await settle();
    expect(line('3 av 10').querySelector('select')).toBe(select);
    expect(select.value).toBe('seminar:s1');
    await press(button(item, 'Lagre'));
    expect(sent).toEqual([
      {
        path: '/api/admin/findings/saved-f14/status',
        method: 'PUT',
        body: { status: 'in_seminar', seminar: 's1' },
      },
    ]);
    expect(line('3 av 10').querySelector('select')).toBeNull();
    expect(document.activeElement?.closest('.oppfolging')).toBe(
      line('3 av 10').querySelector('.oppfolging'),
    );
  });

  it('«Avbryt» changes nothing', async () => {
    await open();
    await press(button(line('4 av 10'), 'Endre status'));
    await press(button(line('4 av 10'), 'Avbryt'));
    expect(line('4 av 10').querySelector('select')).toBeNull();
    expect(document.activeElement).toBe(button(line('4 av 10'), 'Endre status'));
    expect(sent).toEqual([]);
  });

  it('a finding the new release no longer has keeps its status and its own editor', async () => {
    const dropped = { text: 'kjenner ingen rutine for å stoppe ei IT-hending' };
    follows = [
      follow('f5', { status: 'in_seminar', seminar: at, dropped }),
      follow('f1', { round: R0, status: 'in_seminar', dropped: { text: 'ein annan runde' } }),
    ];
    const div = await open();
    const items = [...div.querySelectorAll<HTMLElement>('.kunde-funn-utfalne li')];
    expect(items).toHaveLength(1);
    expect(items[0]!.textContent).toContain(dropped.text);
    await press(button(items[0]!, 'Endre status'));
    type(items[0]!.querySelector('select')!, 'closed');
    await press(button(items[0]!, 'Lagre'));
    expect(sent[0]).toMatchObject({ body: { status: 'closed', seminar: 's1' } });
  });

  it('says it when the statuses cannot be read', async () => {
    answer = (path) =>
      path.endsWith('/finding-status')
        ? json({ message: 'Statusen kan ikkje lesast no.' }, 400)
        : null;
    expect((await open()).querySelector('.funn-del [role="alert"]')?.textContent).toBe(
      'Statusen kan ikkje lesast no.',
    );
  });

  it('done keeps the seminar the finding was taken up at; open drops it', () => {
    const [a, b] = [follow('a', { status: 'in_seminar', seminar: at }), follow('b')];
    expect(statusBody('closed', a)).toEqual({ status: 'closed', seminar: 's1' });
    expect(statusBody('closed', b)).toEqual({ status: 'closed' });
    expect(statusBody('open', a)).toEqual({ status: 'open' });
    expect(statusBody('seminar:s2', b)).toEqual({ status: 'in_seminar', seminar: 's2' });
  });
});

describe('from a seminar, and from older addresses', () => {
  it('opens on the round that was asked for, with the focus', async () => {
    rounds = [
      round(R, 'Tryggleik haust 2026', '2026-11-02T10:00:00.000Z'),
      round(R0, 'Tryggleik vår 2026', '2026-05-04T10:00:00.000Z'),
    ];
    const div = await open(`?runde=${R0}&fokus=1`);
    expect(asked).toContain(`/api/admin/clients/${C}/findings?round=${R0}`);
    const choice = div.querySelector<HTMLSelectElement>(
      'select[aria-label="Vis funn frå undersøkinga"]',
    )!;
    expect(choice.value).toBe(R0);
    expect([...choice.options].map((o) => o.textContent)).toEqual([
      'Siste undersøking',
      'Tryggleik haust 2026',
      'Tryggleik vår 2026',
    ]);
    expect(document.activeElement).toBe(div.querySelector('.funn-del'));
    view!.close();
    // The focus stays where the person put it while the findings loaded.
    const field = document.createElement('input');
    field.dataset.testField = '';
    document.body.appendChild(field);
    view = mount(<KundePage id={C} tab="funn" search={`?runde=${R0}&fokus=1`} />, true);
    field.focus();
    for (let i = 0; i < 4; i++) await settle();
    expect(document.activeElement).toBe(field);
  });

  it('has no choice of round while there is one, and takes no focus on its own', async () => {
    const div = await open();
    expect(div.querySelector('select[aria-label="Vis funn frå undersøkinga"]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('old addresses lead to «Funn»', () => {
    const base = `/admin/clients/${C}`;
    expect(moved(`${base}/innsikt`, '')).toBe(`${base}/funn`);
    expect(moved(base, '?funn')).toBe(`${base}/funn?fokus=1`);
    expect(moved(base, `?runde=${R}`)).toBe(`${base}/funn?runde=${R}&fokus=1`);
    expect(moved(base, '')).toBeNull();
    expect(moved(`${base}/funn`, `?runde=${R}`)).toBeNull();
  });
});
