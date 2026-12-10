// Eitt språk (2.27): the words of each set, how zones, findings and points are shown, the person's switch
// and the portal setting in Innstillingar.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findingMark,
  levelOfZone,
  levelWord,
  markWord,
  poeng,
  poengText,
  riskText,
  sprakOf,
  zoneClass,
  zoneWord,
} from '../src/sprak.js';
import { SprakInnstilling } from '../src/sprak-innstilling.js';
import { SoneMerke, VurderingBrytar } from '../src/sprak-val.js';
import { button, mount, settle } from './support.js';

describe('the words and numbers of «Eitt språk»', () => {
  it('each set has its own three words, in Nynorsk and Bokmål', () => {
    expect(levelWord('kritisk', 'handling')).toBe('Må følgjast opp');
    expect(levelWord('bor', 'handling', 'nb')).toBe('Bør rettes');
    expect(levelWord('ok', 'tilstand')).toBe('Ivaretatt');
    expect(levelWord('kritisk', 'farge', 'nb')).toBe('Rød');
  });

  it('a zone says its level; «Farge» keeps the four colours, the others make gul and oransje one', () => {
    expect([0, 1, 2, 3].map(levelOfZone)).toEqual(['ok', 'bor', 'bor', 'kritisk']);
    expect(zoneWord(2, 'handling')).toBe('Bør rettast');
    expect(zoneWord(2, 'farge')).toBe('Oransje');
    expect(zoneWord(null, 'handling')).toBe('–');
    expect(zoneClass(2, 'handling')).toBe('gul');
    expect(zoneClass(2, 'farge')).toBe('oransje');
  });

  it('an opportunity is not a risk: it gets its own mark', () => {
    expect(findingMark({ severity: 'risk', level: 'high' })).toBe('kritisk');
    expect(findingMark({ severity: 'risk', level: 'medium' })).toBe('bor');
    expect(markWord(findingMark({ severity: 'opportunity', level: 'high' }), 'handling')).toBe(
      'Moglegheit',
    );
  });

  it('points run from 0 to 100, higher is better; the share of high risk stands without them', () => {
    expect(poeng(0)).toBe(100);
    expect(poeng(3)).toBe(0);
    expect(poeng(1.23)).toBe(59);
    expect(poengText(null)).toBe('–');
    expect(riskText(0.37)).toBe('37 % av svara har høg risiko');
    expect(riskText(0.37, 'nb')).toBe('37 % av svarene har høy risiko');
  });

  it('anything missing or unknown from the server is the default', () => {
    expect(sprakOf({ ok: true })).toEqual({
      ordsett: 'handling',
      kunde: 'poeng',
      visning: 'poeng',
      saved: false,
    });
    expect(sprakOf({ ordsett: 'farge', kunde: 'ord', visning: 'tal', saved: true })).toMatchObject({
      ordsett: 'farge',
      kunde: 'ord',
      visning: 'poeng',
    });
  });
});

describe('the switch and the setting', () => {
  let saved: Record<string, unknown> = {};
  const fetcher = vi.fn((path: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      saved = { ...saved, ...(JSON.parse(init.body as string) as object), saved: true };
      return Promise.resolve(new Response(JSON.stringify(saved)));
    }
    return Promise.resolve(
      new Response(JSON.stringify(path === '/api/admin/sprak' ? saved : { ok: true })),
    );
  });
  let view: ReturnType<typeof mount> | undefined;
  beforeEach(() => {
    saved = { ordsett: 'tilstand', kunde: 'ord', visning: 'ord', saved: true };
    fetcher.mockClear();
    localStorage.clear();
    vi.stubGlobal('fetch', fetcher);
  });
  afterEach(() => {
    view?.close();
    view = undefined;
    vi.unstubAllGlobals();
  });
  const puts = () =>
    fetcher.mock.calls
      .filter(([, init]) => init?.method === 'PUT')
      .map(([p, init]) => [p, JSON.parse(init?.body as string) as unknown]);

  it("shows the person's own choice, saves a new one and remembers it in this browser", async () => {
    view = mount(
      <>
        <VurderingBrytar />
        <SoneMerke zone={3} />
      </>,
      true,
    );
    await settle();
    const ord = button(view.div, 'Ord');
    expect(ord.getAttribute('aria-pressed')).toBe('true');
    expect(view.div.querySelector('.vmerke')?.textContent).toBe('Manglar');
    act(() => button(view!.div, 'Poeng').click());
    await settle();
    expect(puts()).toEqual([['/api/admin/sprak/visning', { visning: 'poeng' }]]);
    expect(button(view.div, 'Poeng').getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('varde:sprak') ?? '{}')).toMatchObject({
      visning: 'poeng',
    });
  });

  it('Innstillingar saves the words and what the client gets for the whole portal', async () => {
    view = mount(<SprakInnstilling />, true);
    await settle();
    const save = button(view.div, 'Lagre ord og vurdering');
    expect(save.disabled).toBe(true);
    const handling = view.div.querySelector<HTMLInputElement>('input[value="handling"]')!;
    act(() => handling.click());
    act(() => button(view!.div, 'Poeng').click());
    expect(save.disabled).toBe(false);
    await act(async () => {
      save.closest('form')!.requestSubmit();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(puts()).toEqual([['/api/admin/sprak', { ordsett: 'handling', kunde: 'poeng' }]]);
  });
});
