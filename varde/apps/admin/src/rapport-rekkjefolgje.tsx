// The order of the measures in the report (2.42). The sheet puts what is urgent first and the more serious before the
// less; among equals a person decides, and the first one is what the summary calls the most important.
import { useState } from 'react';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { DUES, NAAR, type Shown } from './rapport-models.js';
import { NIVA_REKKJE } from './innsikt-models.js';

const rank = (h: Shown) => [
  h.due ? DUES.indexOf(h.due) : DUES.length,
  NIVA_REKKJE.indexOf(h.level),
];
const alike = (a: Shown | undefined, b: Shown | undefined) =>
  !!a && !!b && rank(a).join() === rank(b).join();

export function Rekkjefolgje({
  client,
  items,
  busy,
  onDone,
  onError,
}: {
  client: string;
  /** What is to be followed up and has a measure, in the report's order. */
  items: readonly Shown[];
  busy: boolean;
  onDone: () => Promise<unknown>;
  onError: (e: Error) => void;
}) {
  const [moving, setMoving] = useState(false);
  const list = [...items].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0]! - y[0]! || x[1]! - y[1]!;
  });
  if (list.length < 2) return null;
  async function move(from: number, to: number) {
    const next = [...list];
    [next[from], next[to]] = [next[to]!, next[from]!];
    const id = list[from]!.id;
    setMoving(true);
    try {
      await mutate(`/api/admin/clients/${client}/report/order`, 'PUT', {
        items: next.map((h) => h.id),
      });
      await onDone();
      // The button that was pressed goes with the point; at the end of its group the other one takes the focus.
      requestAnimationFrame(() => {
        const row = document.getElementById(`rekkje-${id}`);
        const [up, down] = row?.querySelectorAll('button') ?? [];
        const same = to < from ? up : down;
        (same?.disabled ? (to < from ? down : up) : same)?.focus();
      });
    } catch (e) {
      onError(e as Error);
    } finally {
      setMoving(false);
    }
  }
  const off = busy || moving;
  return (
    <ol className="rekkje" aria-label="Rekkjefølgja på tiltaka">
      {list.map((h, i) => {
        const title = h.title.trim() || h.title_default || '';
        return (
          <li key={h.id} id={`rekkje-${h.id}`}>
            <span>
              {title}
              <small>{h.due ? NAAR[h.due] : 'Utan frist'}</small>
            </span>
            {(
              [
                [-1, 'opp', 'Flytt opp'],
                [1, 'ned', 'Flytt ned'],
              ] as const
            ).map(([step, way, word]) => (
              <button
                key={way}
                type="button"
                className={`ikonknapp ${way}`}
                aria-label={`${word}: ${title}`}
                title={word}
                disabled={off || !alike(h, list[i + step])}
                onClick={() => void move(i, i + step)}
              >
                <Icon name="chev" small />
              </button>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
