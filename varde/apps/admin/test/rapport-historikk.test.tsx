import { act } from 'react';
import { expect, it } from 'vitest';
import { Historikk } from '../src/rapport-historikk.js';
import type { Report } from '../src/rapport-models.js';
import { mount } from './support.js';

it('compares client-visible sections between versions and the current sheet without mixing sent states', () => {
  const author = { at: '2026-12-09T10:00:00Z', by: 'Syntetisk' };
  const report = {
    version: null,
    parts: { tal: 2, bra: 4 },
    history: [
      { version: 2, parts: { tal: 2, bra: null }, sent: null, ...author },
      { version: 1, parts: { tal: 1, bra: 4 }, sent: author, ...author },
      { version: 0, parts: {}, sent: null, ...author },
    ],
  } as unknown as Report['report'];
  const { div, close } = mount(<Historikk client="c" report={report} pending={false} />);
  try {
    const list = () => div.querySelector('.versjon-skilnad')?.textContent;
    expect(list()).toContain('Dette fungerer braLagt til');
    expect(div.textContent).toContain('Tidlegare PDF');
    expect(div.textContent).toContain('Rapporten har endra seg');
    const pick = div.querySelectorAll('select')[1]!;
    expect(pick.options).toHaveLength(3);
    act(() => {
      pick.value = '1';
      pick.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(list()).toContain('NøkkeltalEndra');
    expect(div.querySelector('ol li:nth-child(2)')?.textContent).toContain('Sendt');
  } finally {
    close();
  }
});
