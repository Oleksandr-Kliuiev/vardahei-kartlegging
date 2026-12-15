import { useLayoutEffect, useState } from 'react';

// Keep queries out of URLs, browser storage and the server. Each visit gets
// its own token so Back restores the list without affecting a fresh visit.
const recent = new Map<string, Map<string, unknown>>();
function listToken() {
  const state = window.history.state as { vardeList?: unknown } | null;
  return typeof state?.vardeList === 'string' ? state.vardeList : undefined;
}

export function useListState<T>(name: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const token = listToken();
    return token ? ((recent.get(token)?.get(name) as T | undefined) ?? initial) : initial;
  });
  return [
    value,
    (next: T) => {
      const h = window.history;
      let token = listToken();
      if (!token || !recent.has(token)) {
        token = crypto.randomUUID();
        h.replaceState({ ...h.state, vardeList: token }, '');
        recent.set(token, new Map());
        if (recent.size > 30) recent.delete(recent.keys().next().value!);
      }
      recent.get(token)!.set(name, next);
      setValue(next);
    },
  ];
}

// Record only the position at navigation, not every scroll tick. Remember
// the entry even when no filter was changed. Query data may arrive after Back.
export function useListPosition(ready: boolean) {
  const [position, save] = useListState('scrollY', 0);
  useLayoutEffect(() => {
    if (!ready || !position) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: position, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready]); // Only on return. A click records a position but never scrolls the current page.
  useLayoutEffect(() => {
    const remember = (event: MouseEvent) => {
      if (
        !(event.target instanceof Element) ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      if (event.target.closest('a.rad-lenkje, .sem-rad a, .bib-kort button, .bib-kort a'))
        save(window.scrollY);
    };
    document.addEventListener('click', remember, true);
    return () => document.removeEventListener('click', remember, true);
  }, [save]);
}
