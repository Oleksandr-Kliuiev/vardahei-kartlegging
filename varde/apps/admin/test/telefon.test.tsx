// The workshop and its phone: who moved decides who follows.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { PhonePreview } from '../src/phone-preview.js';
import { editorFixture } from './editor-fixture.js';
import { mount } from './support.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('a person moves the workshop from the phone; a changed draft does not, and the phone is asked back', () => {
  const fixture = editorFixture().content;
  const [f1, r, q3] = ['F1', 'R', 'Q3'] as const;
  const questions = [f1, r, q3].map((id) => ({ ...fixture.questions[0]!, id }));
  const content = { ...fixture, questions };
  const without = { ...content, questions: content.questions.filter((q) => q.id !== r) };
  const onHere = vi.fn();
  const phone = (at: string, c: TemplateContent = content) => (
    <PhonePreview id="v" content={c} at={at} onHere={onHere} />
  );
  const { div, rerender, close } = mount(phone(r));
  const frame = div.querySelector('iframe')!.contentWindow!;
  const asked = vi.spyOn(frame, 'postMessage').mockImplementation(() => undefined);
  const tell = (data: object) =>
    act(() => {
      const init = { data, origin: location.origin, source: frame };
      window.dispatchEvent(new MessageEvent('message', init));
    });
  const goals = () => {
    act(() => void vi.advanceTimersByTime(300));
    const sent = asked.mock.calls.map(([m]) => m as { type: string; to?: string });
    asked.mockClear();
    return sent.filter((m) => m.type === 'varde:forhand-ga').map((m) => m.to);
  };
  tell({ type: 'varde:forhand-klar' });
  expect(goals()).toEqual([r]);
  tell({ type: 'varde:forhand-her', at: r });
  expect(onHere).not.toHaveBeenCalled();
  // The person goes on in the phone: the workshop follows, and asks for nothing.
  tell({ type: 'varde:forhand-her', at: q3 });
  expect(onHere.mock.calls).toEqual([[q3]]);
  rerender(phone(q3));
  expect(goals()).toEqual([]);
  rerender(phone(r));
  expect(goals()).toEqual([r]);
  tell({ type: 'varde:forhand-her', at: r });
  onHere.mockClear();
  // The question is deleted. The phone falls to the next one by itself, which is where the workshop goes
  // too; when it comes back, the phone has to be asked.
  rerender(phone(q3, without));
  expect(goals()).toEqual([q3]);
  tell({ type: 'varde:forhand-her', at: q3, redrafted: true });
  expect(onHere).not.toHaveBeenCalled();
  rerender(phone(r));
  expect(goals()).toEqual([r]);
  // A fall to somewhere else than the workshop's choice is no move either.
  tell({ type: 'varde:forhand-her', at: r });
  rerender(phone(f1, without));
  tell({ type: 'varde:forhand-her', at: q3, redrafted: true });
  expect(onHere).not.toHaveBeenCalled();
  expect(goals()).toEqual([f1]);
  close();
});
