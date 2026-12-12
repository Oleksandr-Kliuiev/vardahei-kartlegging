// Client report in the admin (5.1): the A4 sheet shows hidden numbers as «–», the PDF button
// needs the human check, a new language or client resets it, and the round card links to the
// report only for a closed round with released snapshots. Eitt språk (2.29): the sheet speaks the
// portal's set of words in its language and gives points or not as «Kunden får» says, whatever the
// person's own choice.
import { act, useEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findBokmal } from '../../../packages/schema/src/i18n/nn-stoplist.js';
import { RoundReports } from '../src/report-page.js';
import type { Round } from '../src/models.js';
import { ReportSheet, type ReportSprak } from '../src/report-sheet.js';
import { type ClientReport, TEXTS } from '../src/report-texts.js';
import { RoundClientCard } from '../src/round-client.js';
import { button, mount, settle } from './support.js';

const POENG: ReportSprak = { ordsett: 'handling', kunde: 'poeng' };
const ORD: ReportSprak = { ordsett: 'handling', kunde: 'ord' };

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const stats = (mean: number | null, critical: number | null, zone: number | null) => ({
  mean,
  critical,
  zone,
});
const report = (lang: 'nn' | 'en' | 'nb' = 'nn'): ClientReport => ({
  class: 'aggregate',
  round_client: 'rc-1',
  round: {
    id: 'r',
    name: 'Syntetisk runde',
    type: 'regular',
    opened: '2026-10-01',
    closed: '2026-10-14',
  },
  client: { name: 'Syntetisk kunde' },
  template: 'tryggleik',
  lang,
  languages: ['nn', 'en', 'nb'],
  generated: '2026-10-16',
  contact: {
    name: 'Vardahei IT',
    phone: '+47 930 94 567',
    email: 'post@vardahei.no',
    hours: { nn: 'Måndag til fredag 08–16', en: 'Monday to Friday 08–16' },
  },
  respondents: 12,
  zone: stats(1.23, 0.31, 1),
  findings: [
    {
      key: 'tryggleik.f14',
      level: 'high',
      severity: 'risk',
      lang: lang === 'en' ? 'en' : 'nn',
      tal: lang === 'en' ? '5 of 12' : '5 av 12',
      text: lang === 'en' ? 'do not use MFA' : 'brukar ikkje MFA',
      action: lang === 'en' ? 'Turn on MFA.' : 'Slå på MFA.',
    },
  ],
  questions: [
    { id: 'F3', label: 'Fokus på sikkerheit', ...stats(0.94, 0.25, 1), before: stats(0.8, 0.2, 1) },
    { id: 'F4', label: 'Opplevd svindelforsøk', ...stats(null, null, null), before: null },
  ],
  comparison: {
    round: { name: 'Runde 1 (Forms, januar 2026)', type: 'external_import' },
    degree: 'comparable',
    before: { ...stats(1.06, 0.27, 1), respondents: 10 },
    now: { ...stats(1.23, 0.31, 1), respondents: 12 },
    change: { mean: { delta: 0.17, kind: 'verre' }, critical: { delta: 4, kind: 'verre' } },
  },
});

describe('A4 sheet', () => {
  it('words with every zone colour, «–» for hidden cells, no controls on the paper', () => {
    view = mount(<ReportSheet report={report()} sprak={POENG} />);
    const text = view.div.textContent ?? '';
    expect(text).toContain('IT-tryggleik hos');
    expect(text).toContain('Syntetisk kunde');
    expect(text).toContain('Laga 16. oktober 2026');
    expect(text).toContain('Syntetisk runde · 1.–14. oktober 2026');
    expect(text).toContain('Poeng59av 100');
    expect(text).toContain('Svar med høg risiko31 %');
    expect(text).toContain('5 av 12');
    expect(text).toContain('Samanlikna med Runde 1 (Forms, januar 2026)');
    // 1,06 → 1,23 of 3 is 65 → 59 of 100: higher is better, so it went down.
    expect(text).toContain('Poeng6559−6, verre');
    expect(text).toContain('+4 prosentpoeng, verre');
    expect(text).toMatch(/omtrentleg/);
    expect(text).toContain('Spørsmål om rapporten? Ta kontakt med oss.');
    expect(text).toContain(
      'Vardahei IT · +47 930 94 567 · post@vardahei.no · Måndag til fredag 08–16',
    );
    const hiddenRow = [...view.div.querySelectorAll('tbody tr')].find((r) =>
      r.textContent?.startsWith('Opplevd svindelforsøk'),
    )!;
    expect([...hiddenRow.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
      '–',
      '–',
      '–',
      '–',
    ]);
    const zones = view.div.querySelectorAll('.rapport-sone.gul');
    expect(zones.length).toBeGreaterThan(0);
    for (const zone of zones) expect(zone.textContent).toBe('Bør rettast');
    expect(view.div.querySelectorAll('button, input, select, a')).toHaveLength(0);
    expect(view.div.querySelectorAll('.rapport-side')).toHaveLength(2);
  });
  it('Poeng: points 0–100 where higher is better, the share with high risk, the set’s words', () => {
    view = mount(<ReportSheet report={report()} sprak={POENG} />);
    const text = view.div.textContent ?? '';
    expect(text).toContain('Samla vurderingBør rettast');
    expect(text).toContain(
      'Poenga går frå 0 til 100. Høgare er betre: 100 betyr at alle svara er i orden.',
    );
    // Question for question: zone word, points, share, the points of the round before.
    const row = [...view.div.querySelectorAll('tbody tr')].find((r) =>
      r.textContent?.startsWith('Fokus på sikkerheit'),
    )!;
    expect([...row.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
      'Bør rettast',
      '69',
      '25 %',
      '73',
    ]);
    expect(view.div.querySelector('.rapport-niva')?.className).toBe('rapport-niva raud');
    expect(view.div.querySelector('.rapport-niva')?.textContent).toBe('Må følgjast opp');
    for (const old of ['Snittscore', 'snittscore', 'Kritisk andel', 'av 3', 'Lågare er betre'])
      expect(text, old).not.toContain(old);
  });
  it('Ord: no points anywhere; the word and the share with high risk stand alone', () => {
    view = mount(<ReportSheet report={report()} sprak={ORD} />);
    const text = view.div.textContent ?? '';
    expect(text).not.toMatch(/Poeng|poeng frå|av 100/);
    expect(text).not.toContain('59');
    expect(text).toContain('Samla vurderingBør rettast');
    expect(text).toContain('Svar med høg risiko31 %');
    expect(text).toContain(
      'Vurderinga byggjer på svara frå dei tilsette. Andelen viser kor mange svar som har høg risiko.',
    );
    const head = [...view.div.querySelectorAll('.rapport-tabell:not(.kort-tabell) thead th')];
    expect(head.map((th) => th.textContent)).toEqual([
      'Spørsmål',
      'Samla vurdering',
      'Svar med høg risiko',
      'Førre runde',
    ]);
    // The round before as its share, not as points.
    const row = [...view.div.querySelectorAll('tbody tr')].find((r) =>
      r.textContent?.startsWith('Fokus på sikkerheit'),
    )!;
    expect([...row.querySelectorAll('td')].map((td) => td.textContent)).toEqual([
      'Bør rettast',
      '25 %',
      '20 %',
    ]);
    const compare = view.div.querySelector('.kort-tabell tbody')!;
    expect([...compare.querySelectorAll('th')].map((th) => th.textContent)).toEqual([
      'Svar med høg risiko',
      'Samla vurdering',
    ]);
  });
  it('«Farge» keeps the four colours; «Tilstand» says its words; an opportunity is «Moglegheit»', () => {
    const r = report();
    const withOpportunity: ClientReport = {
      ...r,
      zone: { mean: 2.1, critical: 0.61, zone: 2 },
      findings: [
        ...r.findings,
        { ...r.findings[0]!, key: 'ki.k3', severity: 'opportunity', level: 'high' },
        { ...r.findings[0]!, key: 'tryggleik.f8', level: 'medium' },
      ],
    };
    view = mount(
      <ReportSheet report={withOpportunity} sprak={{ ordsett: 'farge', kunde: 'poeng' }} />,
    );
    let text = view.div.textContent ?? '';
    expect(text).toContain('SoneOransje');
    expect(view.div.querySelector('.rapport-boks.sone-oransje')).not.toBeNull();
    expect(
      [...view.div.querySelectorAll('.rapport-niva')].map((n) => [n.className, n.textContent]),
    ).toEqual([
      ['rapport-niva raud', 'Raud'],
      ['rapport-niva mog', 'Moglegheit'],
      ['rapport-niva gul', 'Gul'],
    ]);
    view.close();
    view = mount(
      <ReportSheet report={withOpportunity} sprak={{ ordsett: 'tilstand', kunde: 'poeng' }} />,
    );
    text = view.div.textContent ?? '';
    // Orange and yellow are one word with three words, on the yellow colour.
    expect(text).toContain('Samla vurderingForbetringspotensial');
    expect(view.div.querySelector('.rapport-boks.sone-gul')).not.toBeNull();
    expect([...view.div.querySelectorAll('.rapport-niva')].map((n) => n.textContent)).toEqual([
      'Manglar',
      'Moglegheit',
      'Forbetringspotensial',
    ]);
  });
  it('Bokmål and English say the same in their own words', () => {
    view = mount(<ReportSheet report={report('nb')} sprak={POENG} />);
    let text = view.div.textContent ?? '';
    expect(text).toContain('Samlet vurderingBør rettes');
    expect(text).toContain('Svar med høy risiko31 %');
    expect(text).toContain('Må følges opp');
    expect(text).toContain(
      'Poengene går fra 0 til 100. Høyere er bedre: 100 betyr at alle svarene er i orden.',
    );
    view.close();
    view = mount(<ReportSheet report={report('nb')} sprak={{ ordsett: 'farge', kunde: 'ord' }} />);
    text = view.div.textContent ?? '';
    expect(text).toContain('SoneGul');
    expect(text).toContain('Rød');
    expect(text).toContain('Andelen viser hvor mange svar som har høy risiko.');
    view.close();
    view = mount(<ReportSheet report={report('en')} sprak={POENG} />);
    text = view.div.textContent ?? '';
    expect(text).toContain('Overall assessmentShould be fixed');
    expect(text).toContain('Points59of 100');
    expect(text).toContain('Answers with high risk31%');
    expect(text).toContain('Must be followed up');
    expect(text).toContain('Higher is better');
  });
  it('English sheet and a client below k: no numbers at all', () => {
    const r = report('en');
    view = mount(
      <ReportSheet
        report={{
          ...r,
          respondents: null,
          zone: stats(null, null, null),
          questions: r.questions.map((q) => ({ ...q, ...stats(null, null, null), before: null })),
          findings: [],
          comparison: null,
        }}
        sprak={POENG}
      />,
    );
    const text = view.div.textContent ?? '';
    expect(text).toContain('IT security at');
    expect(text).toContain('at least three people');
    expect(text).toContain('We can arrange another round');
    expect(text).toContain('Too few responses to assess IT security.');
    expect(text).not.toContain('We found no clear problems');
    expect(view.div.querySelectorAll('.rapport-side')).toHaveLength(1);
    expect(text).toContain('Questions about the report? Get in touch.');
    expect(text).toContain('Monday to Friday 08–16');
    expect(text).not.toMatch(/\d+ of \d+|What we suggest|Compared with/);
  });
  it('keeps published results when the total is hidden, and distinguishes a valid round without findings', () => {
    const r = report();
    view = mount(<ReportSheet report={{ ...r, respondents: null, findings: [] }} sprak={POENG} />);
    expect(view.div.textContent).toContain(TEXTS.nn.noFindings);
    expect(view.div.textContent).not.toContain(TEXTS.nn.insufficient.tryggleik);
    expect(view.div.querySelectorAll('.rapport-side')).toHaveLength(2);
  });
  it('nynorsk texts have no bokmål forms', () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (typeof v === 'function')
        strings.push(String((v as (...a: string[]) => string)('1', '2')));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(TEXTS.nn);
    expect(strings.length).toBeGreaterThan(30);
    expect(strings.flatMap(findBokmal)).toEqual([]);
  });
});

describe('Rapportar page', () => {
  const rounds = [
    {
      id: 'r',
      name: 'Syntetisk runde',
      status: 'closed',
      template_version_id: 'v',
      round_clients: [
        {
          id: 'rc-1',
          client_id: 'c',
          client: { name: 'Syntetisk kunde' },
          status: 'closed',
          deadline: null,
          released: true,
        },
        {
          id: 'rc-2',
          client_id: 'd',
          client: { name: 'Utan tal' },
          status: 'closed',
          deadline: null,
          released: false,
        },
      ],
    },
    { id: 'o', name: 'Open runde', status: 'open', template_version_id: 'v', round_clients: [] },
  ];
  it('a person reads it before the PDF; language and client changes reset the check', async () => {
    const fetcher = vi.fn((path: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            path === '/api/admin/rounds'
              ? rounds
              : path === '/api/admin/sprak'
                ? {}
                : report(path.endsWith('lang=en') ? 'en' : 'nn'),
          ),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const print = vi.fn();
    vi.stubGlobal('print', print);
    // The round page passes the client from the address (2.17): choosing one changes the address.
    function Page() {
      const [path, setPath] = useState(window.location.pathname);
      useEffect(() => {
        const pop = () => setPath(window.location.pathname);
        window.addEventListener('popstate', pop);
        return () => window.removeEventListener('popstate', pop);
      }, []);
      const rc = /\/rapportar\/([^/]+)$/.exec(path)?.[1];
      return <RoundReports round={rounds[0] as Round} rc={rc} />;
    }
    window.history.replaceState(null, '', '/admin/rounds/r/rapportar');
    view = mount(<Page />, true);
    await settle();
    const [clientSelect, other] = [...view.div.querySelectorAll('select')];
    expect(other).toBeUndefined();
    expect([...clientSelect!.options].map((o) => o.text)).toEqual(['Vel kunde', 'Syntetisk kunde']);
    expect(fetcher.mock.calls.some(([p]) => p.includes('/report'))).toBe(false);
    act(() => {
      clientSelect!.value = 'rc-1';
      clientSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(window.location.pathname).toBe('/admin/rounds/r/rapportar/rc-1');
    expect(fetcher).toHaveBeenCalledWith('/api/admin/round-clients/rc-1/report', expect.anything());
    expect(view.div.querySelector('.sjekk')?.textContent).toContain('Det viktigaste funnet');
    const save = button(view.div, 'Lagre som PDF');
    expect(save.disabled).toBe(true);
    const check = () => view!.div.querySelector<HTMLInputElement>('.brytar input')!;
    act(() => {
      check().click();
    });
    expect(save.disabled).toBe(false);
    act(() => {
      save.click();
    });
    expect(print).toHaveBeenCalledTimes(1);
    act(() => {
      button(view!.div, 'English').click();
    });
    await settle();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/admin/round-clients/rc-1/report?lang=en',
      expect.anything(),
    );
    expect(check().checked).toBe(false);
    expect(button(view.div, 'Lagre som PDF').disabled).toBe(true);
    expect(view.div.querySelector('.rapport-side')?.textContent).toContain('IT security at');
  });

  it('previews what the client gets, not the person’s own choice, and says so when they differ', async () => {
    localStorage.removeItem('varde:sprak');
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              path === '/api/admin/sprak' ? { kunde: 'ord', visning: 'poeng' } : report(),
            ),
          ),
        ),
      ),
    );
    view = mount(<RoundReports round={rounds[0] as Round} rc="rc-1" />, true);
    const sheet = () => view!.div.querySelector('.rapport-ark')?.textContent ?? '';
    const note = () =>
      [...view!.div.querySelectorAll('.forklaring')].find((p) =>
        p.textContent?.startsWith('Slik ser kunden det'),
      );
    const check = () => view!.div.querySelector<HTMLInputElement>('.brytar input')!;
    await vi.waitFor(async () => {
      await settle();
      expect(sheet()).toContain('Svar med høg risiko31 %');
    });
    expect(sheet()).not.toMatch(/Poeng/);
    expect(view.div.querySelector('.sjekk')?.textContent).toContain(
      'Samla vurdering for bedrifta og svar med høg risiko',
    );
    expect(note()?.textContent).toContain(
      'Slik ser kunden det: ordet og kor mange svar som har høg risiko, utan poeng.',
    );
    expect(note()?.querySelector('a')?.getAttribute('href')).toBe('/admin/settings');
    // Another setting is another sheet: the check is taken back.
    act(() => {
      check().click();
    });
    expect(check().checked).toBe(true);
    act(() => {
      view!.client.setQueryData(['sprak'], {
        ordsett: 'farge',
        kunde: 'poeng',
        visning: 'poeng',
        saved: true,
      });
    });
    await settle();
    expect(check().checked).toBe(false);
    expect(sheet()).toContain('Poeng59av 100');
    expect(sheet()).toContain('SoneGul');
    expect(view.div.querySelector('.sjekk')?.textContent).toContain(
      'Sone for bedrifta, poeng og svar med høg risiko',
    );
    // The same as the person's own: nothing to explain.
    expect(note()).toBeUndefined();
    localStorage.removeItem('varde:sprak');
  });
});

describe('round client card', () => {
  const rc = {
    id: 'rc-1',
    client_id: 'c',
    client: { name: 'Syntetisk kunde' },
    status: 'closed',
    deadline: null,
    released: true,
  };
  it('links to the report only when the round is closed and released', () => {
    view = mount(<RoundClientCard rc={rc} round="r" reportReady />, true);
    const link = view.div.querySelector<HTMLAnchorElement>(
      'a[href="/admin/rounds/r/rapportar/rc-1"]',
    );
    expect(link?.textContent).toBe('Rapport frå runden');
    view.close();
    view = mount(<RoundClientCard rc={rc} round="r" />, true);
    expect(view.div.querySelector('a[href*="/rapportar"]')).toBeNull();
  });
});
