// The button that has to be held, for what cannot be undone (widgets.tsx).
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { HoldButton } from '../src/widgets.js';
import { button, mount } from './support.js';

afterEach(() => {
  vi.useRealTimers();
});

it('keeps the hint of a short press while the button is held again, so nothing moves under the finger', () => {
  vi.useFakeTimers();
  const confirm = vi.fn();
  const test = mount(<HoldButton label="Slett" hint="Hald inne" onConfirm={confirm} />);
  const b = button(test.div, 'Slett');
  const send = (type: string) =>
    act(() => {
      b.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    });
  const hint = () => test.div.querySelector('.hald-hint')!.classList.contains('synleg');
  send('pointerdown');
  send('pointerup');
  expect(hint()).toBe(true);
  expect(b.classList.contains('kort')).toBe(true);
  send('pointerdown');
  expect(hint()).toBe(true);
  expect(b.classList.contains('kort')).toBe(false);
  act(() => {
    vi.advanceTimersByTime(1300);
  });
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(hint()).toBe(false);
  test.close();
  vi.useRealTimers();
});

it('cancels a held action even when pointerup and pointerleave never arrive', () => {
  vi.useFakeTimers();
  const confirm = vi.fn();
  const test = mount(<HoldButton label="Steng" hint="Hald inne" onConfirm={confirm} />);
  const b = button(test.div, 'Steng');
  act(() => {
    b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  });
  act(() => {
    b.dispatchEvent(new Event('pointercancel', { bubbles: true }));
  });
  act(() => {
    vi.advanceTimersByTime(1400);
  });
  expect(confirm).not.toHaveBeenCalled();
  test.close();
});
