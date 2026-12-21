// «Korleis vi vurderer» (17.12): the limits of the zones in points and in the mean as the zone definition
// says them, the worst mean of a person, the limit of each kind of finding rule, and the page under
// Innstillingar built from what the server counts with, in Nynorsk.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findBokmal } from '../../../packages/schema/src/i18n/nn-stoplist.js';
import type { Rule, RuleSummary } from '../src/funn-models.js';
import { resolve } from '../src/routes.js';
import { VurderingPage } from '../src/vurdering-page.js';
import { grenser, regelGrense, verstePersonSnitt, type Vurdering } from '../src/vurdering-tal.js';
import { mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  localStorage.removeItem('varde:sprak');
  window.location.hash = '';
});

const opt = (id: string, label: string, score: number) => ({ id, label, score });
const scored: Vurdering['surveys'][number]['scored'] = [
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `F${i + 3}`,
    label: `Spørsmål ${i + 3}`,
    options: [opt('ja', 'Ja', 0), opt('usikker', 'Usikker', 1), opt('nei', 'Nei', 2)],
  })),
  ...['F15', 'F16', 'F17', 'F18'].map((id) => ({
    id,
    label: `Spørsmål ${id}`,
    options: [opt('ja', 'Ja', 3), opt('nei', 'Nei', 0)],
  })),
];
const data: Vurdering = {
  k: 3,
  admin_k: 1,
  surveys: [
    {
      key: 'tryggleik',
      name: 'IT-tryggleik',
      version_no: 3,
      published_at: '2026-11-02T10:00:00.000Z',
      scored,
      unscored: [
        { id: 'F1', label: 'Initialar' },
        { id: 'F2', label: 'Rolle' },
        { id: 'F20', label: null },
      ],
      leader_questions: 19,
      zone: {
        person: { bounds: [1, 2, 3], compare: '>=' },
        aggregate: { bounds: [0.5, 1.5, 2.5], compare: '>' },
      },
    },
  ],
};
const rule = (over: Partial<Rule>): Rule => ({
  key: 'tryggleik.f12',
  version: 1,
  channel: 'aggregate',
  metric_key: 'tryggleik.f12.distribution',
  options: ['nei'],
  basis: 'tryggleik.f12.distribution',
  threshold: { medium: 0.15, high: 0.3 },
  min_count: 2,
  text: { nn: 'veit ikkje kor dei skal melde frå', en: '' },
  action_text: { nn: '', en: '' },
  severity: 'risk',
  order: 0,
  ...over,
});
const summary = (r: Rule, q: string): RuleSummary => ({
  key: r.key,
  version: 1,
  versions: 1,
  rule: r,
  questions: [{ id: q, label: q }],
});

describe('limits and rules in words', () => {
  it('tells the zone limits of a group and of a person in points and in the mean', () => {
    expect(grenser(data.surveys[0]!.zone!.aggregate).map((g) => g.poeng)).toEqual([
      'frå 83',
      '50–83',
      '17–50',
      'under 17',
    ]);
    expect(grenser(data.surveys[0]!.zone!.person)).toEqual([
      { poeng: 'over 67', snitt: 'under 1' },
      { poeng: '33–67', snitt: 'frå 1 til 2' },
      { poeng: 'under 33', snitt: 'frå 2 til 3' },
      { poeng: '0', snitt: 'frå 3' },
    ]);
  });

  it('finds the worst mean a person can get: 2,25 with twelve questions at 2 and four at 3', () => {
    expect(verstePersonSnitt(scored)).toBe(2.25);
    expect(verstePersonSnitt([])).toBeNull();
  });

  it('says the limit of each kind of rule', () => {
    expect(regelGrense(rule({}))).toBe('Frå 15 %, høg frå 30 %, minst 2 personar');
    expect(regelGrense(rule({ channel: 'leader' }))).toBe('Eitt svar frå leiaren er nok');
    expect(
      regelGrense(
        rule({
          channel: 'leader',
          computed: 'f12_b13',
          threshold: { medium: 0.6, high: 1 },
          min_count: 3,
        }),
      ),
    ).toBe('Minst 60 % svarar «Ja» på F12, minst 3 svar');
  });
});

describe('the page under Innstillingar', () => {
  it('has its own address, heading and tab next to Innstillingar', () => {
    const p = resolve('/admin/settings/vurdering', '');
    expect(p.heading?.title).toBe('Korleis vi vurderer');
    expect(resolve('/admin/settings', '').heading?.title).toBe('Innstillingar');
  });

  it('shows the points, the limits, the rules and k the server counts with, in Nynorsk', async () => {
    const asked: string[] = [];
    const answer = (path: string) => {
      asked.push(path);
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      if (path === '/api/admin/vurdering') return json(data);
      if (path === '/api/admin/sprak')
        return json({ ordsett: 'handling', kunde: 'poeng', visning: 'poeng', saved: true });
      if (path.includes('channel=aggregate'))
        return json([
          summary(rule({}), 'F12'),
          summary(
            rule({ key: 'tryggleik.f5', text: { nn: 'kjenner ingen rutine', en: '' } }),
            'F5',
          ),
        ]);
      if (path.includes('channel=leader'))
        return json([
          summary(
            rule({
              key: 'tryggleik.leader_b13',
              channel: 'leader',
              text: { nn: 'har ingen plan', en: '' },
            }),
            'B13',
          ),
        ]);
      return new Response('{}', { status: 404 });
    };
    vi.stubGlobal('fetch', (path: string) => Promise.resolve(answer(path)));
    view = mount(<VurderingPage />, true);
    await settle();
    const text = view.div.textContent ?? '';
    expect(text).toContain('Frå «IT-tryggleik», versjon 3');
    for (const h of [
      'Poeng for kvart svar',
      'Frå svar til tal',
      'Grenser for sonene',
      'Når blir noko eit funn',
      'Kven ser kva',
    ])
      expect(text).toContain(h);
    // Points per answer, worst last, with the colour of the risk.
    const f15 = [...view.div.querySelectorAll('tr')].find((r) => r.textContent?.startsWith('F15'));
    expect([...f15!.querySelectorAll('.vmerke')].map((m) => [m.className, m.textContent])).toEqual([
      ['vmerke gron', 'Nei 0'],
      ['vmerke raud', 'Ja 3'],
    ]);
    expect(text).toContain('Gir ikkje poeng: F1 Initialar, F2 Rolle, F20.');
    // Limits in points with the mean, the set's own word, and why no person is red.
    expect(text).toContain('frå 83 snitt til og med 0,5');
    expect(text).toContain('Bør rettast');
    expect(text).toContain(
      'Med svar på alle 16 spørsmåla er det høgaste moglege snittet 2,25 (25 poeng)',
    );
    expect(text).toContain('kan difor hamne i raud sone');
    expect(text).toContain('både 0,5 og 0,5125 i snitt 83 poeng');
    // Rules from the finding rules, with the answers that count by their label.
    expect(text).toContain('… veit ikkje kor dei skal melde frå');
    expect(text).toContain('Nei');
    expect(text).toContain('Eitt svar frå leiaren er nok');
    expect(text).toContain('færre enn 3 svar');
    expect(text).toContain('frå første svar');
    expect(asked).toContain('/api/admin/finding-rules?family=tryggleik&channel=leader');
    // Rules in the order of their questions: F5 before F12.
    expect(text.indexOf('kjenner ingen rutine')).toBeLessThan(text.indexOf('veit ikkje kor dei'));
    expect(findBokmal(text)).toEqual([]);
  });

  it('says so when no published survey gives points', async () => {
    vi.stubGlobal('fetch', (path: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(path === '/api/admin/vurdering' ? { ...data, surveys: [] } : {}),
          { status: 200 },
        ),
      ),
    );
    view = mount(<VurderingPage />, true);
    await settle();
    expect(view.div.textContent).toContain('Ingen publiserte skjema gir poeng enno.');
    expect(view.div.textContent).toContain('færre enn 3 svar');
  });
});
