// The panel after publishing: a survey goes on to a round of «Rundar», a guide for conversations to a
// round of «Samtalar» — its version is not in the wizard of «Rundar» (09.12).
import { describe, expect, it, vi } from 'vitest';
import { Publiser, type PubliserProps } from '../src/verkstad-publiser.js';
import { mount } from './support.js';

const panel = (audience: string) =>
  ({
    saved: { status: 'published', version_no: 2, published_at: null },
    content: { audience, intro: { title: { nn: 'Skjema' } } },
    onRound: vi.fn(),
    onClose: vi.fn(),
  }) as unknown as PubliserProps;

describe('«Publisert»', () => {
  it('offers a round of «Rundar» for a survey', () => {
    const view = mount(<Publiser {...panel('client_survey')} />);
    expect(view.div.querySelector('.btn.primary')?.textContent).toBe('Start ein runde med v2');
    expect(view.div.textContent).toContain('Rundar som alt er i gang');
    view.close();
  });
  it('offers a round of conversations for a guide', () => {
    const view = mount(<Publiser {...panel('interview')} />);
    expect(view.div.querySelector('.btn.primary')?.textContent).toBe('Ny samtalerunde med v2');
    expect(view.div.textContent).toContain('Samtalerunder som alt er i gang');
    view.close();
  });
});
