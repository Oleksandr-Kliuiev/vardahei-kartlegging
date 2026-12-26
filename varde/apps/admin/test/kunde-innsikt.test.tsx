// «Innsikt» on the client page (2.23): the tab beside «Oversikt», the tiles, the round's themes and
// findings with a hidden group that has no button, the conversation's rated questions, and
// «Høgdepunkt» that marks and unmarks through the API; and the empty states. Eitt språk (2.28): points
// or the share of answers with high risk as the person chose, the words of each set, «Moglegheit».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { KundePage } from '../src/kunde-page.js';
import type { Highlight, Insight } from '../src/innsikt-models.js';
import { mount, settle } from './support.js';

const C = '11111111-1111-4111-8111-111111111111';
const R = '22222222-2222-4222-8222-222222222222';
const I = '33333333-3333-4333-8333-333333333333';
const F = '44444444-4444-4444-8444-444444444444';

const full = (): Insight => ({
  client: { id: C, name: 'Daco' },
  k: 3,
  round: {
    id: R,
    name: 'Haust 2026',
    closed: '2026-11-14T10:00:00.000Z',
    template: 'tryggleik',
    respondents: 14,
    zone: { mean: 1.42, zone: 1 },
    change: { before: 1.71, now: 1.42, round: 'Vår 2026' },
    themes: [
      {
        id: 'T1',
        label: 'Passord',
        hidden: false,
        mean: 1.9,
        zone: 2,
        level: 'bor',
        source: `${R}:T1`,
      },
      { id: 'T2', label: 'Phishing', hidden: true, source: `${R}:T2` },
    ],
    findings: [
      {
        id: F,
        key: 'tryggleik.f12',
        text: 'veit ikkje kvar dei skal melde frå',
        tal: '6 av 14',
        share: 0.43,
        level: 'kritisk',
        source: F,
      },
    ],
    hidden_groups: [{ id: 'leiar', label: 'Leiarar' }],
  },
  round_pending: null,
  interview: {
    id: I,
    held_on: '2026-11-18',
    round: 'Samtalar haust',
    guide: 'Samtale med nøkkelpersonar',
    question_count: 18,
    roles: ['Dagleg leiar', 'resepsjonssjef'],
    counts: { ivaretatt: 9, forbetring: 5, manglar: 3, ikkje_aktuelt: 1, none: 0 },
    questions: [
      {
        id: 'N3',
        text: 'Har de reservekopi?',
        rating: 'ivaretatt',
        level: 'ok',
        source: `${I}:N3`,
      },
      {
        id: 'N2',
        text: 'Har de ein plan for hendingar?',
        rating: 'manglar',
        level: 'kritisk',
        source: `${I}:N2`,
      },
    ],
  },
  interview_pending: null,
  highlights: [],
});

let data: Insight = full();
let marks: Highlight[] = [];
let sprak: object = {};
const fetcher = vi.fn((path: string, init?: RequestInit) => {
  const method = init?.method ?? 'GET';
  if (path === `/api/admin/clients/${C}/highlights` && method === 'POST') {
    const body = JSON.parse(init?.body as string) as {
      kind: Highlight['kind'];
      ref: Record<string, string>;
    };
    const source =
      body.kind === 'theme'
        ? `${body.ref['round']}:${body.ref['theme']}`
        : body.kind === 'finding'
          ? body.ref['finding']!
          : `${body.ref['interview']}:${body.ref['question']}`;
    const id = `h${marks.length + 1}`;
    marks.push({
      id,
      kind: body.kind,
      source,
      ref: body.ref,
      level: 'bor',
      origin: body.kind === 'interview' ? 'samtale' : 'runde',
      title: `Merkt ${source}`,
      created_by: 'Syntetisk admin',
      created_at: '2026-12-08T10:00:00.000Z',
    });
    return Promise.resolve(new Response(JSON.stringify({ id, created: true }), { status: 201 }));
  }
  if (path.startsWith(`/api/admin/clients/${C}/highlights/`) && method === 'DELETE') {
    marks = marks.filter((h) => !path.endsWith(`/${h.id}`));
    return Promise.resolve(new Response(JSON.stringify({ id: 'x' })));
  }
  const body =
    path === '/api/admin/clients'
      ? [{ id: C, name: 'Daco', slug: 'daco', tags: [], archived_at: null }]
      : path === '/api/admin/rounds'
        ? []
        : path === '/api/admin/seminars'
          ? { seminars: [], contacts_to_review: 0 }
          : path === `/api/admin/clients/${C}/insight`
            ? { ...data, highlights: marks }
            : path === '/api/admin/sprak'
              ? sprak
              : { ok: true };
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
  data = full();
  marks = [];
  sprak = {};
  localStorage.clear();
});
async function open() {
  view = mount(<KundePage id={C} tab="innsikt" />, true);
  for (let i = 0; i < 4; i++) await settle();
}
const region = (name: string) =>
  [...view!.div.querySelectorAll<HTMLElement>('section, aside')].find(
    (s) => s.querySelector('h2')?.textContent === name,
  )!;
const toggle = (title: string) => {
  const b = view!.div.querySelector<HTMLButtonElement>(`button[aria-label="Høgdepunkt: ${title}"]`);
  if (!b) throw new Error(`missing toggle ${title}`);
  return b;
};
async function press(b: HTMLButtonElement) {
  act(() => {
    b.click();
  });
  for (let i = 0; i < 3; i++) await settle();
}

describe('the client page: «Innsikt» (2.23)', () => {
  it('keeps each of the eight client views at its own address', async () => {
    await open();
    const tabs = [
      ...view!.div.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Kundesider"] a'),
    ];
    expect(tabs.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Oversikt', `/admin/clients/${C}`],
      ['Innsikt', `/admin/clients/${C}/innsikt`],
      ['Samtale', `/admin/clients/${C}/samtalar`],
      ['Teknisk', `/admin/clients/${C}/teknisk`],
      ['Dokument', `/admin/clients/${C}/dokument`],
      ['Samla kunderapport', `/admin/clients/${C}/rapport`],
      ['Tiltaksplan', `/admin/clients/${C}/tiltaksplan`],
      ['Til kunden', `/admin/clients/${C}/til-kunden`],
    ]);
    expect(tabs[1]!.getAttribute('aria-current')).toBe('page');
    expect(region('Over tid')).toBeUndefined();
  });

  it('shows the tiles, the round and the conversation; a hidden group or theme has no number and no button', async () => {
    await open();
    const tiles = [...view!.div.querySelectorAll('.talkort')].map((t) => t.textContent);
    // Points: higher is better, so the mean going down from 1,71 to 1,42 is 43 → 53 points.
    expect(tiles).toEqual([
      'Samla vurdering i siste runde' + 'Bør rettast' + '53 av 100 poeng · opp frå 43 i «Vår 2026»',
      'Svar i runden' + '14 svar' + 'Leiarar er ikkje viste: færre enn tre svar',
      'Samtale 18. november' + '68 av 100' + '3 må følgjast opp · 5 bør rettast · 9 i orden',
    ]);
    const rundar = region('Rundar');
    expect(rundar.textContent).toContain('Haust 2026 · avslutta 14. nov.');
    expect(rundar.textContent).toContain(
      'Samla tal frå publiserte resultat. Grupper under tre personar blir aldri viste.',
    );
    expect(rundar.textContent).toContain('Høgare er betre: 100 poeng betyr at alt er i orden.');
    expect(rundar.textContent).toContain('Bør rettastPassord37 av 100');
    // The bar grows as it gets better; the number beside it says it, so the bar is not read out.
    const bar = rundar.querySelector<HTMLElement>('.stolpe')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.querySelector<HTMLElement>('span')!.style.width).toBe('37%');
    const hidden = [...rundar.querySelectorAll('li.skjult')];
    expect(hidden.map((li) => li.textContent)).toEqual([
      'SkjultPhishingFærre enn tre svar på dette temaetKan ikkje takast med',
      'SkjultSvar frå gruppa «Leiarar»Færre enn tre svar i gruppaKan ikkje takast med',
    ]);
    for (const li of hidden) expect(li.querySelector('button')).toBeNull();
    expect(rundar.querySelectorAll('button.merk')).toHaveLength(2);
    expect(rundar.textContent).toContain(
      'Må følgjast opp6 av 14 veit ikkje kvar dei skal melde frå43 % av svara · funn-regel F12',
    );

    const samtalar = region('Samtalar');
    expect(samtalar.textContent).toContain('18. november 2026');
    expect(samtalar.textContent).toContain(
      'Dagleg leiar og resepsjonssjef · guiden «Samtale med nøkkelpersonar» · 18 spørsmål',
    );
    // «Manglar» first, then the rest in the guide's order.
    expect([...samtalar.querySelectorAll('li.hp b')].map((b) => b.textContent)).toEqual([
      'Har de ein plan for hendingar?',
      'Har de reservekopi?',
    ]);
    // The mark is the rating in the portal's words; no second line says it again.
    expect(samtalar.textContent).toContain(
      'Må følgjast oppHar de ein plan for hendingar?Høgdepunkt',
    );
    expect(samtalar.textContent).not.toContain('Vurdering:');
    expect(
      [...samtalar.querySelectorAll('.innsikt-forklaring span')].map((e) => e.textContent),
    ).toEqual(['I orden 9', 'Bør rettast 5', 'Må følgjast opp 3', 'Ikkje aktuelt 1']);
    expect(region('Høgdepunkt').textContent).toContain(
      'Ingen høgdepunkt enno. Merk fakta i listene med «Høgdepunkt», så hamnar dei her.',
    );
  });

  it('says several hidden themes in one line, so they do not push the facts off the screen', async () => {
    const d = full();
    data = {
      ...d,
      round: {
        ...d.round!,
        themes: [
          ...d.round!.themes,
          { id: 'T3', label: 'MFA', hidden: true, source: `${R}:T3` },
          { id: 'T4', label: 'Backup', hidden: true, source: `${R}:T4` },
        ],
      },
    };
    await open();
    const hidden = [...region('Rundar').querySelectorAll('li.skjult')];
    expect(hidden.map((li) => li.textContent)).toEqual([
      'Skjult3 temaFærre enn tre svar på kvart av deiKan ikkje takast med',
      'SkjultSvar frå gruppa «Leiarar»Færre enn tre svar i gruppaKan ikkje takast med',
    ]);
    expect(region('Rundar').textContent).not.toContain('Phishing');
  });

  it('marks a theme, a finding and a question, and takes a mark away again', async () => {
    await open();
    const theme = toggle('Passord: bør rettast');
    expect(theme.getAttribute('aria-pressed')).toBe('false');
    await press(theme);
    await press(toggle('6 av 14 veit ikkje kvar dei skal melde frå'));
    await press(toggle('Har de ein plan for hendingar?'));
    const posts = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts.map(([, init]) => JSON.parse(init?.body as string) as unknown)).toEqual([
      { kind: 'theme', ref: { round: R, theme: 'T1' } },
      { kind: 'finding', ref: { finding: F } },
      { kind: 'interview', ref: { interview: I, question: 'N2' } },
    ]);
    expect(toggle('Passord: bør rettast').getAttribute('aria-pressed')).toBe('true');
    expect(toggle('Har de ein plan for hendingar?').getAttribute('aria-pressed')).toBe('true');
    const panel = region('Høgdepunkt');
    expect(panel.textContent).toContain('3 valde');
    expect(panel.textContent).toContain('3 bør rettast');
    // The word stands with the colour of each highlight, and where it comes from.
    expect(panel.textContent).toContain('Bør rettast · Samtale med leiinga');

    await press(toggle('Passord: bør rettast'));
    expect(
      fetcher.mock.calls.some(([p, init]) => init?.method === 'DELETE' && p.endsWith('/h1')),
    ).toBe(true);
    expect(toggle('Passord: bør rettast').getAttribute('aria-pressed')).toBe('false');
    expect(region('Høgdepunkt').textContent).toContain('2 valde');
  });

  it('says why there are no numbers: no closed round, a round still open, no conversation', async () => {
    data = { ...full(), round: null, interview: null };
    await open();
    expect(region('Rundar').textContent).toContain(
      'Kunden har ikkje vore med i ei avslutta runde enno.',
    );
    expect(region('Samtalar').textContent).toContain('Ingen fullført samtale med kunden enno.');
    expect(view!.div.querySelectorAll('button.merk')).toHaveLength(0);
    view!.close();
    view = undefined;

    data = {
      ...full(),
      round: null,
      round_pending: { name: 'Vinter 2027', open: true },
      interview: null,
      interview_pending: { name: 'Samtalar vinter' },
    };
    await open();
    expect(region('Rundar').textContent).toContain(
      '«Vinter 2027» er open. Tala kjem når runden er avslutta og resultatet publisert.',
    );
    expect(region('Rundar').textContent).not.toContain('Kunden har ikkje vore med');
    expect(region('Samtalar').textContent).toContain(
      'Samtalen i «Samtalar vinter» er ikkje fullført enno.',
    );
  });
});

describe('«Innsikt» in one language (2.28)', () => {
  const words = () => {
    const d = full();
    return {
      ...d,
      round: {
        ...d.round!,
        zone: { ...d.round!.zone, critical: 0.37 },
        themes: d.round!.themes.map((t) => (t.hidden ? t : { ...t, critical: 0.61 })),
        findings: [
          { ...d.round!.findings[0]!, severity: 'risk' as const },
          {
            id: 'F2',
            key: 'ki.routine_hours',
            text: 'går til rutineoppgåver som kan forenklast',
            tal: '≈ 34 timar i veka',
            share: null,
            level: 'kritisk' as const,
            severity: 'opportunity' as const,
            source: 'F2',
          },
        ],
      },
    };
  };

  it('«Ord»: the share of answers with high risk, no points and no bar; an opportunity is «Moglegheit»', async () => {
    sprak = { visning: 'ord' };
    data = words();
    await open();
    const tiles = [...view!.div.querySelectorAll('.talkort')].map((t) => t.textContent);
    expect(tiles[0]).toBe(
      'Samla vurdering i siste runde' +
        'Bør rettast' +
        '37 % av svara har høg risiko · betre enn i «Vår 2026»',
    );
    expect(tiles[2]).toBe(
      'Samtale 18. november' + '3 av 17 punkt: må følgjast opp' + '5 bør rettast · 9 i orden',
    );
    const rundar = region('Rundar');
    expect(rundar.textContent).toContain(
      'Ordet seier kvar kunden står, andelen seier kor mykje som har høg risiko.',
    );
    expect(rundar.textContent).toContain('Bør rettastPassord61 % av svara har høg risiko');
    expect(rundar.querySelector('.stolpe')).toBeNull();
    expect(rundar.textContent).not.toContain('av 100');
    const marks = [...rundar.querySelectorAll('li.hp > .vmerke')].map((m) => [
      m.className,
      m.textContent,
    ]);
    expect(marks).toEqual([
      ['vmerke gul', 'Bør rettast'],
      ['vmerke raud', 'Må følgjast opp'],
      ['vmerke mog', 'Moglegheit'],
    ]);
  });

  it('a highlighted opportunity says «Moglegheit» in «Høgdepunkt», not the level it was stored with', async () => {
    const hl = (id: string, source: string, title: string) => ({
      id,
      kind: 'finding' as const,
      source,
      ref: { finding: source },
      level: 'kritisk' as const,
      origin: 'runde' as const,
      title,
      created_by: 'ZZ Admin',
      created_at: '2026-12-01T10:00:00.000Z',
    });
    data = words();
    // The stub answers with these as the stored highlights.
    marks = [hl('h1', 'F2', '≈ 34 timar i veka'), hl('h2', F, '6 av 14 veit ikkje')];
    await open();
    const panel = region('Høgdepunkt');
    expect([...panel.querySelectorAll('.valt-tal .vmerke')].map((m) => m.textContent)).toEqual([
      '1 må følgjast opp',
      '1 moglegheit',
    ]);
    expect([...panel.querySelectorAll('.valt-liste small')].map((s) => s.textContent)).toEqual([
      'Må følgjast opp · Kartlegging blant tilsette · Haust 2026 · 14.11.2026 · Funn og kommentarar',
      'Moglegheit · Kartlegging blant tilsette · Haust 2026 · 14.11.2026 · Funn og kommentarar',
    ]);
  });

  it('«Farge»: four colours for the zones and Grøn, Gul, Raud for the rest', async () => {
    sprak = { ordsett: 'farge' };
    data = words();
    await open();
    const tiles = [...view!.div.querySelectorAll('.talkort')].map((t) => t.textContent);
    expect(tiles[0]).toBe(
      'Sone i siste runde' + 'Gul' + '53 av 100 poeng · opp frå 43 i «Vår 2026»',
    );
    expect(tiles[2]).toContain('3 raud · 5 gul · 9 grøn');
    const rundar = region('Rundar');
    expect(rundar.querySelector('li.hp > .vmerke')?.className).toBe('vmerke oransje');
    expect(rundar.textContent).toContain('OransjePassord37 av 100');
    expect(toggle('Passord: oransje sone')).toBeTruthy();
    expect(
      [...region('Samtalar').querySelectorAll('.innsikt-forklaring span')].map(
        (e) => e.textContent,
      ),
    ).toEqual(['Grøn 9', 'Gul 5', 'Raud 3', 'Ikkje aktuelt 1']);
  });

  it('«Tilstand»: the words of the conversations, and a wider column for the longest of them', async () => {
    sprak = { ordsett: 'tilstand', visning: 'ord' };
    data = words();
    await open();
    expect(view!.div.querySelector('.flate.innsikt')?.classList.contains('ordsett-tilstand')).toBe(
      true,
    );
    const tiles = [...view!.div.querySelectorAll('.talkort')].map((t) => t.textContent);
    expect(tiles[2]).toBe(
      'Samtale 18. november' + '3 av 17 punkt: manglar' + '5 forbetringspotensial · 9 ivaretatt',
    );
    expect(region('Samtalar').textContent).toContain('ManglarHar de ein plan for hendingar?');
    expect(region('Rundar').textContent).toContain('ForbetringspotensialPassord');
  });
});

it('protects a highlight whose only edit is a private note and offers a reversible exclusion', async () => {
  marks = [
    {
      id: 'h1',
      kind: 'theme',
      source: `${R}:T1`,
      ref: { round: R, theme: 'T1' },
      level: 'bor',
      origin: 'runde',
      title: 'Passord',
      created_by: 'Test',
      created_at: '2026-12-01',
      has_comment: false,
      edits: { item: 'row', fields: 'notat', included: true, version: '2026-12-01' },
    },
  ];
  await open();
  await press(toggle('Passord: bør rettast'));
  const dialog = view!.div.querySelector('[role=dialog]')!;
  expect(dialog.textContent).toContain('notat');
  expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  await press(
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Ta ut av rapporten')!,
  );
  expect(fetcher.mock.calls.find(([p]) => p.endsWith('/report/items/row'))?.[1]?.body).toBe(
    JSON.stringify({ field: 'included', value: false, expect: true }),
  );
});
