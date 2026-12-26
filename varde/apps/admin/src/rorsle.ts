// The two movements that need the element after React has let it go: what closes goes back the way it came, and a line
// that is done folds away before the list is new. Neither holds anything up: the page is free at once.
import { animate, ease, ms, reduced } from '@varde/ui/motion';

/**
 * Call as the panel is taken away: a copy of it slides out over the page. The copy is nobody's: no name, no focus, no
 * press. When another panel stands there already (the next in a queue) nothing moves.
 */
export function slideOut(veil: HTMLElement) {
  if (reduced() || typeof veil.animate !== 'function') return;
  const copy = veil.cloneNode(true) as HTMLElement;
  // A copy of a field is empty: what was typed goes with it.
  const now = veil.querySelectorAll<HTMLTextAreaElement>('textarea, input, select');
  copy.querySelectorAll<HTMLTextAreaElement>('textarea, input, select').forEach((field, i) => {
    field.value = now[i]!.value;
  });
  const place = veil.querySelector('.panel-innhald')?.scrollTop ?? 0;
  for (const el of [copy, ...copy.querySelectorAll('*')])
    for (const name of ['id', 'role', 'aria-modal', 'aria-labelledby', 'data-testid'])
      el.removeAttribute(name);
  copy.inert = true;
  copy.ariaHidden = 'true';
  copy.classList.add('borte');
  queueMicrotask(() => {
    if (document.querySelector('.panel-slor:not(.borte)')) return;
    document.body.append(copy);
    const inner = copy.querySelector('.panel-innhald');
    if (inner) inner.scrollTop = place;
    const up = window.matchMedia('(max-width: 700px)').matches;
    void animate(copy.firstElementChild, [{ transform: `translate${up ? 'Y' : 'X'}(100%)` }], {
      duration: 200,
      easing: ease.ut,
    });
    void animate(copy, [{ backgroundColor: 'transparent' }], { duration: 200 }).then(() =>
      copy.remove(),
    );
  });
}

/** A line that is done folds together; the answer gives it back its height, for a line that stays. */
export async function foldAway(line: HTMLElement | null): Promise<() => void> {
  if (!line || reduced() || typeof line.animate !== 'function') return () => undefined;
  const motion = line.animate(
    [
      { height: `${line.offsetHeight}px`, opacity: 1 },
      { height: `${line.offsetHeight}px`, opacity: 0, offset: 0.4 },
      { height: '0', opacity: 0 },
    ],
    { duration: ms(320), easing: ease.sti, fill: 'forwards' },
  );
  line.style.overflow = 'hidden';
  await motion.finished.catch(() => undefined);
  return () => {
    motion.cancel();
    line.style.overflow = '';
  };
}
