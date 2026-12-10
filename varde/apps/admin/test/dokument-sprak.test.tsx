// Eitt språk (2.29) in what the client gets besides the round report: the referat says each rating in the
// portal's set of words (never the person's own choice), «Merk som sendt» and «Angre» record by hand that
// it went (on the screen, not on paper), and the sheet of «Rapport» shows the zone the server composed
// with its number under the word.
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RapportArk } from '../src/rapport-ark.js';
import type { Sheet } from '../src/rapport-models.js';
import type { Counts, Referat } from '../src/samtale-models.js';
import { Ark, ReferatPage } from '../src/samtale-referat.js';
import { button, mount, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  localStorage.removeItem('varde:sprak');
});

const counts = (ivaretatt: number, forbetring: number, manglar: number, na = 0): Counts => ({
  ivaretatt,
  forbetring,
  manglar,
  ikkje_aktuelt: na,
  none: 0,
});
const referat = (
  over: Partial<Referat & { referat_sent_at: string | null }> = {},
): Referat & { referat_sent_at: string | null } => ({
  id: 'i1',
  status: 'done',
  held_on: '2026-12-09',
  done_at: '2026-12-09T14:30:00Z',
  client: { id: 'k1', name: 'ZZ Test AS' },
  round: { id: 'r1', name: 'Haust 2026' },
  interviewees: [{ role: 'dagleg leiar' }],
  interviewers: ['Vardahei'],
  summary: '',
  agreed: '',
  counts: counts(1, 1, 1, 1),
  referat_sent_at: null,
  questions: [
    {
      id: 'N1',
      no: 1,
      short: 'Sterke passord',
      section: 'A',
      answer: 'Ja',
      rating: 'ivaretatt',
      action: '',
    },
    {
      id: 'N2',
      no: 2,
      short: 'IT-ansvar',
      section: 'A',
      answer: '',
      rating: 'forbetring',
      action: 'Avklar',
    },
    {
      id: 'N3',
      no: 3,
      short: 'Delte passord',
      section: 'B',
      answer: '',
      rating: 'manglar',
      action: 'Slutt',
    },
    {
      id: 'N4',
      no: 4,
      short: 'Skytenester',
      section: 'B',
      answer: '',
      rating: 'ikkje_aktuelt',
      action: '',
    },
  ],
  ...over,
});

describe('the referat in the portal’s words', () => {
  it('«Handling»: the counts and every rating in its words; «Ikkje aktuelt» stays as it is', () => {
    view = mount(<Ark r={referat()} ordsett="handling" />);
    const [one, two] = [...view.div.querySelectorAll('article.sm-ark')];
    expect(one!.querySelector('.sm-ark-fordeling')!.textContent).toBe(
      '✓I orden: 1!Bør rettast: 1✕Må følgjast opp: 1·Ikkje aktuelt: 1',
    );
    expect([...one!.querySelectorAll('tbody tr')].map((tr) => tr.textContent)).toEqual([
      '3Delte passord✕Må følgjast oppSlutt',
      '2IT-ansvar!Bør rettastAvklar',
    ]);
    expect(two!.querySelector('tbody tr:last-child')!.textContent).toBe(
      '4Skytenester·Ikkje aktuelt',
    );
    // Words, never points: the referat has the counts of the client's own answers.
    expect(view.div.textContent).not.toMatch(/poeng|av 100|Manglar|Forbetringspotensial/);
  });

  it('«Farge» says the colour beside its glyph; nothing to look at says the words of the set', () => {
    view = mount(<Ark r={referat()} ordsett="farge" />);
    expect(view.div.querySelector('.sm-ark-fordeling')!.textContent).toBe(
      '✓Grøn: 1!Gul: 1✕Raud: 1·Ikkje aktuelt: 1',
    );
    view.close();
    const fine = referat({
      counts: counts(1, 0, 0),
      questions: [referat().questions[0]!],
    });
    view = mount(<Ark r={fine} ordsett="handling" />);
    expect(view.div.textContent).toContain(
      'Ingen punkt er vurderte som «Må følgjast opp» eller «Bør rettast».',
    );
  });
});

describe('«Merk som sendt» on the referat page', () => {
  const page = async (r: ReturnType<typeof referat>, sprak: object = {}) => {
    const sent: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/admin/sprak') return Promise.resolve(new Response(JSON.stringify(sprak)));
        if (init?.method === 'PUT') {
          const body = JSON.parse(init.body as string) as { sent: boolean };
          sent.push({ url, body });
          return Promise.resolve(
            new Response(
              JSON.stringify({ referat_sent_at: body.sent ? '2026-12-10T09:00:00.000Z' : null }),
            ),
          );
        }
        return Promise.resolve(new Response(JSON.stringify(r)));
      }),
    );
    view = mount(<ReferatPage id="i1" />, true);
    await settle();
    return sent;
  };

  it('marks a finished referat as sent and takes it back; the focus stays on the button', async () => {
    const sent = await page(referat());
    const bar = () => view!.div.querySelector('.sm-sendt')!;
    expect(bar().textContent).toContain('Ikkje sendt.');
    // On the screen only: the bar is not part of the sheets that are printed.
    expect(view!.div.querySelector('.sm-ark-rad')!.contains(bar())).toBe(false);
    const markIt = button(view!.div, 'Merk som sendt');
    markIt.focus();
    act(() => {
      markIt.click();
    });
    await settle();
    expect(sent).toEqual([{ url: '/api/admin/interviews/i1/referat-sent', body: { sent: true } }]);
    expect(bar().textContent).toContain('Sendt 10. desember');
    expect(bar().className).toContain('sm-ok');
    const undo = button(view!.div, 'Angre');
    expect(undo.getAttribute('aria-label')).toBe('Angre at referatet er sendt');
    expect(document.activeElement).toBe(undo);
    act(() => {
      undo.click();
    });
    await settle();
    expect(sent[1]).toEqual({
      url: '/api/admin/interviews/i1/referat-sent',
      body: { sent: false },
    });
    expect(bar().textContent).toContain('Ikkje sendt.');
  });

  it('a conversation not finished has nothing to mark; the words are the portal’s', async () => {
    await page(referat({ status: 'in_progress' }), { ordsett: 'farge', visning: 'ord' });
    expect(view!.div.querySelector('.sm-sendt')).toBeNull();
    expect(view!.div.querySelector('.sm-ark-fordeling')!.textContent).toContain('Raud: 1');
  });

  it('a referat already marked says when', async () => {
    await page(referat({ referat_sent_at: '2026-12-04T12:00:00.000Z' }));
    expect(view!.div.querySelector('.sm-sendt')!.textContent).toContain('Sendt 4. desember');
  });
});

describe('the sheet of «Rapport»', () => {
  const sheet = (tal: Sheet['tal']): Sheet => ({
    title: 'IT-status for ZZ Test AS',
    meta: 'ZZ Test AS · Desember 2026',
    samandrag: null,
    tal,
    tiltak: null,
    funn: null,
    bra: null,
    grunnlag: null,
    footer: ['Vardahei IT', 'IT-status · ZZ Test AS'],
    print: true,
    sprak: { ordsett: 'handling', kunde: 'poeng' },
  });
  it('the zone tile says what the server composed: the label, the word and the number under it', () => {
    view = mount(
      <RapportArk
        sheet={sheet({
          zone: 1,
          zone_label: 'Samla vurdering i kartlegginga',
          zone_word: 'Bør rettast',
          zone_note: '59 av 100 poeng',
          respondents: 18,
          follow: 3,
        })}
      />,
    );
    const tiles = [...view.div.querySelectorAll('.a-boks')].map((b) => b.textContent);
    expect(tiles).toEqual([
      'Samla vurdering i kartlegginga' + 'Bør rettast' + '59 av 100 poeng',
      'Svar frå tilsette18',
      'Punkt å følgje opp3',
    ]);
    view.close();
    view = mount(
      <RapportArk
        sheet={sheet({
          zone: 2,
          zone_label: 'Sone i kartlegginga',
          zone_word: 'Oransje',
          zone_note: null,
          respondents: null,
          follow: 0,
        })}
      />,
    );
    expect(view.div.querySelector('.a-boks')!.textContent).toBe('Sone i kartleggingaOransje');
  });
});
