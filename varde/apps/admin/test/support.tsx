import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../src/App.js';

export class TestStream extends EventTarget {
  static streams: TestStream[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    super();
    TestStream.streams.push(this);
  }
  close() {
    this.closed = true;
  }
  changed(topic: string) {
    this.dispatchEvent(new MessageEvent('changed', { data: JSON.stringify({ topic }) }));
  }
}

export function mount(element: ReactNode, provider = false) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const div = document.createElement('div');
  document.body.appendChild(div);
  let root: Root;
  const client = createQueryClient();
  const wrapped = (e: ReactNode) =>
    provider ? <QueryClientProvider client={client}>{e}</QueryClientProvider> : e;
  act(() => {
    root = createRoot(div);
    root.render(wrapped(element));
  });
  return {
    div,
    client,
    rerender: (e: ReactNode) => act(() => root.render(wrapped(e))),
    close: () => {
      act(() => {
        root.unmount();
      });
      client.clear();
      div.remove();
    },
  };
}
/** A pending API response that the test releases after the next user action. */
export function pending() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}
/** Lets answers, timers and renders follow each other. Ten short turns and not one long wait: on a busy
 * machine a single timer of 50 ms went off before the steps it was to wait for (14.12). */
export async function settle() {
  for (let turn = 0; turn < 10; turn++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
}
export function button(div: HTMLElement, name: string) {
  const b = [...div.querySelectorAll('button')].find((b) => b.textContent === name);
  if (!b) throw new Error(`missing button ${name}`);
  return b;
}
