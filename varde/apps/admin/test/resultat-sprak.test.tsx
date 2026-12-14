// Eitt språk (2.28, group B): the results of a round, the comparison of rounds and the employees per
// round in «Poeng» and «Ord» and with another set of words. Points out of 100 where a mean of 3 was,
// the share of answers with high risk where no points show, the word next to every colour, findings in
// the set's words with «Moglegheit» for an opportunity, and changes that read right in both modes.
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findBokmal } from '../../../packages/schema/src/i18n/nn-stoplist.js';
import { Findings } from '../src/dashboard-aggregate.js';
import { ComparisonSection } from '../src/dashboard-comparison.js';
import type { Comparison, Dashboard, Employees, MetricCell } from '../src/dashboard-models.js';
import { EmployeeSection } from '../src/dashboard-rows.js';
import { Zones } from '../src/dashboard-zones.js';
import { FoldProvider } from '../src/fold.js';
import {
  perNiva,
  poengEndring,
  risikoEndring,
  soneGrenser,
  verstFyrst,
} from '../src/resultat-sprak.js';
import { mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  localStorage.removeItem('varde:sprak');
  localStorage.removeItem('varde:dash-fold');
});

const cell = (numerator: number): MetricCell => ({
  suppressed: false,
  n: 18,
  numerator,
  denominator: 18,
  missing: 0,
});
const hidden: MetricCell = { suppressed: true };
const stats = (mean: number | null, critical: number | null, zone: number | null, n = 18) => ({
  mean,
  critical,
  zone,
  n,
});

/** A round of «ZZ Test AS»: 1,23 of 3 (59 points), 37 % with high risk, three themes. */
const zones: NonNullable<Dashboard['zones']> = {
  ...stats(1.23, 0.37, 1),
  questions: [
    { id: 'F8', label: 'Sterke passord', ...stats(0.4, 0.06, 0) },
    { id: 'F12', label: 'Rutinar ved ei IT-hending', ...stats(2.1, 0.61, 2) },
    { id: 'F4', label: 'Svindelforsøk', ...stats(2.6, 0.78, 3) },
  ],
  persons: [
    { id: 'gron', cell: cell(4) },
    { id: 'gul', cell: cell(6) },
    { id: 'oransje', cell: cell(5) },
    { id: 'raud', cell: cell(3) },
  ],
  grid: [
    {
      id: 'kontor',
      label: 'Kontor',
      ...stats(1.5, 0.4, 1, 9),
      questions: [
        { id: 'F8', label: 'Sterke passord', ...stats(0.3, 0, 0, 9) },
        { id: 'F12', label: 'Rutinar ved ei IT-hending', ...stats(2, 0.5, 2, 9) },
        { id: 'F4', label: 'Svindelforsøk', ...stats(null, null, null, 9) },
      ],
    },
  ],
};

/** Every read answers with the person's choice and the portal's words for /api/admin/sprak. */
function serve(sprak: object, other: (path: string) => unknown = () => null) {
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) =>
      Promise.resolve(
        new Response(JSON.stringify(path === '/api/admin/sprak' ? sprak : other(path))),
      ),
    ),
  );
}
/** The words of an element as one reads them: the texts of its parts with a space between. */
function text(el: Element | null | undefined) {
  if (!el) return undefined;
  const parts: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) parts.push(walk.currentNode.textContent ?? '');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
/** Opens the first folded block, as a click on its heading does. */
function openFold(div: HTMLElement) {
  const details = div.querySelector('details')!;
  act(() => {
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
  });
}
const all = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map(text);

async function zonesView(sprak: object) {
  serve(sprak);
  view = mount(
    <FoldProvider>
      <Zones data={zones} />
    </FoldProvider>,
    true,
  );
  await settle();
  return view.div;
}

describe('the words and numbers of a round', () => {
  it('limits of the zones in points or without a number, in the words of the set', () => {
    // No-break spaces keep a limit with its word and a «·» off the start of a line.
    expect(soneGrenser('handling', true)).not.toMatch(/ ·|[0-9] poeng/);
    expect(soneGrenser('handling', true).replace(/\u00a0/g, ' ')).toBe(
      'Spørsmål og bedrift: I orden frå 83 poeng · Bør rettast 17–83 · Må følgjast opp under 17. Tilsett: I orden over 67 · Bør rettast 1–67 · Må følgjast opp ved 0 poeng.',
    );
    expect(soneGrenser('farge', true).replace(/\u00a0/g, ' ')).toBe(
      'Spørsmål og bedrift: Grøn frå 83 poeng · Gul 50–83 · Oransje 17–50 · Raud under 17. Tilsett: Grøn over 67 · Gul 33–67 · Oransje 1–33 · Raud ved 0 poeng.',
    );
    expect(soneGrenser('tilstand', false)).not.toMatch(/\d/);
    for (const o of ['handling', 'farge', 'tilstand'] as const)
      for (const p of [true, false]) expect(findBokmal(soneGrenser(o, p))).toEqual([]);
  });

  it('employees per level: gul and oransje are one with three words; a hidden part hides the sum', () => {
    const persons = zones.persons;
    expect(perNiva(persons, 'handling')).toEqual([
      { zone: 3, count: 3 },
      { zone: 1, count: 11 },
      { zone: 0, count: 4 },
    ]);
    expect(perNiva(persons, 'farge').map((p) => p.count)).toEqual([3, 5, 6, 4]);
    expect(perNiva([persons[0]!, { cell: hidden }, persons[2]!, persons[3]!], 'tilstand')).toEqual([
      { zone: 3, count: 3 },
      { zone: 1, count: null },
      { zone: 0, count: 4 },
    ]);
  });

  it('the most serious first: by zone, then the fewest points or the largest share', () => {
    const rows = [
      stats(0.6, 0.5, 1),
      stats(1.4, 0.1, 1),
      stats(null, null, null),
      stats(2.9, 0.9, 3),
    ];
    expect(verstFyrst(rows, true).map((r) => r.mean)).toEqual([2.9, 1.4, 0.6, null]);
    expect(verstFyrst(rows, false).map((r) => r.critical)).toEqual([0.9, 0.5, 0.1, null]);
  });

  it('under one word (gul and oransje are both «Bør rettast») the number shown decides the order', () => {
    const rows = [stats(1.6, 0.49, 2), stats(1.4, 0.53, 1)];
    expect(verstFyrst(rows, false).map((r) => r.critical)).toEqual([0.53, 0.49]);
    // «Farge» shows Oransje and Gul: the zone decides.
    expect(verstFyrst(rows, false, 'farge').map((r) => r.critical)).toEqual([0.49, 0.53]);
  });

  it('a change reads right in both modes: points up is better, the share down is better', () => {
    expect(poengEndring(1.23, 0.9, { delta: -0.33, kind: 'betre' })).toEqual({
      kind: 'betre',
      arrow: '↑',
      text: '+11 poeng, betre',
    });
    expect(poengEndring(0.9, 1.23, { delta: 0.33, kind: 'verre' })?.text).toBe('−11 poeng, verre');
    expect(poengEndring(1, 1.02, { delta: 0.02, kind: 'likt' })).toEqual({
      kind: 'likt',
      arrow: '',
      text: 'likt',
    });
    expect(poengEndring(null, 1, { delta: 0, kind: 'likt' })).toBeNull();
    expect(risikoEndring({ delta: -12, kind: 'betre' })).toEqual({
      kind: 'betre',
      arrow: '↓',
      text: '−12 prosentpoeng, betre',
    });
    expect(risikoEndring({ delta: 5, kind: 'verre' })?.arrow).toBe('↑');
    expect(risikoEndring(null)).toBeNull();
  });
});

describe('«Samla vurdering»', () => {
  it('with «Poeng»: points of 100, the word beside every colour, themes with bars, points per cell', async () => {
    const div = await zonesView({});
    expect(text(div.querySelector('summary h2'))).toBe('Samla vurdering');
    expect(text(div.querySelector('.under'))).toBe(
      'Høgare er betre: 100 poeng betyr at alt er i orden. Same skala i rundar og samtalar.',
    );
    expect(all(div, '.hero > div')).toEqual([
      '59 poeng av 100 · høgare er betre',
      'Bør rettast 18 svar',
      '37 % av svara har høg risiko · lågare er betre',
      'Må følgjast opp 3 Bør rettast 11 I orden 4 tilsette per nivå',
    ]);
    expect(div.querySelector('[data-testid="mean-score"]')?.textContent).toBe('59');
    // Themes, the most serious first, the bar as wide as the points and in the colour of the word.
    expect(all(div, '.samla-tema > li')).toEqual([
      'Må følgjast opp Svindelforsøk 13 av 100',
      'Bør rettast Rutinar ved ei IT-hending 30 av 100',
      'I orden Sterke passord 87 av 100',
    ]);
    const bars = [...div.querySelectorAll<HTMLElement>('.samla-tema .maal span')];
    expect(bars.map((b) => [b.className, b.style.width])).toEqual([
      ['raud', '13%'],
      ['gul', '30%'],
      ['gron', '87%'],
    ]);
    expect(div.querySelector('.samla-tema .maal')?.getAttribute('aria-hidden')).toBe('true');
    // The table: points per cell, the word for screen readers and in the tip, colour by the set.
    const table = div.querySelector('table.rute')!;
    expect(div.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe(
      'Poeng per gruppe og spørsmål',
    );
    expect(all(table, 'thead th').slice(-2)).toEqual(['Samla', 'Svar med høg risiko']);
    const row = table.querySelector('tbody tr')!;
    expect([...row.querySelectorAll('td')].map((td) => [td.className, td.textContent])).toEqual([
      ['gron', 'I orden: 90'],
      ['gul', 'Bør rettast: 33'],
      ['ingen', '–'],
      ['gul samla', 'Bør rettast: 50'],
      ['', '40 %'],
    ]);
    expect(row.querySelector('td')?.getAttribute('title')).toBe(
      'Sterke passord: I orden, 90 av 100 poeng, 0 % av svara har høg risiko, 9 personar',
    );
    expect([...table.querySelectorAll('.sumrad > *')].map((c) => c.textContent)).toEqual([
      'Alle',
      'I orden: 87',
      'Bør rettast: 30',
      'Må følgjast opp: 13',
      'Bør rettast: 59',
      '37 %',
    ]);
    expect(div.textContent?.replace(/\u00a0/g, ' ')).toContain('I orden frå 83 poeng');
    expect(div.textContent).not.toMatch(/snitt|kritisk|Grøn|Oransje/i);
    expect(findBokmal(div.textContent ?? '')).toEqual([]);
  });

  it('with «Ord»: no points, the word large, the share of high risk per theme and per cell, the word in «Samla»', async () => {
    const div = await zonesView({ visning: 'ord' });
    expect(text(div.querySelector('.under'))).toBe(
      'Ingen poeng: ordet seier kvar kunden står, andelen seier kor mykje som har høg risiko.',
    );
    expect(all(div, '.hero > div').slice(0, 3)).toEqual([
      'Bør rettast samla vurdering',
      '18 svar',
      '37 % av svara har høg risiko · lågare er betre',
    ]);
    expect(all(div, '.samla-tema > li')).toEqual([
      'Må følgjast opp Svindelforsøk 78 % av svara har høg risiko',
      'Bør rettast Rutinar ved ei IT-hending 61 % av svara har høg risiko',
      'I orden Sterke passord 6 % av svara har høg risiko',
    ]);
    expect(div.querySelector('.maal')).toBeNull();
    expect(div.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe(
      'Svar med høg risiko per gruppe og spørsmål',
    );
    // The share per cell (the word for screen readers), the word in «Samla», the row's share last.
    expect(all(div, 'table.rute.ord tbody tr:first-child td')).toEqual([
      'I orden : 0 %',
      'Bør rettast : 50 %',
      '–',
      'Bør rettast',
      '40 %',
    ]);
    expect(div.textContent).not.toMatch(/\d\s*poeng|av 100|snitt|kritisk/i);
    expect(findBokmal(div.textContent ?? '')).toEqual([]);
  });

  it('with «Farge»: four colours and four words, employees per zone', async () => {
    const div = await zonesView({ ordsett: 'farge' });
    expect(all(div, '.hero > div')[3]).toBe('Raud 3 Oransje 5 Gul 6 Grøn 4 tilsette per sone');
    expect(all(div, '.samla-tema > li .vmerke')).toEqual(['Raud', 'Oransje', 'Grøn']);
    expect([...div.querySelectorAll('.samla-tema .vmerke')].map((m) => m.className)).toEqual([
      'vmerke raud',
      'vmerke oransje',
      'vmerke gron',
    ]);
    expect(div.querySelector('table.rute tbody td:nth-child(3)')?.className).toBe('oransje');
    expect(div.textContent?.replace(/\u00a0/g, ' ')).toContain(
      'Grøn frå 83 poeng · Gul 50–83 · Oransje 17–50',
    );
  });
});

describe('findings, the comparison and the employees', () => {
  const finding = (key: string, level: 'high' | 'medium', severity = 'risk') => ({
    key,
    n: 18,
    count: 11,
    share: 11 / 18,
    level,
    text: 'veit ikkje kven dei skal varsle',
    action: 'Éi side på veggen.',
    severity,
    tal: '11 av 18',
  });
  const findings = [
    finding('f12', 'high'),
    finding('f8', 'medium'),
    finding('k1', 'high', 'opportunity'),
    finding('k2', 'medium', 'opportunity'),
  ];

  it('findings: a risk in the words of the set, an opportunity is «Moglegheit», order kept', async () => {
    serve({});
    view = mount(<Findings findings={findings} />, true);
    await settle();
    expect(all(view.div, '.funn > li > .vmerke')).toEqual([
      'Må følgjast opp',
      'Bør rettast',
      'Moglegheit',
      'Moglegheit',
    ]);
    expect([...view.div.querySelectorAll('.funn .vmerke')].map((m) => m.className)).toEqual([
      'vmerke raud',
      'vmerke gul',
      'vmerke mog',
      'vmerke mog',
    ]);
    view.close();
    serve({ ordsett: 'tilstand' });
    view = mount(<Findings findings={findings} />, true);
    await settle();
    expect(all(view.div, '.funn > li > .vmerke')).toEqual([
      'Manglar',
      'Forbetringspotensial',
      'Moglegheit',
      'Moglegheit',
    ]);
    expect(view.div.textContent).not.toMatch(/Høg|Middels|Stor|Verdt/);
  });

  const row = (id: string, label: string) => ({
    id,
    label,
    before: stats(1.23, 0.37, 1),
    now: stats(0.9, 0.25, 1),
    change: { delta: -0.33, kind: 'betre' },
    critical_change: { delta: -12, kind: 'betre' },
  });
  const comparison: Comparison = {
    note: 'Berre spørsmål med same innhald.',
    not_yet: [],
    clients: [],
    questions: [row('F12', 'Rutinar ved ei IT-hending')],
    total: { ...row('all', 'Alle spørsmål'), change: { delta: 0.02, kind: 'likt' } },
  };

  it('comparison with «Poeng»: points and the word, the change in points and in the share', async () => {
    serve({}, () => comparison);
    view = mount(
      <FoldProvider>
        <ComparisonSection query="round=r2" showClients={false} />
      </FoldProvider>,
      true,
    );
    await settle();
    const div = view.div;
    expect(text(div.querySelector('.under + p'))).toBe(
      'Høgare poeng er betre. Færre svar med høg risiko er betre.',
    );
    expect(all(div, 'thead tr:first-child th')).toEqual([
      'Gruppe / spørsmål',
      'Poeng',
      'Svar med høg risiko',
    ]);
    expect(all(div, 'tbody tr:first-child > *')).toEqual([
      'Rutinar ved ei IT-hending',
      '59 Bør rettast',
      '70 Bør rettast',
      '↑ +11 poeng, betre',
      '37 %',
      '25 %',
      '↓ −12 prosentpoeng, betre',
    ]);
    expect(all(div, 'tbody tr.sumrad td')[2]).toBe('likt');
    expect(div.querySelector('.endring')?.className).toBe('endring betre');
    expect(div.querySelector('.endring > [aria-hidden="true"]')?.textContent).toBe('↑ ');
  });

  it('comparison with «Ord»: the word for the zone, no points, the change in the share', async () => {
    serve({ visning: 'ord', ordsett: 'farge' }, () => comparison);
    view = mount(
      <FoldProvider>
        <ComparisonSection query="round=r2" showClients={false} />
      </FoldProvider>,
      true,
    );
    await settle();
    const div = view.div;
    expect(text(div.querySelector('.under + p'))).toBe('Færre svar med høg risiko er betre.');
    expect(all(div, 'thead tr:first-child th')).toEqual([
      'Gruppe / spørsmål',
      'Sone',
      'Svar med høg risiko',
    ]);
    expect(all(div, 'tbody tr:first-child > *')).toEqual([
      'Rutinar ved ei IT-hending',
      'Gul',
      'Gul',
      '37 %',
      '25 %',
      '↓ −12 prosentpoeng, betre',
    ]);
    expect(div.textContent).not.toMatch(/\bpoeng\b|snitt|kritisk/i);
  });

  const employees: Employees = {
    template: 'tryggleik',
    client: 'zz',
    previous_round: { id: 'r1', name: 'Vår 2026' },
    summary: { matched: 1, better: 1, worse: 0, same: 0 },
    columns: [],
    questions: [],
    rows: [
      {
        submission_id: 's1',
        replies: [],
        respondent_key: 'ZZTEST',
        role: 'Kontor',
        client: 'zz',
        client_name: 'ZZ Test AS',
        mean: 0.6,
        zone: 0,
        marked: [{ id: 'F4', label: 'Svindelforsøk', score: 3 }],
        columns: [],
        previous: { mean: 1.5, zone: 1, label: null, change: 'betre' },
      },
    ],
  };

  it('employees: points or not, the word of the zone now and in the round before', async () => {
    serve({}, () => employees);
    view = mount(
      <FoldProvider>
        <EmployeeSection query="round=r2&client=zz" />
      </FoldProvider>,
      true,
    );
    await settle();
    openFold(view.div);
    await settle();
    expect(all(view.div, 'table.tilsette thead th')).toEqual([
      'Initialar',
      'Rolle',
      'Poeng',
      'Vurdering',
      'Vår 2026',
      'Svar med høg risiko',
    ]);
    expect(all(view.div, 'table.tilsette tbody td')).toEqual([
      'Kontor',
      '80',
      'I orden',
      'Bør rettast 50 no betre',
      'Svindelforsøk',
    ]);
    view.close();
    localStorage.removeItem('varde:dash-fold');
    serve({ visning: 'ord' }, () => employees);
    view = mount(
      <FoldProvider>
        <EmployeeSection query="round=r2&client=zz" />
      </FoldProvider>,
      true,
    );
    await settle();
    openFold(view.div);
    await settle();
    expect(all(view.div, 'table.tilsette tbody td')).toEqual([
      'Kontor',
      'I orden',
      'Bør rettast no betre',
      'Svindelforsøk',
    ]);
  });
});
