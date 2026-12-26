// «Teknisk» (2.30): an answer to a control point is saved as it is pressed, one save after the other with the
// version the one before gave; a finding is written in the dialog; a done review is locked.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KundeTeknisk } from '../src/kunde-teknisk.js';
import type { Review } from '../src/tiltak-models.js';
import { button, mount, settle } from './support.js';

const review: Review = {
  id: 'g1',
  name: 'Synfaring',
  held_on: '2026-12-15',
  status: 'draft',
  document: null,
  done: null,
  findings: { hog: 1, middels: 0, lag: 0 },
  checks: { ok: 0, avvik: 0, ukjent: 2, total: 2 },
  version: '2026-12-20T10:00:00.000Z',
  scope: '',
  summary: '',
  in_order: '',
  unchecked: '',
  points: [
    { id: 'mfa', group: 'Innlogging og tilgangar', text: 'Alle har MFA', state: null },
    { id: 'os', group: 'Skip og hamn', text: 'Alle får oppdateringar', state: null },
  ],
  list: '# Innlogging og tilgangar\nAlle har MFA\n\n# Skip og hamn\nAlle får oppdateringar',
  rows: [
    {
      id: 'f1',
      kind: 'funn',
      priority: 'hog',
      area: 'nett',
      title: 'Eitt flatt nett',
      place: '',
      detail: '',
      advice: '',
      version: '2026-12-20T10:00:00.000Z',
      highlight: null,
      in_plan: false,
    },
  ],
};
let now: Review;
let reworded: object[] = [];
const sent: { path: string; method: string; body: Record<string, unknown> | null }[] = [];
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  now = structuredClone(review);
  sent.length = 0;
  reworded = [];
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      const body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
      sent.push({ path, method: init.method, body });
      await new Promise((r) => setTimeout(r, 5));
      const expect = body?.['expect'] as Record<string, string> | undefined;
      for (const field of ['summary', 'scope'] as const)
        if (typeof expect === 'object' && field in expect && expect[field] !== now[field])
          return new Response(
            JSON.stringify({ message: 'Bjarte har endra dette.', field, current: now[field] }),
            { status: 409 },
          );
      now.version = `2026-12-20T10:00:0${sent.length}.000Z`;
      if (typeof body?.['summary'] === 'string') now.summary = body['summary'];
      const answers = (body?.['points'] ?? {}) as Record<string, 'ok' | null>;
      for (const point of now.points)
        if (point.id in answers) point.state = answers[point.id] ?? null;
      return new Response(JSON.stringify({ version: now.version, reworded }));
    }
    if (path === '/api/admin/check-lists')
      return new Response(JSON.stringify({ suggested: 'Eitt punkt', lists: [] }));
    return new Response(JSON.stringify(path.endsWith('/tech') ? [now] : now));
  });
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const show = async () => {
  view = mount(<KundeTeknisk client="c1" asked={null} />, true);
  await settle();
  return view.div;
};
const answer = (div: HTMLElement, key: string, word: string) =>
  [...div.querySelectorAll<HTMLButtonElement>(`[aria-labelledby="tg-${key}"] button`)].find(
    (b) => b.textContent === word,
  )!;

it('two quick answers are both saved, and a second press takes one back', async () => {
  const div = await show();
  act(() => {
    answer(div, 'mfa', 'Avvik').click();
  });
  act(() => {
    answer(div, 'os', 'I orden').click();
  });
  expect(answer(div, 'mfa', 'Avvik').getAttribute('aria-pressed')).toBe('true');
  await settle();
  // Each says only what was pressed, so an answer from another screen is not written over.
  expect(sent.map((s) => s.body)).toEqual([{ points: { mfa: 'avvik' } }, { points: { os: 'ok' } }]);
  expect(div.querySelector('[role="alert"]')).toBeNull();
  expect(div.textContent).toContain('2 av 2 vurderte');
  act(() => answer(div, 'mfa', 'Avvik').click());
  await settle();
  expect(now.points.map((p) => p.state)).toEqual([null, 'ok']);
});

it('a text somebody else has saved meanwhile is shown beside mine, and I choose', async () => {
  const div = await show();
  const area = () => div.querySelector<HTMLTextAreaElement>('#tg-summary')!;
  const type = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        area(),
        value,
      );
      area().dispatchEvent(new Event('input', { bubbles: true }));
    });
  type('Mitt samandrag\n');
  // Bjarte saves, and the live event brings his version to this screen before I save.
  now.summary = 'Bjarte sitt';
  now.version = '2026-12-20T10:00:09.000Z';
  await act(() => view!.client.invalidateQueries());
  await settle();
  expect(area().value).toBe('Mitt samandrag\n');
  act(() => button(div, 'Lagre tekstane').click());
  await settle();
  expect(sent[0]?.body).toMatchObject({ expect: { summary: '' } });
  expect(div.querySelector('.tg-konflikt')?.textContent).toContain('Bjarte sitt');
  expect(now.summary).toBe('Bjarte sitt');
  act(() => button(div, 'Behald min').click());
  await settle();
  expect(now.summary).toBe('Mitt samandrag');
  // Kept as the server keeps it: nothing is left unsaved.
  expect(area().value).toBe('Mitt samandrag');
  expect(div.textContent).not.toContain('Ikkje lagra enno');
});

it('a finding without advice says what is missing, and an empty title is refused in the dialog', async () => {
  const div = await show();
  expect(div.textContent).toContain('Manglar tilråding');
  act(() => button(div, 'Nytt funn').click());
  const dialog = div.querySelector<HTMLElement>('[role="dialog"]')!;
  act(() => button(dialog, 'Lagre').click());
  expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Skriv kva de fann.');
  expect(sent).toEqual([]);
});

it('a done review is locked: words instead of answers, and the way to the report', async () => {
  now = {
    ...now,
    status: 'done',
    done: { at: '2026-12-20', by: 'Syntetisk' },
    points: [{ ...now.points[0]!, state: 'ok' }, now.points[1]!],
  };
  const div = await show();
  expect(div.querySelector('.tg-svar')).toBeNull();
  expect(div.textContent).toContain('Ikkje kontrollert');
  expect(() => button(div, 'Nytt funn')).toThrow();
  // They stand with everything else that was found, and go on from there.
  const on = [...div.querySelectorAll('a')].find((a) => a.textContent === 'Ta funna vidare');
  expect(on?.getAttribute('href')).toBe('/admin/clients/c1/funn');
  expect(sent).toEqual([]);
});

it('the list is text: sent whole against the text it was opened from, and kept as a list if asked', async () => {
  const div = await show();
  act(() => button(div, 'Endre lista').click());
  await settle();
  const type = (id: string, value: string) =>
    act(() => {
      const el = div.querySelector<HTMLInputElement | HTMLTextAreaElement>(id)!;
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  type('#tg-liste', '# Kaia\nStraumen er merkt\nStraumen er merkt.\n');
  // Counted as the server will count it: a point written twice is one.
  expect(div.querySelector('#tg-liste-hint')?.textContent).toContain('1 punkt.');
  type('#tg-liste-namn', 'Hamn');
  act(() => button(div, 'Lagre lista').click());
  await settle();
  await settle();
  expect(sent.map((s) => [s.path, s.method, s.body])).toEqual([
    [
      '/api/admin/check-lists',
      'POST',
      { name: 'Hamn', content: '# Kaia\nStraumen er merkt\nStraumen er merkt.\n' },
    ],
    [
      '/api/admin/clients/c1/tech/g1/list',
      'PUT',
      { content: '# Kaia\nStraumen er merkt\nStraumen er merkt.\n', expect: review.list },
    ],
  ]);
  expect(div.querySelector('#tg-liste')).toBeNull();
});

it('asks whether an answer still holds when its point was reworded, and never moves it by itself', async () => {
  const div = await show();
  reworded = [
    { id: 'os', text: 'Alle får oppdateringar fort', was: 'Alle får oppdateringar', state: 'ok' },
  ];
  act(() => button(div, 'Endre lista').click());
  await settle();
  act(() => button(div, 'Lagre lista').click());
  await settle();
  await settle();
  expect(div.textContent).toContain('Eitt punkt er omformulert');
  expect(answer(div, 'os', 'I orden').getAttribute('aria-pressed')).toBe('false');
  act(() => button(div, 'Behald svaret').click());
  await settle();
  expect(sent.at(-1)?.body).toEqual({ points: { os: 'ok' } });
  expect(div.textContent).not.toContain('er omformulert');
});

it('counts what is in order among the points that were looked at, and says when none were', async () => {
  const div = await show();
  const value = () =>
    [...div.querySelectorAll('dt')]
      .find((d) => d.textContent === 'Kontrollpunkt i orden')
      ?.nextElementSibling?.textContent?.trim();
  const { ok, avvik } = now.checks;
  expect(value()).toBe(ok + avvik ? `${ok} av ${ok + avvik} vurderte` : '– ingen vurderte enno');
});

it('a review without a list is no unfinished one', async () => {
  now = { ...now, points: [], list: '', checks: { ok: 0, avvik: 0, ukjent: 0, total: 0 } };
  const div = await show();
  expect(div.textContent).toContain('Du kan arbeide utan');
  expect(div.textContent).not.toContain('av 0');
  expect(button(div, 'Lag ei liste')).toBeTruthy();
  expect(button(div, 'Merk som ferdig').disabled).toBe(false);
});
