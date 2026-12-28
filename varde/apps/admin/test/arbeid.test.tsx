// The work panel (2.35): what the button of a line does — a message copied and marked as sent, a deadline moved,
// a measure followed up, the reports of a round one after the other, a round started, «Gjort i dag» — with the
// way back, on to the next of the same kind, and never past the gates that were there before.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Arbeid } from '../src/arbeid.js';
import { newest } from '../src/arbeid-start.js';
import type { Act, Job } from '../src/idag-saker.js';
import { TingRad } from '../src/ting-rad.js';
import type { ClientReport } from '../src/report-texts.js';
import { Toasts } from '../src/shell.js';
import { todayValue } from '../src/overview.js';
import { button, mount, pending, settle } from './support.js';

const rc = (id: string, name: string, over: object = {}) => ({
  id,
  client_id: `c-${id}`,
  client: { name },
  status: 'open',
  deadline: '2026-12-26T00:00:00.000Z',
  released: false,
  ...over,
});
const sentAt = '2026-12-01T10:00:00.000Z';
let rounds: { id: string; name: string; status: string; round_clients: ReturnType<typeof rc>[] }[];
let actions: Record<string, unknown>[];
let activities: Record<string, unknown>[];
let refuse: string | null;
const sent: { path: string; method: string; body: Record<string, unknown> }[] = [];
const copied: string[] = [];
const print = vi.fn();
let gate: ReturnType<typeof pending> | null;
let respondents = 9;
/** Requests without an answer yet, but for the one a test holds at the gate. */
let asking = 0;
let view: ReturnType<typeof mount> | undefined;
const reportOf = (id: string, lang: string): Partial<ClientReport> => ({
  client: { name: rounds.flatMap((r) => r.round_clients).find((c) => c.id === id)!.client.name },
  round: {
    id: 'closed',
    name: 'Haust 2026',
    type: 'regular',
    opened: '2026-10-01',
    closed: '2026-11-02',
  },
  template: 'tryggleik',
  lang: lang as 'nn',
  languages: ['nn', 'en'],
  generated: '2026-12-23',
  contact: { name: 'Test', phone: '0', email: 'test@example.test', hours: {} },
  respondents,
  zone: null,
  findings: [],
  questions: [],
  comparison: null,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T09:00:00'));
  rounds = [
    {
      id: 'open',
      name: 'Tryggleik desember',
      status: 'open',
      round_clients: [
        rc('a', 'Dalen Bygg AS'),
        rc('b', 'Lusterfrukt SA'),
        rc('late', 'Strandkroa', { deadline: '2026-12-21T00:00:00.000Z' }),
      ],
    },
    {
      id: 'closed',
      name: 'Haust 2026',
      status: 'closed',
      round_clients: ['Bremuseet', 'Elvebakken', 'Fjordhuset'].map((n, i) =>
        rc(`r${i}`, n, { status: 'closed', released: true, report_has_results: true }),
      ),
    },
  ];
  rounds[1]!.round_clients.push(rc('few', 'Få svar AS', { released: true }));
  actions = ['Slå på MFA', 'Byt ruter'].map((title, i) => ({
    id: `m${i}`,
    title,
    party: 'vardahei',
    person: '',
    due_on: '2026-12-11',
    status: 'open',
    outcome: '',
    done_on: null,
    version: 'v1',
  }));
  activities = ['Kaikanten', 'Vikøyri'].map((name, i) => ({
    id: `o${i}`,
    kind: 'runde',
    title: 'Undersøking blant tilsette',
    template: { id: 't', key: 'tryggleik', name: null },
    every_months: 6,
    next_on: '2026-12-27',
    last_on: '2026-06-27',
    planned_on: '2026-01-10',
    next: '2026-12-27',
    state: 'soon',
    version: 'v1',
    client: { id: `k${i}`, name },
  }));
  refuse = null;
  respondents = 9;
  gate = null;
  sent.length = copied.length = 0;
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { writeText: (t: string) => (copied.push(t), Promise.resolve()) },
  });
  print.mockClear();
  vi.stubGlobal('print', print);
  const answer = async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') {
      const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
      sent.push({ path, method, body });
      if (gate) {
        asking--;
        await gate.wait;
        asking++;
      }
      if (refuse) return new Response(JSON.stringify({ message: refuse }), { status: 409 });
      const moved = /round-clients\/(\w+)\/deadline$/.exec(path)?.[1];
      for (const c of rounds.flatMap((r) => r.round_clients))
        if (c.id === moved) c.deadline = `${body['deadline'] as string}T00:00:00.000Z`;
      const mark = /round-clients\/(\w+)\/sent$/.exec(path)?.[1];
      for (const c of rounds.flatMap((r) => r.round_clients))
        if (c.id === mark)
          Object.assign(c, { [`${body['kind'] as string}_sent_at`]: body['sent'] ? sentAt : null });
      return new Response(JSON.stringify({ version: 'v2', id: 'new' }));
    }
    const report = /round-clients\/(\w+)\/report(?:\?lang=(\w+))?$/.exec(path);
    const reads: Record<string, unknown> = {
      '/api/admin/rounds': rounds,
      '/api/admin/rounds/open/progress': {
        clients: [
          { round_client_id: 'a', responses_total: 7 },
          { round_client_id: 'late', responses_total: 4 },
        ],
      },
      '/api/admin/clients/k/plan': { client: { id: 'k', name: 'Dalen Bygg AS' }, actions },
      '/api/admin/activities': activities,
      '/api/admin/clients/k0/activities': { activities, other: [] },
      '/api/admin/versions': [
        { id: 'v-old', version_no: 1, template: { key: 'tryggleik', name: 'Tryggleik' } },
        { id: 'v-new', version_no: 2, template: { key: 'tryggleik', name: 'Tryggleik' } },
        { id: 'v-ki', version_no: 4, template: { key: 'ki', name: 'KI' } },
      ],
      '/api/admin/sprak': {},
    };
    const body = report
      ? reportOf(report[1]!, report[2] ?? 'nn')
      : path.includes('/invitation?')
        ? {
            languages: ['nn', 'en'],
            lang: path.slice(-2),
            text: `Invitasjon ${path.slice(-2)}`,
            link: 'https://x.test/r?c=1',
          }
        : reads[path];
    return new Response(JSON.stringify(body ?? {}));
  };
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    asking++;
    return answer(path, init).finally(() => asking--);
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.title = '';
});

const word: Record<Job['type'], string> = {
  message: 'Påminning',
  deadline: 'Steng eller flytt',
  client: 'Meir',
  measure: 'Oppdater',
  report: 'Les og send',
  start: 'Start runde',
};
const line = (own: Act) => ({
  key: 'line',
  to: '/admin/x',
  nar: 0 as const,
  icon: 'flagg' as const,
  who: 'Dalen Bygg AS',
  title: 'Fristen er laurdag',
  text: '7 svar',
  act: own,
});
async function start(own: Act | Job, where = '/admin') {
  const it = 'type' in own ? { word: word[own.type], job: own } : own;
  const page = (w: string) => (
    <Toasts>
      <main>
        <h1>I dag</h1>
        <Arbeid where={w}>
          <TingRad t={line(it)} first />
        </Arbeid>
      </main>
    </Toasts>
  );
  view = mount(page(where), true);
  await press(view.div.querySelector('.ting .btn'));
  // The panels are a file of their own.
  await quiet(() => !('job' in it) || dialog() !== null);
  return { go: (w: string) => view!.rerender(page(w)) };
}
const dialog = () => view!.div.querySelector<HTMLElement>('[role="dialog"]');
/** Every answer is there: a busy machine shows the panel before them, with «kunden» for the name (CI, 26.12). By the
 * real clock: `vi.waitFor` moves the one these tests set on a little with every look. */
async function quiet(there = () => true) {
  const ready = () => there() && asking === 0;
  const end = performance.now() + 10_000;
  for (let still = 0; still < 2 && performance.now() < end; still = ready() ? still + 1 : 0)
    await settle();
  expect(ready()).toBe(true);
}
const press = async (b: Element | null) => {
  if (!b) throw new Error('missing');
  act(() => (b as HTMLElement).click());
  await quiet();
};
const name = () => dialog()?.querySelector('h2')?.textContent;
const type = (el: Element | null, value: string) =>
  act(() => {
    const proto = el instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el!.dispatchEvent(new Event('input', { bubbles: true }));
  });
const toasts = () => [...view!.div.querySelectorAll('.toast')].map((t) => t.textContent);

describe('a message', () => {
  it('is copied as it stands on the screen, marked as sent, and the next one is there', async () => {
    await start({ type: 'message', kind: 'reminder', rc: 'a', queue: ['a', 'b'] });
    expect(name()).toBe('Påminning til Dalen Bygg AS');
    expect(dialog()!.textContent).toContain('Frist 26. desember. 7 svar i «Tryggleik desember».');
    const field = () => dialog()!.querySelector('textarea')!;
    expect(field().value).toMatch(/^Hugs å svare på undersøkinga innan 26\. desember/);
    type(field(), 'Hei! Hugs å svare.');
    // Another language has its own words; what was typed is there when one comes back.
    await press(button(dialog()!, 'English'));
    expect(field().value).toMatch(/^A reminder/);
    await press(button(dialog()!, 'Nynorsk'));
    await press(button(dialog()!, 'Kopier teksten'));
    expect(copied).toEqual(['Hei! Hugs å svare.']);
    vi.setSystemTime(new Date('2026-12-23T09:01:00'));
    expect(sent).toEqual([]);
    await press(button(dialog()!, 'Merk som sendt, vis Lusterfrukt SA'));
    expect(sent).toEqual([
      {
        path: '/api/admin/round-clients/a/sent',
        method: 'PUT',
        body: { kind: 'reminder', sent: true },
      },
    ]);
    // In the panel, where it covers nothing, with the way back; the new text is nobody's typed one.
    expect(name()).toBe('Påminning til Lusterfrukt SA');
    expect(dialog()!.querySelector('.arb-sagt')?.textContent).toContain('Dalen Bygg AS er merkt');
    expect(field().value).toMatch(/^Hugs å svare/);
    expect(toasts()).toEqual([]);
    await press(button(dialog()!, 'Angre'));
    expect(sent[1]!.body).toEqual({ kind: 'reminder', sent: false });
    expect(name()).toBe('Påminning til Dalen Bygg AS');
  });

  it('the last one closes the panel; one that was sent before has no «Angre» that would lose it', async () => {
    rounds[0]!.round_clients[1] = rc('b', 'Lusterfrukt SA', { reminder_sent_at: sentAt });
    await start({ type: 'message', kind: 'reminder', rc: 'b', queue: ['b'] });
    await press(button(dialog()!, 'Alt sendt'));
    expect(dialog()).toBeNull();
    expect(toasts()).toEqual(['Påminninga til Lusterfrukt SA er merkt som send.']);
  });

  it('a double press copies, and does not mark as sent what nobody has sent yet', async () => {
    await start({ type: 'message', kind: 'reminder', rc: 'a' });
    const go = button(dialog()!, 'Kopier teksten');
    act(() => go.click());
    await settle();
    // The same button, so the focus stays where it was; the second half of the press does nothing.
    expect(go.textContent).toBe('Merk som sendt');
    await press(go);
    expect(sent).toEqual([]);
    vi.setSystemTime(new Date('2026-12-23T09:00:01'));
    await press(go);
    expect(sent).toHaveLength(1);
  });

  it('one that somebody else has taken is not asked for again, neither here nor as the next', async () => {
    await start({ type: 'message', kind: 'invitation', rc: 'a', queue: ['a', 'b', 'late'] });
    expect(() => button(dialog()!, 'Alt sendt')).not.toThrow();
    rounds[0]!.round_clients[0] = rc('a', 'Dalen Bygg AS', { invitation_sent_at: sentAt });
    rounds[0]!.round_clients[1] = rc('b', 'Lusterfrukt SA', { invitation_sent_at: sentAt });
    await act(async () => view!.client.invalidateQueries({ queryKey: ['rounds'] }));
    await settle();
    expect(dialog()!.querySelector('.panel-fot')?.textContent).toBe(
      'Invitasjonen vart merkt som send 1. desember.Vis Strandkroa',
    );
    await press(button(dialog()!, 'Vis Strandkroa'));
    expect(name()).toBe('Invitasjon til Strandkroa');
    expect(sent).toEqual([]);
  });

  it('what is typed is there when the panel is opened again, until it is sent', async () => {
    await start({ type: 'message', kind: 'reminder', rc: 'a' });
    type(dialog()!.querySelector('textarea'), 'Halvferdig');
    await press(dialog()!.querySelector('button[aria-label="Lukk"]'));
    await press(view!.div.querySelector('.ting .btn'));
    expect(dialog()!.querySelector('textarea')!.value).toBe('Halvferdig');
    await press(button(dialog()!, 'Alt sendt'));
    await press(button(view!.div, 'Angre'));
    await press(view!.div.querySelector('.ting .btn'));
    expect(dialog()!.querySelector('textarea')!.value).toMatch(/^Hugs å svare/);
  });

  it('a refusal is said in the panel, and nothing is gone', async () => {
    refuse = 'Kunden er ikkje opna for svar enno.';
    await start({ type: 'message', kind: 'invitation', rc: 'a' });
    type(dialog()!.querySelector('textarea'), 'Eigen tekst');
    await press(button(dialog()!, 'Alt sendt'));
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe(refuse);
    expect(dialog()!.querySelector('textarea')!.value).toBe('Eigen tekst');
    expect(button(dialog()!, 'Alt sendt').disabled).toBe(false);
  });
});

describe('a deadline that is over', () => {
  const open = () => start({ type: 'deadline', rc: 'late' });
  const choose = (text: string) =>
    press(
      [...dialog()!.querySelectorAll('label')]
        .find((l) => l.textContent?.startsWith(text))!
        .querySelector('input'),
    );
  it('is moved, and moved back', async () => {
    await open();
    expect(name()).toBe('Strandkroa: fristen er ute');
    await choose('Flytt til onsdag 30. desember');
    await press(button(dialog()!, 'Flytt fristen'));
    expect(sent[0]).toMatchObject({
      path: '/api/admin/round-clients/late/deadline',
      method: 'PATCH',
      body: { deadline: '2026-12-30' },
    });
    expect(toasts()[0]).toContain('Ny frist for Strandkroa: onsdag 30. desember.');
    await press(button(view!.div, 'Angre'));
    expect(sent[1]!.body).toEqual({ deadline: '2026-12-21' });
  });
  it('is not moved back over the day somebody else has set since', async () => {
    await open();
    await press(button(dialog()!, 'Flytt fristen'));
    rounds[0]!.round_clients[2]!.deadline = '2027-01-06T00:00:00.000Z';
    await press(button(view!.div, 'Angre'));
    expect(sent).toHaveLength(1);
    expect(toasts().at(-1)).toContain('Fristen er endra på ein annan skjerm sidan.');
  });
  it('one that is moved on another screen is not decided once more', async () => {
    await open();
    rounds[0]!.round_clients[2]!.deadline = '2027-01-06T00:00:00.000Z';
    await act(async () => view!.client.invalidateQueries({ queryKey: ['rounds'] }));
    await settle();
    expect(name()).toBe('Strandkroa');
    expect(dialog()!.textContent).toContain('Fristen er alt flytta til onsdag 6. januar 2027.');
    expect(() => button(dialog()!, 'Flytt fristen')).toThrow();
    await press(button(dialog()!, 'Lukk'));
    expect(dialog()).toBeNull();
  });
  it('another day has to be a day that comes', async () => {
    await open();
    await choose('Vel ein annan dag');
    await press(button(dialog()!, 'Flytt fristen'));
    expect(sent).toEqual([]);
    expect(dialog()!.textContent).toContain('Vel i dag eller seinare.');
    expect(document.activeElement).toBe(dialog()!.querySelector('input[type="date"]'));
  });
  it('closing says that it is for good, and offers no way back', async () => {
    await open();
    await choose('Steng for svar');
    expect(dialog()!.textContent).toContain('kan ikkje opnast att i denne runden');
    await press(dialog()!.querySelector('.panel-fot .btn'));
    expect(sent.map((s) => s.path)).toEqual(['/api/admin/round-clients/late/close']);
    expect(toasts()).toEqual(['Strandkroa er stengd for svar.']);
  });
});

describe('a measure', () => {
  const open = () => start({ type: 'measure', client: 'k', ids: ['m0', 'm1'] });
  it('asks what was done, saves it with today, and goes on to the next of the client', async () => {
    await open();
    expect(name()).toBe('Slå på MFA');
    await press(button(dialog()!, 'Lagre, vis neste'));
    expect(sent).toEqual([]);
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain('Kunden ser det');
    type(dialog()!.querySelector('textarea'), ' Slått på for alle. ');
    await press(button(dialog()!, 'Lagre, vis neste'));
    expect(sent[0]).toEqual({
      path: '/api/admin/clients/k/plan/actions/m0',
      method: 'PUT',
      body: {
        version: 'v1',
        status: 'done',
        outcome: 'Slått på for alle.',
        done_on: '2026-12-23',
      },
    });
    expect(name()).toBe('Byt ruter');
    expect(dialog()!.querySelector('textarea')!.value).toBe('');
    await press(button(dialog()!, 'Angre'));
    expect(sent[1]!.body).toEqual({
      version: 'v2',
      status: 'open',
      outcome: '',
      due_on: '2026-12-11',
    });
  });
  it('one that goes on gets a new day', async () => {
    await open();
    await press(dialog()!.querySelectorAll('input[type="radio"]')[1]!);
    expect(dialog()!.textContent).toContain('Fristen er over.');
    type(dialog()!.querySelector('input[type="date"]'), '2027-01-15');
    await press(button(dialog()!, 'Lagre, vis neste'));
    expect(sent[0]!.body).toEqual({ version: 'v1', status: 'doing', due_on: '2027-01-15' });
  });
});

describe('a measure on two screens', () => {
  it('is saved against what it was when somebody began, and what it is now is shown', async () => {
    await start({ type: 'measure', client: 'k', ids: ['m0', 'm1'] });
    type(dialog()!.querySelector('textarea'), 'Slått på.');
    // Bjarte gives it another day meanwhile; the live event brings it here before «Lagre».
    actions[0] = { ...actions[0], due_on: '2027-02-01', version: 'v7' };
    await act(async () => view!.client.invalidateQueries({ queryKey: ['innsikt'] }));
    await settle();
    refuse = 'Bjarte har endra tiltaket sidan du opna det.';
    await press(button(dialog()!, 'Lagre, vis neste'));
    expect(sent[0]!.body['version']).toBe('v1');
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe(refuse);
    expect(dialog()!.querySelector('textarea')!.value).toBe('Slått på.');
    // Seen, the next press is of what stands there now.
    refuse = null;
    await press(button(dialog()!, 'Lagre, vis neste'));
    expect(sent[1]!.body['version']).toBe('v7');
  });
  it('one that is settled already says how, and leads on', async () => {
    actions[0] = { ...actions[0], status: 'accepted', outcome: 'Leiaren vil vente.' };
    await start({ type: 'measure', client: 'k', ids: ['m0', 'm1'] });
    expect(dialog()!.textContent).toContain('Status er alt sett: akseptert risiko.');
    expect(dialog()!.textContent).toContain('«Leiaren vil vente.»');
    expect(dialog()!.querySelector('textarea')).toBeNull();
    await press(button(dialog()!, 'Vis neste'));
    expect(name()).toBe('Byt ruter');
    expect(sent).toEqual([]);
  });
  it('what was written about how it was done stays while it is not done', async () => {
    await start({ type: 'measure', client: 'k', ids: ['m0'] });
    type(dialog()!.querySelector('textarea'), 'Halvparten er slått på.');
    await press(dialog()!.querySelectorAll('input[type="radio"]')[1]!);
    await press(button(dialog()!, 'Lagre'));
    await press(view!.div.querySelector('.ting .btn'));
    expect(dialog()!.querySelector('textarea')!.value).toBe('Halvparten er slått på.');
  });
});

describe('the reports of a round', () => {
  const open = (id = 'r0') => start({ type: 'report', round: 'closed', rc: id });
  const read = () => dialog()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const save = () => button(dialog()!, 'Lagre som PDF');
  it('each is read before it is saved, and saved before it is marked; then the next is there', async () => {
    await open();
    expect(name()).toBe('Rapport til Bremuseet');
    expect(document.title).toBe('Rapport Bremuseet Haust 2026');
    // The one with too few answers has no report to send.
    expect(
      [...dialog()!.querySelectorAll('[aria-label="Kundar i runden"] button')].map(
        (b) => b.textContent,
      ),
    ).toEqual(['Bremuseet', 'Elvebakken', 'Fjordhuset']);
    expect(save().disabled).toBe(true);
    expect(() => button(dialog()!, 'Merk som sendt, vis Elvebakken')).toThrow();
    await press(read());
    await press(save());
    expect(print).toHaveBeenCalledTimes(1);
    // What is printed is that sheet alone, beside everything else on the page.
    expect(document.querySelector('body > .arb-utskrift')?.textContent).toContain('Bremuseet');
    await press(button(dialog()!, 'Merk som sendt, vis Elvebakken'));
    expect(sent).toMatchObject([
      { path: '/api/admin/round-clients/r0/sent', body: { kind: 'report', sent: true } },
    ]);
    expect(name()).toBe('Rapport til Elvebakken');
    // The next is another sheet: nobody has read it yet.
    expect(read().checked).toBe(false);
    expect(save().disabled).toBe(true);
    expect(document.querySelector('body > .arb-utskrift')).toBeNull();
  });
  it('another language is read again, and a client passed over comes last, not never', async () => {
    await open('r1');
    await press(read());
    await press(button(dialog()!, 'English'));
    expect(read().checked).toBe(false);
    await press(read());
    await press(save());
    await press(button(dialog()!, 'Merk som sendt, vis Fjordhuset'));
    await press(read());
    await press(save());
    await press(button(dialog()!, 'Merk som sendt, vis Bremuseet'));
    await press(read());
    await press(save());
    await press(button(dialog()!, 'Merk som sendt'));
    expect(dialog()).toBeNull();
    expect(document.querySelector('body > .arb-utskrift')).toBeNull();
    expect(document.title).toBe('');
    expect(sent.map((s) => s.path.split('/')[4])).toEqual(['r1', 'r2', 'r0']);
  });
  it('a client chosen in the row goes on to the one that was passed, and «Angre» comes back to it', async () => {
    await open('r0');
    await press(button(dialog()!, 'Elvebakken'));
    await press(read());
    await press(save());
    await press(button(dialog()!, 'Merk som sendt, vis Fjordhuset'));
    await press(button(dialog()!, 'Angre'));
    expect(name()).toBe('Rapport til Elvebakken');
    await press(read());
    await press(save());
    await press(button(dialog()!, 'Merk som sendt, vis Fjordhuset'));
    await press(read());
    await press(save());
    // Back to the one it was opened on: it is a new panel, and works.
    await press(button(dialog()!, 'Merk som sendt, vis Bremuseet'));
    expect(name()).toBe('Rapport til Bremuseet');
    await press(read());
    expect(save().disabled).toBe(false);
    await press(save());
    await press(button(dialog()!, 'Merk som sendt'));
    expect(dialog()).toBeNull();
  });
  it('other numbers under the same name are read again', async () => {
    await open();
    await press(read());
    respondents = 10;
    await act(async () => view!.client.invalidateQueries({ queryKey: ['report'] }));
    await settle();
    expect(read().checked).toBe(false);
    expect(save().disabled).toBe(true);
    // Nor by the browser's own «Skriv ut».
    expect(document.querySelector('body > .arb-utskrift')).toBeNull();
  });
  it('one that is sent says so, and has nothing more to press', async () => {
    rounds[1]!.round_clients[0] = {
      ...rounds[1]!.round_clients[0]!,
      report_sent_at: sentAt,
    } as never;
    await open();
    expect(dialog()!.querySelector('.panel-fot')?.textContent).toContain('Sendt 1. desember');
    expect(dialog()!.querySelector('input[type="checkbox"]')).toBeNull();
    await press(button(dialog()!, 'Vis Elvebakken'));
    expect(name()).toBe('Rapport til Elvebakken');
  });
});

describe('a survey that is due', () => {
  it('is one round for the clients that are chosen, with the newest version of its survey', async () => {
    await start({ type: 'start', activities: ['o0', 'o1'] });
    expect(name()).toBe('Start undersøking blant tilsette');
    const field = (label: string) =>
      [...dialog()!.querySelectorAll('label')]
        .find((l) => l.querySelector('span')?.textContent === label)!
        .querySelector<HTMLInputElement>('input, select')!;
    expect(field('Namn på runden').value).toBe('Undersøking blant tilsette, desember 2026');
    expect(field('Skjema').value).toBe('v-new');
    expect(field('Frist for svar').value).toBe('2027-01-13');
    await press(dialog()!.querySelectorAll('input[type="checkbox"]')[1]!);
    await press(button(dialog()!, 'Opne for svar'));
    expect(sent).toEqual([
      {
        path: '/api/admin/rounds/launch',
        method: 'POST',
        body: {
          name: 'Undersøking blant tilsette, desember 2026',
          template_version_id: 'v-new',
          open: true,
          clients: [{ client_id: 'k0', deadline: '2027-01-13' }],
        },
      },
    ]);
    expect(toasts()[0]).toContain('er open hos 1 kunde.Hent invitasjonane');
  });
  it('another survey is never filled in for one that is not published', async () => {
    activities = activities.map((a) => ({
      ...a,
      template: { id: 'x', key: 'utkast', name: null },
    }));
    await start({ type: 'start', activities: ['o0'] });
    expect(dialog()!.querySelector('select')!.value).toBe('');
    expect(dialog()!.textContent).toContain('Skjemaet som var planlagt, er ikkje publisert enno.');
    await press(button(dialog()!, 'Opne for svar'));
    expect(sent).toEqual([]);
  });
  it('is not started while something is missing, and never twice', async () => {
    activities = activities.map((a) => ({ ...a, template: null }));
    await start({ type: 'start', activities: ['o0', 'o1'] });
    await press(button(dialog()!, 'Opne for svar'));
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe('Vel skjemaet.');
    expect(sent).toEqual([]);
    const select = dialog()!.querySelector('select')!;
    act(() => {
      select.value = 'v-ki';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    gate = pending();
    const go = button(dialog()!, 'Opne for svar');
    act(() => go.click());
    act(() => go.click());
    gate.release();
    await settle();
    expect(sent).toHaveLength(1);
  });
  it('knows the newest version of each survey, the one that is asked for first', () => {
    const v = (id: string, key: string, version_no: number) =>
      ({ id, version_no, template: { key } }) as never;
    expect(newest([v('a', 'x', 1), v('b', 'y', 9), v('c', 'x', 3)], 'x').map((x) => x.id)).toEqual([
      'c',
      'b',
    ]);
  });
});

describe('at once, and on the page', () => {
  it('«Gjort i dag» counts from today, and «Angre» gives the day back', async () => {
    await start({ word: 'Gjort i dag', done: { client: 'k0', activity: 'o0', title: 'Øving' } });
    expect(sent[0]).toMatchObject({
      path: '/api/admin/clients/k0/activities/o0',
      body: { version: 'v1', last_on: todayValue(), next_on: null },
    });
    expect(toasts()).toEqual(['«Øving» er merkt som gjort i dag.Angre']);
    await press(button(view!.div, 'Angre'));
    expect(sent[1]!.body).toEqual({
      version: 'v2',
      last_on: '2026-06-27',
      next_on: '2026-12-27',
      planned_on: '2026-01-10',
    });
  });

  it('one message at a time, and an open panel takes it in with its «Angre»', async () => {
    await start({ type: 'deadline', rc: 'late' });
    await press(button(dialog()!, 'Flytt fristen'));
    expect(toasts()).toHaveLength(1);
    await press(view!.div.querySelector('.ting .btn'));
    expect(toasts()).toEqual([]);
    expect(dialog()!.querySelector('.arb-sagt')?.textContent).toContain('Ny frist for Strandkroa');
    await press(button(dialog()!, 'Angre'));
    expect(sent[1]!.body).toEqual({ deadline: '2026-12-21' });
    // The panel that was opened stays: it was not what was undone.
    expect(dialog()!.querySelector('.arb-sagt')).toBeNull();
    expect(name()).toBe('Strandkroa: fristen er ute');
  });

  it('an answer that comes when the panel is left does not open the next one over another page', async () => {
    const { go } = await start({ type: 'message', kind: 'reminder', rc: 'a', queue: ['a', 'b'] });
    gate = pending();
    act(() => button(dialog()!, 'Alt sendt').click());
    go('/admin/clients');
    gate.release();
    for (let i = 0; i < 3; i++) await settle();
    expect(dialog()).toBeNull();
    // It was done, so it is said, with the way back.
    expect(toasts()[0]).toContain('Dalen Bygg AS er merkt som send.');
  });

  it('Escape gives the focus back to the line, another page closes the panel', async () => {
    const { go } = await start({ type: 'deadline', rc: 'late' });
    const opener = view!.div.querySelector('.ting .btn');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
    await press(opener);
    expect(dialog()).not.toBeNull();
    go('/admin/clients');
    await settle();
    expect(dialog()).toBeNull();
  });
});
