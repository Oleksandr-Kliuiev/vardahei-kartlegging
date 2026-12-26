// «Samla kunderapport» in one language (2.28) and sent by hand (2.29): the level of a card and its choice
// in the portal's words, the sections named with another set's words, and after the export «Merk som
// sendt» / «Angre» with PUT /report/sent; the server's 409 before an export is said as it says it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { KundeRapport } from '../src/kunde-rapport.js';
import type { Report } from '../src/rapport-models.js';
import { Toasts } from '../src/shell.js';
import { C, funna, rapport as report } from './rapport-felles.js';
import { mount, pending, settle } from './support.js';

let data: Report;
let sprak: object = {};
let refuse = false;
// A read of the report that waits until the test lets it through.
let hold: Promise<void> | null = null;
const sent: { url: string; method: string; body: unknown }[] = [];
let view: ReturnType<typeof mount> | undefined;
beforeEach(() => {
  sent.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        sent.push({ url, method, body });
        if (url.endsWith('/report/sent')) {
          if (refuse)
            return Promise.resolve(
              new Response(
                JSON.stringify({ message: 'Lagre rapporten som PDF før du merkar han som sendt.' }),
                { status: 409 },
              ),
            );
          const on = (body as { sent: boolean }).sent;
          const at = on ? { by: 'Syntetisk admin', at: '2026-12-10T11:00:00.000Z' } : null;
          data = { ...data, report: { ...data.report, sent: at } };
          return Promise.resolve(new Response(JSON.stringify({ sent: at })));
        }
        return Promise.resolve(new Response(JSON.stringify({ value: null })));
      }
      if (url === '/api/admin/sprak') return Promise.resolve(new Response(JSON.stringify(sprak)));
      if (url.includes('/findings')) return Promise.resolve(Response.json(funna([])));
      return (hold ?? Promise.resolve()).then(() => new Response(JSON.stringify(data)));
    }),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  sprak = {};
  refuse = false;
  hold = null;
});
async function open() {
  view = mount(
    <Toasts>
      <KundeRapport client={C} innsikt={`/admin/clients/${C}/innsikt`} />
    </Toasts>,
    true,
  );
  for (let i = 0; i < 3; i++) await settle();
  return view.div;
}
const buttonOf = (div: HTMLElement, text: string) =>
  [...div.querySelectorAll('button')].find((b) => b.textContent === text);
async function press(b: HTMLButtonElement) {
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 30));
  });
  await settle();
}

describe('the panel in the portal’s words (2.28)', () => {
  it('another set names its words on the findings and in the choice of level', async () => {
    sprak = { ordsett: 'farge' };
    data = report();
    const div = await open();
    expect(div.querySelector('.ri-rad .vmerke')?.textContent).toBe('Raud');
    expect(div.querySelector('.ri-rad .vmerke')?.className).toBe('vmerke raud');
    await press(div.querySelector<HTMLButtonElement>('.ri-opne')!);
    const level = div.querySelector<HTMLSelectElement>('#rp-i1-niva')!;
    expect([...level.options].map((o) => o.textContent)).toEqual(['Raud', 'Gul', 'Grøn']);
  });
});

describe('«Merk som sendt» (2.29)', () => {
  it('is not there before the report has been saved as PDF', async () => {
    data = report();
    const div = await open();
    expect(div.querySelector('.klar-sendt')).toBeNull();
    expect(buttonOf(div, 'Merk som sendt')).toBeUndefined();
  });

  it('labels an earlier delivery separately when the report has changed since', async () => {
    data = report({ previous_sent_at: '2026-12-08T10:00:00.000Z', read: null });
    const div = await open();
    expect(div.textContent).toContain('Kunden har versjonen du sende 8. des. 2026.');
    expect(div.querySelector('.klar-sendt')).toBeNull();
    expect(buttonOf(div, 'Lagre som PDF')!.disabled).toBe(true);
  });
  it('marks the exported report as sent and takes the mark back; the focus stays on the button', async () => {
    data = report({ exported: { by: 'Kari', at: '2026-12-09T10:00:00.000Z' } });
    const div = await open();
    const line = () => div.querySelector<HTMLElement>('.klar-sendt')!;
    expect(line().querySelector('[role="status"]')?.textContent).toBe('Versjon 4 · ikkje sendt');
    const mark = buttonOf(div, 'Merk som sendt')!;
    mark.focus();
    await press(mark);
    expect(sent.at(-1)).toEqual({
      url: `/api/admin/clients/${C}/report/sent`,
      method: 'PUT',
      body: { sent: true, version: 4, seen: 'ark-1' },
    });
    expect(line().querySelector('[role="status"]')?.textContent).toBe(
      'Versjon 4 · sendt 10. desember',
    );
    const undo = buttonOf(div, 'Angre')!;
    expect(undo).toBe(mark);
    expect(document.activeElement).toBe(undo);
    expect(undo.getAttribute('aria-label')).toBe('Angre at rapporten er sendt');
    await press(undo);
    expect(sent.at(-1)?.body).toEqual({ sent: false, version: 4, seen: 'ark-1' });
    expect(line().querySelector('[role="status"]')?.textContent).toBe('Versjon 4 · ikkje sendt');
  });

  it('stays open while the report is read again in the background: no click is lost', async () => {
    data = report({ exported: { by: 'Kari', at: '2026-12-09T10:00:00.000Z' } });
    const div = await open();
    const answer = pending();
    hold = answer.wait;
    // Somebody else saved something, or the page was opened again: the report is being read.
    act(() => void view!.client.invalidateQueries());
    await settle();
    const mark = buttonOf(div, 'Merk som sendt')!;
    expect(mark.disabled).toBe(false);
    await press(mark);
    expect(sent.at(-1)?.body).toEqual({ sent: true, version: 4, seen: 'ark-1' });
    answer.release();
    await settle();
    expect(div.querySelector('.klar-sendt [role="status"]')?.textContent).toBe(
      'Versjon 4 · sendt 10. desember',
    );
  });

  it('says the server’s own words when it refuses (409 before an export)', async () => {
    data = report({ exported: { by: 'Kari', at: '2026-12-09T10:00:00.000Z' } });
    refuse = true;
    const div = await open();
    await press(buttonOf(div, 'Merk som sendt')!);
    expect(div.querySelector('.toasts')?.textContent).toContain(
      'Lagre rapporten som PDF før du merkar han som sendt.',
    );
    expect(div.querySelector('.klar-sendt [role="status"]')?.textContent).toBe(
      'Versjon 4 · ikkje sendt',
    );
  });
});
