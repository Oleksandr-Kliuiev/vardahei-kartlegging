// The rows of «Innsikt» (2.23) as the concept draws them (`rad`, `temaRad`, `merkKnapp`, `nivaMerke`):
// level or zone, the fact with its line of numbers, and «Høgdepunkt»; the hidden row of a group privacy
// keeps back, which has no button; and the panel «Høgdepunkt» with the counts per level.
import { zoneIds, zoneNames, numberText } from './dashboard-models.js';
import { Icon } from './icons.js';
import { follow } from './nav.js';
import { type Highlight, KJELDE, type Level, NIVA, NIVA_REKKJE } from './innsikt-models.js';

export function NivaMerke({ level }: { level: Level }) {
  return (
    <span className={`niva ${level}`}>
      <i aria-hidden="true" />
      {NIVA[level]}
    </span>
  );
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
  return (
    <button
      type="button"
      className="merk"
      aria-pressed={on}
      aria-busy={busy || undefined}
      aria-label={`Høgdepunkt: ${title}`}
      onClick={() => {
        if (!busy) onToggle();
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

/** A fact: its level, the text and a line of numbers, and the toggle. */
export function Rad({
  level,
  title,
  fact,
  toggle,
}: {
  level: Level;
  title: string;
  fact: string;
  toggle: Toggle;
}) {
  return (
    <li className="hp">
      <NivaMerke level={level} />
      <div className="hp-tekst">
        <b>{title}</b>
        <small>{fact}</small>
      </div>
      <MerkKnapp title={title} {...toggle} />
    </li>
  );
}

/** A theme of the round: zone (word beside the colour), name, «1,9 av 3» and the bar. */
export function TemaRad({
  label,
  zone,
  mean,
  toggle,
}: {
  label: string;
  zone: number;
  mean: number;
  toggle: Toggle;
}) {
  const id = zoneIds[zone] ?? 'gul';
  const score = numberText(mean, 1);
  return (
    <li className="hp">
      <span className={`sone ${id}`}>
        <i aria-hidden="true" />
        {zoneNames[zone]}
      </span>
      <div className="hp-tekst">
        <div className="tema-linje">
          <b>{label}</b>
          <span>{score} av 3</span>
        </div>
        <div className="stolpe" role="img" aria-label={`Risikoscore ${score} av 3`}>
          <span className={id} style={{ width: `${Math.round((mean / 3) * 100)}%` }} />
        </div>
      </div>
      <MerkKnapp title={`${label}: ${(zoneNames[zone] ?? '').toLowerCase()} sone`} {...toggle} />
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

const byLevel = (a: Highlight, b: Highlight) =>
  NIVA_REKKJE.indexOf(a.level) - NIVA_REKKJE.indexOf(b.level);

/** The panel «Høgdepunkt»: how many and of which level, and the list with where each comes from. A
 * highlight whose fact is not on the page (an older round, a source gone) can be taken away here. */
export function Valt({
  highlights,
  shown,
  onRemove,
  rapport,
}: {
  highlights: readonly Highlight[];
  shown: ReadonlySet<string>;
  onRemove: (h: Highlight) => void;
  /** The address of «Rapport» (2.24): «Bygg rapporten». */
  rapport: string;
}) {
  const list = [...highlights].sort(byLevel);
  const count = (n: Level) => list.filter((h) => h.level === n).length;
  return (
    <aside className="kort valt" aria-labelledby="innsikt-valt">
      <div className="kort-hovud">
        <h2 id="innsikt-valt">Høgdepunkt</h2>
        <span className="chip tnum">{list.length} valde</span>
      </div>
      <div className="kort-innhald">
        {list.length ? (
          <>
            <div className="valt-tal">
              {NIVA_REKKJE.filter(count).map((n) => (
                <span key={n} className={`niva ${n}`}>
                  <i aria-hidden="true" />
                  {count(n)} {NIVA[n].toLowerCase()}
                </span>
              ))}
            </div>
            <ul className="valt-liste">
              {list.map((h) => (
                <li key={h.id}>
                  <i className={h.level} aria-hidden="true" />
                  <span>
                    {h.title ?? <span className="muted">Kjelda er ikkje tilgjengeleg lenger</span>}
                    <small>{KJELDE[h.origin]}</small>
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
