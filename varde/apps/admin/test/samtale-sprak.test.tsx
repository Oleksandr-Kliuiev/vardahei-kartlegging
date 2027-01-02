// Eitt språk in Samtalar (2.28, the concept of 10.12, `samtale()`): the summary of a conversation says its
// score in the person's points or words, counts most urgent first, groups the points under a mark with the
// portal's word and carries the switch, since focus mode has no top bar; the overview and the round's
// list follow the same choice. Only the words change: the ratings stay as they were saved.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Counts, Overview, Rating } from '../src/samtale-models.js';
import { OppsummeringPage } from '../src/samtale-oppsummering.js';
import { OversiktPage } from '../src/samtale-oversikt.js';
import { SamtaleRundePage } from '../src/samtale-runde-page.js';
import { ratingWord, talText } from '../src/samtale-tal.js';
import { button, mount, settle, i2026 } from './support.js';

i2026();

const res = (body: unknown) => new Response(JSON.stringify(body));
/** The server: the portal's words and the person's choice, a PUT of a new choice, and fixed reads. */
let sprak: Record<string, unknown> = {};
let puts: unknown[] = [];
let reads: Record<string, unknown> = {};
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  sprak = {};
  puts = [];
  reads = {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/admin/sprak/visning' && init?.method === 'PUT') {
        const body = JSON.parse(init.body as string) as Record<string, unknown>;
        puts.push(body);
        sprak = { ...sprak, ...body };
        return Promise.resolve(res(sprak));
      }
      if (url === '/api/admin/sprak') return Promise.resolve(res(sprak));
      return Promise.resolve(res(reads[url] ?? []));
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  localStorage.clear();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});
const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const c = (iv: number, fb: number, mg: number, na = 0, none = 0): Counts => ({
  ivaretatt: iv,
  forbetring: fb,
  manglar: mg,
  ikkje_aktuelt: na,
  none,
});

it('says a rating with the words of each set; «Ikkje aktuelt» and no rating stay as they are', () => {
  expect(
    (['ivaretatt', 'forbetring', 'manglar'] as Rating[]).map((r) => ratingWord(r, 'handling')),
  ).toEqual(['I orden', 'Bør rettast', 'Må følgjast opp']);
  expect(
    (['ivaretatt', 'forbetring', 'manglar'] as Rating[]).map((r) => ratingWord(r, 'farge')),
  ).toEqual(['Grøn', 'Gul', 'Raud']);
  expect(
    (['ivaretatt', 'forbetring', 'manglar'] as Rating[]).map((r) => ratingWord(r, 'tilstand')),
  ).toEqual(['Ivaretatt', 'Forbetringspotensial', 'Manglar']);
  expect([ratingWord('ikkje_aktuelt', 'farge'), ratingWord(null, 'farge')]).toEqual([
    'Ikkje aktuelt',
    'Ikkje vurdert',
  ]);
  // The score as the concept's `samtaleTal()`: points, or the most urgent of the rated points.
  expect(talText(c(8, 9, 6, 1, 3), 54, true, 'handling')).toBe('54 av 100');
  expect(talText(c(8, 9, 6, 1, 3), 54, false, 'handling')).toBe('6 av 23 punkt: må følgjast opp');
  expect(talText(c(8, 9, 6), 54, false, 'farge')).toBe('6 av 23 punkt: raud');
  expect(talText(c(0, 0, 0, 2, 1), null, false, 'handling')).toBeNull();
  expect(talText(c(0, 0, 0, 2, 1), null, true, 'handling')).toBeNull();
});

describe('the summary of a conversation', () => {
  const q = (id: string, short: string) => ({
    id,
    section: 'Ansvar',
    short,
    text: `${short}?`,
    help: null,
    criteria: null,
  });
  const ratings: Record<string, Rating | null> = {
    N2: 'manglar',
    N3: 'manglar',
    N4: 'forbetring',
    N5: 'ivaretatt',
    N6: 'ikkje_aktuelt',
    N7: null,
  };
  let n = 0;
  /** A conversation of six questions: 2 Manglar, 1 Forbetringspotensial, 1 Ivaretatt, 1 «Ikkje
   * aktuelt» and 1 not rated, so 38 points (3 of 8) and 2 of 4 points that must be followed up. */
  async function open(value: Record<string, unknown>, search = '') {
    sprak = value;
    const id = `iv-sum-${(n += 1)}`;
    reads[`/api/admin/interviews/${id}`] = {
      id,
      status: 'in_progress',
      held_on: '2026-12-09',
      interviewees: [{ role: 'dagleg leiar' }],
      interviewers: ['Oleksandr'],
      summary: '',
      agreed: '',
      note: '',
      started_at: '2026-12-09T09:00:00Z',
      done_at: null,
      done_by: null,
      client: { id: 'c1', name: 'ZZ Test AS' },
      round: { id: 'r1', name: 'Haust 2026' },
      guide: {
        title: 'G',
        label: 'v1',
        questions: Object.keys(ratings).map((k) => q(k, `Kort ${k}`)),
      },
      answers: Object.fromEntries(
        Object.entries(ratings).map(([k, rating]) => [
          k,
          { answer: '', rating, action: '', note: '', updated_at: '', updated_by: '' },
        ]),
      ),
      previous: null,
    };
    reads[`/api/admin/interviews/${id}/employees`] = {
      client: 'c1',
      round: null,
      questions: [],
    };
    window.history.pushState({}, '', `/admin/samtalar/${id}/oppsummering${search}`);
    view = mount(<OppsummeringPage id={id} />, true);
    await settle();
    await settle();
    return view.div;
  }
  const meta = (div: HTMLElement) => text(div.querySelector('.sm-meta'));
  const groups = (div: HTMLElement) =>
    [...div.querySelectorAll('.sm-gruppe h3, .sm-niva-tittel')].map((h) => [
      h.querySelector('.vmerke')?.className,
      text(h),
    ]);

  it('with points: «38 av 100», the counts most urgent first and the groups under the words of «Handling»', async () => {
    const div = await open({});
    expect(meta(div)).toContain('9. desember · 38 av 100 (førebels: 5 av 6 vurderte)');
    expect([...div.querySelectorAll('.sm-forklaring > span')].map((s) => text(s))).toEqual([
      '✕Må følgjast opp 2',
      '!Bør rettast 1',
      '✓I orden 1',
      '·Ikkje aktuelt 1',
      'Ikkje vurdert 1',
    ]);
    // The bar says its parts in words, as the concept's `stolpe()`.
    expect(div.querySelector('.sm-bar-hoy')?.getAttribute('aria-label')).toBe(
      'Fordeling av vurderingane: 1 i orden, 1 bør rettast, 2 må følgjast opp, 1 ikkje aktuelt, 1 ikkje vurdert',
    );
    expect(groups(div)).toEqual([
      ['vmerke raud', 'Må følgjast opp 2'],
      ['vmerke gul', 'Bør rettast 1'],
      ['vmerke gron', 'I orden 1'],
    ]);
    // The page hides the top bar, so the switch stands by the heading.
    expect(button(div, 'Poeng').getAttribute('aria-pressed')).toBe('true');
  });

  it('«Ord» from the switch: no points, how many of the rated points must be followed up', async () => {
    const div = await open({});
    await act(async () => {
      button(div, 'Ord').click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(puts).toEqual([{ visning: 'ord' }]);
    expect(meta(div)).toContain('9. desember · 2 av 4 punkt: må følgjast opp (førebels: 5 av 6');
    expect(meta(div)).not.toContain('av 100');
  });

  it('another set of words: «Tilstand» keeps the words of today, «Farge» says the colours', async () => {
    let div = await open({ ordsett: 'tilstand', visning: 'ord' });
    expect(meta(div)).toContain('2 av 4 punkt: manglar');
    expect(groups(div).map(([, t]) => t)).toEqual([
      'Manglar 2',
      'Forbetringspotensial 1',
      'Ivaretatt 1',
    ]);
    view!.close();
    div = await open({ ordsett: 'farge' });
    expect(groups(div).map(([, t]) => t)).toEqual(['Raud 2', 'Gul 1', 'Grøn 1']);
    expect(text(div.querySelector('.sm-forklaring'))).toContain('✕Raud 2');
  });

  it('turned to the client: neither points nor the switch; with «Ord» the words stay', async () => {
    let div = await open({}, '?vis=kunde');
    expect(meta(div)).not.toContain('av 100');
    expect(div.textContent).toContain('Avslutt kundevising');
    expect(div.querySelector('input, textarea, .sm-intern, .sm-steg, a')).toBeNull();
    expect(div.textContent).not.toContain('Fullfør samtalen');
    expect(div.querySelector('.vurdering-brytar')).toBeNull();
    expect(text(div.querySelector('.sm-melding.sm-info'))).toContain(
      'Eigne notat og poeng er skjulte.',
    );
    view!.close();
    div = await open({ visning: 'ord' }, '?vis=kunde');
    expect(meta(div)).toContain('2 av 4 punkt: må følgjast opp');
    expect(text(div.querySelector('.sm-melding.sm-info'))).toContain('Eigne notat er skjulte.');
  });
});

describe('the overview and the round', () => {
  const row = (id: string, name: string, counts: Counts, score: number | null) => ({
    id,
    status: 'done' as const,
    held_on: '2026-12-01',
    client: { id: `k-${id}`, name },
    round: { id: 'r1', name: 'Haust' },
    counts,
    score,
    actions: 0,
    cells: {},
  });
  const overview: Overview = {
    rounds: [{ id: 'r1', name: 'Haust', questions: ['N2'] }],
    in_progress: false,
    questions: [
      {
        id: 'N2',
        no: 1,
        section: 'Ansvar',
        short: 'Ansvar',
        text: 'Ansvar?',
        help: null,
        counts: c(3, 1, 1),
        actions: 0,
      },
    ],
    sections: [{ title: 'Ansvar', questions: ['N2'], counts: c(3, 1, 1), score: 70 }],
    conversations: [row('a', 'ZZ Test AS', c(5, 2, 1), 75), row('b', 'ZZ Døme AS', c(1, 2, 3), 33)],
    totals: {
      conversations: 2,
      done: 2,
      in_progress: 0,
      shown: 2,
      counts: c(6, 4, 4, 0, 0),
      score: 57,
      actions: 0,
    },
    actions: [],
  };
  async function oversikt(value: Record<string, unknown>) {
    sprak = value;
    reads['/api/admin/interview-rounds'] = [{ id: 'r1', name: 'Haust' }];
    reads['/api/admin/interview-rounds/overview?rounds=r1'] = overview;
    view = mount(<OversiktPage round="r1" search="" />, true);
    await settle();
    await settle();
    return view.div;
  }
  const tiles = (div: HTMLElement) =>
    [...div.querySelectorAll('.sm-flis')].map((t) =>
      [...t.children].map((x) => text(x)).filter(Boolean),
    );
  const heads = (div: HTMLElement) =>
    [...div.querySelectorAll('.sm-kundetabell th')].map((th) => th.textContent);

  it('with points: «Poeng i snitt» in the words of the set, the points beside each client', async () => {
    const div = await oversikt({});
    expect(tiles(div).slice(1, 3)).toEqual([
      [
        'Poeng i snitt',
        '57 av 100',
        'Høgare er betre. Eit spørsmål gir 2 poeng for «I orden», 1 for «Bør rettast» og 0 for «Må følgjast opp».',
      ],
      ['Må følgjast opp', '4 svar', '29 % av vurderte svar'],
    ]);
    expect(heads(div)).toEqual(['Kunde', 'Runde', 'Dato', 'Poeng', 'Fordeling', 'Må følgjast opp']);
    expect(div.querySelector('.sm-kart-h')?.textContent).toBe('Poeng');
    expect(text(div.querySelector('#sm-punkt-h + p'))).toBe(
      'Sortert etter delen som må følgjast opp',
    );
  });

  it('with «Ord»: no points anywhere, the most urgent level counts in their place', async () => {
    const div = await oversikt({ visning: 'ord', ordsett: 'farge' });
    expect(tiles(div).slice(1, 3)).toEqual([
      ['Raud', '4 svar', '29 % av vurderte svar'],
      ['Gul', '4 svar', '29 % av vurderte svar'],
    ]);
    expect(div.textContent).not.toContain('Poeng');
    expect(heads(div)).toEqual(['Kunde', 'Runde', 'Dato', 'Fordeling', 'Raud']);
    // Weakest first in both modes: the order never changes with the view.
    expect(
      [...div.querySelectorAll('.sm-kundetabell tbody tr')].map((tr) => [
        tr.querySelector('a')?.textContent,
        tr.querySelector('td:last-child')?.textContent,
      ]),
    ).toEqual([
      ['ZZ Døme AS', '3 av 6'],
      ['ZZ Test AS', '1 av 8'],
    ]);
    expect(text(div.querySelector('.sm-tema-rad:not(.sm-rad-hovud) .sm-rad-v'))).toBe('20 %');
    expect(text(div.querySelector('#sm-tema-h + p'))).toBe('Svakast øvst, med delen som er raud');
    expect(div.querySelector('.sm-kart-h')).toBeNull();
  });

  it('the round lists a finished conversation with its points, or with «Ord» the words under the name', async () => {
    const summary = {
      id: 'r1',
      name: 'Haust',
      status: 'open',
      created_at: '2026-11-10T08:00:00Z',
      guide: { id: 'g1', label: 'v1', title: 'G' },
      counts: { planned: 0, in_progress: 0, done: 1, total: 1 },
    };
    reads['/api/admin/interview-rounds'] = [summary];
    reads['/api/admin/interview-rounds/r1'] = {
      ...summary,
      guide: { ...summary.guide, question_count: 8 },
      interviews: [
        {
          id: 'iv1',
          client: { id: 'c1', name: 'ZZ Test AS' },
          status: 'done',
          held_on: '2026-12-01',
          interviewees: [{ role: 'dagleg leiar' }],
          interviewers: [],
          done_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
          counts: c(5, 2, 1),
          score: 75,
        },
      ],
    };
    view = mount(<SamtaleRundePage id="r1" tab={undefined} search="" />, true);
    await settle();
    await settle();
    const rad = () => view!.div.querySelector('.sm-rundliste .sm-kunderad')!;
    expect(text(rad().querySelector('.sm-kunderad-poeng'))).toBe('Poeng 75 av 100');
    expect(text(rad().querySelector('.sm-rundnamn span'))).toBe('8 av 8 vurderte · dagleg leiar');
    view.close();
    sprak = { visning: 'ord' };
    localStorage.clear();
    view = mount(<SamtaleRundePage id="r1" tab={undefined} search="" />, true);
    await settle();
    await settle();
    expect(text(rad().querySelector('.sm-kunderad-poeng'))).toBe('');
    expect(text(rad().querySelector('.sm-rundnamn span'))).toBe(
      '8 av 8 vurderte · 1 av 8 punkt: må følgjast opp · dagleg leiar',
    );
  });
});
