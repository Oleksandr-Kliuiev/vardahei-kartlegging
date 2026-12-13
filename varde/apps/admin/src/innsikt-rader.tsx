// The rows of «Innsikt» (2.23) as the concept draws them (`rad`, `temaRad`, `merkKnapp`, `nivaMerke`):
// level or zone, the fact with its line of numbers, and «Høgdepunkt»; the hidden row of a group privacy
// keeps back, which has no button; and the panel «Høgdepunkt» with the counts per level. Eitt språk (2.28):
// the words of the portal's set, and points or the share of answers with high risk as the person chose.
import { type ReactNode, useEffect, useRef } from 'react';
import { animate, reduced } from '@varde/ui/motion';
import { Icon } from './icons.js';
import { follow } from './nav.js';
import { type Highlight, KJELDE, NIVA_REKKJE } from './innsikt-models.js';
import { type FindingMark, markClass, MOGLEGHEIT, poeng, riskText } from './sprak.js';
import { Merke, useSprak } from './sprak-val.js';

function showSelection(button: HTMLButtonElement) {
  if (reduced()) return;
  const target = button.closest('.innsikt')?.querySelector('[data-highlight-count]');
  if (!target) return;
  const a = button.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (
    [a, b].some(
      (r) =>
        !r.width ||
        r.top < 0 ||
        r.bottom > window.innerHeight ||
        r.left < 0 ||
        r.right > window.innerWidth,
    )
  )
    return;

  const x = a.left + a.width / 2;
  const y = a.top + a.height / 2;
  const dx = b.left + b.width / 2 - x;
  const dy = b.top + b.height / 2 - y;
  const tick = document.createElement('span');
  tick.setAttribute('aria-hidden', 'true');
  tick.className = 'rapport-merke';
  tick.textContent = '✓';
  tick.style.left = `${x}px`;
  tick.style.top = `${y}px`;
  document.body.append(tick);
  void animate(
    tick,
    [
      { transform: 'scale(.65)' },
      {
        transform: `translate(${dx * 0.48}px, ${dy * 0.5 - Math.min(56, y / 2)}px) scale(1.1)`,
        offset: 0.44,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(.48)`, opacity: 0 },
    ],
    { duration: 520, easing: 'ease-in-out' },
  ).finally(() => tick.remove());
  return () => tick.remove();
}

/** «Høgdepunkt»: a toggle; pressed while the fact is marked. */
export function MerkKnapp({
  on,
  title,
  busy,
  onToggle,
}: {
  on: boolean;
  title: string;
  busy: boolean;
  onToggle: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const requested = useRef(false);
  // The pressed state is optimistic. Wait for the saved selection and its counter.
  useEffect(() => {
    if (busy || !requested.current) return;
    requested.current = false;
    if (on && button.current) return showSelection(button.current);
  }, [on, busy]);

  return (
    <button
      ref={button}
      type="button"
      className="merk"
      aria-pressed={on}
      aria-busy={busy || undefined}
      aria-label={`Høgdepunkt: ${title}`}
      onClick={() => {
        if (busy) return;
        requested.current = !on;
        onToggle();
      }}
    >
      <Icon name={on ? 'hake' : 'pluss'} small />
      Høgdepunkt
    </button>
  );
}

export interface Toggle {
  on: boolean;
  busy: boolean;
  onToggle: () => void;
}

/** A fact: its mark (a level, or «Moglegheit»), the text and a line of numbers, and the toggle. */
export function Rad({
  merke,
  title,
  fact,
  toggle,
}: {
  merke: ReactNode;
  title: string;
  fact?: string;
  toggle: Toggle;
}) {
  return (
    <li className="hp">
      {merke}
      <div className="hp-tekst">
        <b>{title}</b>
        {fact && <small>{fact}</small>}
      </div>
      <MerkKnapp title={title} {...toggle} />
    </li>
  );
}

/** A theme of the round: the word of its zone beside the colour, the name, and «54 av 100» with a bar
 * that grows as it gets better, or without points the share of answers with high risk. */
export function TemaRad({
  label,
  zone,
  mean,
  critical,
  toggle,
}: {
  label: string;
  zone: number;
  mean: number;
  critical: number | null | undefined;
  toggle: Toggle;
}) {
  const s = useSprak();
  const word = s.sone(zone);
  const cls = s.soneKlasse(zone);
  const points = poeng(mean);
  return (
    <li className="hp">
      <Merke cls={cls}>{word}</Merke>
      <div className="hp-tekst">
        <div className="tema-linje">
          <b>{label}</b>
          <span>{s.poeng ? `${points} av 100` : riskText(critical)}</span>
        </div>
        {/* The number stands beside it in words: the bar is only for the eye. */}
        {s.poeng && (
          <div className="stolpe" aria-hidden="true">
            <span className={cls} style={{ width: `${points}%` }} />
          </div>
        )}
      </div>
      <MerkKnapp
        title={`${label}: ${word.toLowerCase()}${s.ordsett === 'farge' ? ' sone' : ''}`}
        {...toggle}
      />
    </li>
  );
}

/** What privacy keeps back: a name and the reason, never a number, and nothing to mark. */
export function SkjultRad({ title, reason }: { title: string; reason: string }) {
  return (
    <li className="hp skjult">
      <span className="chip">Skjult</span>
      <div className="hp-tekst">
        <b>{title}</b>
        <small>{reason}</small>
      </div>
      <span className="grunn">
        <Icon name="las" small />
        Kan ikkje takast med
      </span>
    </li>
  );
}

const RANK: readonly FindingMark[] = [...NIVA_REKKJE, 'mog'];

/** The panel «Høgdepunkt»: how many and of which level, and the list with where each comes from. A
 * highlight whose fact is not on the page (an older round, a source gone) can be taken away here. */
export function Valt({
  highlights,
  sources,
  shown,
  opportunities,
  onRemove,
  rapport,
}: {
  highlights: readonly Highlight[];
  sources?: Record<string, string>;
  shown: ReadonlySet<string>;
  /** The findings on the page that are opportunities («kind|source»): no level, «Moglegheit» (2.28). */
  opportunities: ReadonlySet<string>;
  onRemove: (h: Highlight) => void;
  /** The address of «Rapport» (2.24): «Bygg rapporten». */
  rapport: string;
}) {
  const s = useSprak();
  const markOf = (h: Highlight): FindingMark =>
    opportunities.has(`${h.kind}|${h.source}`) ? 'mog' : h.level;
  const list = [...highlights].sort((a, b) => RANK.indexOf(markOf(a)) - RANK.indexOf(markOf(b)));
  const count = (n: FindingMark) => list.filter((h) => markOf(h) === n).length;
  const wordOf = (n: FindingMark) => (n === 'mog' ? MOGLEGHEIT.nn : s.ord(n));
  return (
    <aside className="kort valt" aria-labelledby="innsikt-valt">
      <div className="kort-hovud">
        <h2 id="innsikt-valt">Høgdepunkt</h2>
        <span aria-live="polite" aria-atomic="true">
          <span className="chip tnum" data-highlight-count="" key={list.length}>
            {list.length} valde
          </span>
        </span>
      </div>
      <div className="kort-innhald">
        {list.length ? (
          <>
            <div className="valt-tal">
              {RANK.filter(count).map((n) => (
                <Merke key={n} cls={markClass(n)}>
                  {count(n)}{' '}
                  {n === 'mog'
                    ? count(n) === 1
                      ? 'moglegheit'
                      : 'moglegheiter'
                    : s.ord(n).toLowerCase()}
                </Merke>
              ))}
            </div>
            <ul className="valt-liste">
              {list.map((h) => (
                <li key={h.id}>
                  <i className={markOf(h)} aria-hidden="true" />
                  <span>
                    {h.title ?? <span className="muted">Kjelda er ikkje tilgjengeleg lenger</span>}
                    <small>
                      {wordOf(markOf(h))} · {KJELDE[h.origin]}
                      {shown.has(`${h.kind}|${h.source}`) && sources?.[h.origin] && (
                        <> · {sources[h.origin]}</>
                      )}
                      {' · '}
                      {h.edits?.included === false
                        ? 'Ikkje med'
                        : h.level === 'ok'
                          ? 'Dette fungerer bra'
                          : 'Funn og kommentarar'}
                    </small>
                  </span>
                  {!shown.has(`${h.kind}|${h.source}`) && (
                    <button
                      type="button"
                      className="linkbtn"
                      aria-label={`Ta bort høgdepunkt: ${h.title ?? 'kjelda finst ikkje lenger'}`}
                      onClick={() => onRemove(h)}
                    >
                      Ta bort
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <a className="btn primary" href={rapport} onClick={(e) => follow(e, rapport)}>
              Bygg rapporten
              <Icon name="pil" small />
            </a>
          </>
        ) : (
          <p className="muted">
            Ingen høgdepunkt enno. Merk fakta i listene med «Høgdepunkt», så hamnar dei her.
          </p>
        )}
      </div>
    </aside>
  );
}
