import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mayLeave } from '../src/nav.js';
import { HoldButton } from '../src/widgets.js';
import { RoundClientCard } from '../src/round-client.js';
import { mount, button, settle } from './support.js';

let view: ReturnType<typeof mount>;
const fetcher = vi.fn(() => Promise.resolve(new Response('{}')));
beforeEach(() => {
  fetcher.mockClear();
  vi.stubGlobal('fetch', fetcher);
  view = mount(
    <RoundClientCard
      rc={{
        id: 'synthetic',
        client_id: 'client',
        client: { name: 'Syntetisk kunde' },
        status: 'open',
        deadline: '2099-06-01',
      }}
      round="r"
    />,
    true,
  );
});
afterEach(() => {
  view.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('Ny lenkje', () => {
  it('requires two clicks and sends exactly one reissue mutation', async () => {
    act(() => {
      button(view.div, 'Ny lenkje').click();
    });
    expect(fetcher).not.toHaveBeenCalled();
    act(() => {
      button(view.div, 'Gamle lenkjer sluttar å verke. Stadfest').click();
    });
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      '/api/admin/round-clients/synthetic/reissue',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    );
  });
  it('confirmation expires after five seconds; a later click only rearms', () => {
    vi.useFakeTimers();
    act(() => {
      button(view.div, 'Ny lenkje').click();
    });
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(button(view.div, 'Gamle lenkjer sluttar å verke. Stadfest')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    act(() => {
      button(view.div, 'Ny lenkje').click();
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('a client that is not opened', () => {
  it('says at the date field that the deadline has passed, and cannot be opened before it is moved', () => {
    const late = mount(
      <RoundClientCard
        rc={{
          id: 'late',
          client_id: 'client',
          client: { name: 'Sein kunde' },
          status: 'draft',
          deadline: '2020-01-01',
        }}
        round="r"
      />,
      true,
    );
    expect(button(late.div, 'Opne').disabled).toBe(true);
    const field = late.div.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(late.div.querySelector(`#${field.getAttribute('aria-describedby')}`)?.textContent).toBe(
      'Fristen har gått ut. Vel ein ny frist for å opne.',
    );
    late.close();
    const soon = mount(
      <RoundClientCard
        rc={{
          id: 'soon',
          client_id: 'client',
          client: { name: 'Klar kunde' },
          status: 'draft',
          deadline: '2099-06-01',
        }}
        round="r"
      />,
      true,
    );
    expect(button(soon.div, 'Opne').disabled).toBe(false);
    expect(soon.div.querySelector('.felt-feil')).toBeNull();
    soon.close();
  });
});

it('names the client before stopping collection and keeps cancellation local', async () => {
  act(() => button(view.div, 'Steng for svar').click());
  expect(view.div.querySelector('[role=dialog]')?.textContent).toContain('Syntetisk kunde');
  expect(fetcher).not.toHaveBeenCalled();
  act(() => button(view.div, 'Avbryt').click());
  expect(fetcher).not.toHaveBeenCalled();
  act(() => button(view.div, 'Steng for svar').click());
  act(() =>
    view.div.querySelector<HTMLButtonElement>('[role=dialog] button[type=submit]')!.click(),
  );
  await settle();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('only applies a valid new deadline after confirmation', async () => {
  const field = view.div.querySelector<HTMLInputElement>('input[type=date]')!;
  const change = (date: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, date);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  change('');
  expect(button(view.div, 'Lagre fristen').disabled).toBe(true);
  change('2020-01-01');
  expect(button(view.div, 'Lagre fristen').disabled).toBe(true);
  change('2099-08-20');
  expect(fetcher).not.toHaveBeenCalled();
  act(() => button(view.div, 'Lagre fristen').click());
  await settle();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('says that a new deadline is not saved, and asks before it is left behind', async () => {
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const field = view.div.querySelector<HTMLInputElement>('input[type=date]')!;
  expect(mayLeave()).toBe(true);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      field,
      '2099-08-20',
    );
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // The day in words, as everywhere else: «2099-06-01» stood here until 14.12.
  expect(view.div.querySelector('.knappar [role=status]')?.textContent).toBe(
    'Ikkje lagra enno. Gjeldande frist: 1. juni 2099.',
  );
  expect(mayLeave()).toBe(false);
  expect(ask).toHaveBeenCalledTimes(1);
  act(() => button(view.div, 'Lagre fristen').click());
  await settle();
  expect(view.div.querySelector('.knappar [role=status]')).toBeNull();
  expect(mayLeave()).toBe(true);
  expect(ask).toHaveBeenCalledTimes(1);
  ask.mockRestore();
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
