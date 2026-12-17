// «Samla vurdering» of a round (the concept «Eitt språk» of 10.12, `resultat()`): points out of 100 or
// the word for the zone, the answers and the share with high risk, the employees per level, the themes
// with a bar that grows when it gets better, and the table per group and question. The word for the
// level always stands next to its colour; the person's «Poeng | Ord» decides whether points show.
import type { Dashboard, Stats } from './dashboard-models.js';
import { percent } from './dashboard-models.js';
import { Fold } from './fold.js';
import { forklaring, perNiva, soneGrenser, verstFyrst } from './resultat-sprak.js';
import { poeng, poengText, RISK_LABEL, riskText } from './sprak.js';
import { SoneMerke, useSprak } from './sprak-val.js';
import './dashboard-zones.css';
import { Korleis } from './widgets.js';

type Zones = NonNullable<Dashboard['zones']>;

/** The points (or «–») of a theme, a group or a question: «59 av 100» or the share of high risk. */
function talTekst(s: Stats, poengVis: boolean) {
  if (!poengVis) return riskText(s.critical);
  return s.mean === null ? '–' : `${poengText(s.mean)} av 100`;
}

/** One cell of the table: the number shown (points, or with «Ord» the share of high-risk answers) with the
 * word for screen readers and in the tip. With «Ord» the column «Samla» says the word itself, since the
 * share of the row stands in the last column. */
function Celle({ stats, label, samla = false }: { stats: Stats; label: string; samla?: boolean }) {
  const s = useSprak();
  const word = s.sone(stats.zone);
  const tip = [
    `${label}: ${word}`,
    ...(s.poeng && stats.mean !== null ? [`${poengText(stats.mean)} av 100 poeng`] : []),
    riskText(stats.critical),
    `${stats.n ?? '–'} personar`,
  ].join(', ');
  return (
    <td
      className={samla ? `${s.soneKlasse(stats.zone)} samla` : s.soneKlasse(stats.zone)}
      title={tip}
    >
      {!s.poeng && samla ? (
        word
      ) : (
        <>
          {stats.zone !== null && <span className="sr-only">{word}: </span>}
          {s.poeng ? poengText(stats.mean) : percent(stats.critical)}
        </>
      )}
    </td>
  );
}

function Hero({ data }: { data: Zones }) {
  const s = useSprak();
  return (
    <div className="hero">
      {s.poeng ? (
        <div>
          <b className="stor" data-testid="mean-score">
            {poengText(data.mean)}
          </b>
          <div>poeng av 100 · høgare er betre</div>
        </div>
      ) : (
        <div>
          <b className="stor ord" data-testid="samla-ord">
            {s.sone(data.zone)}
          </b>
          <div>samla vurdering</div>
        </div>
      )}
      {s.poeng ? (
        <div>
          <SoneMerke zone={data.zone} />
          <div>{data.n === null ? '–' : `${data.n} svar`}</div>
        </div>
      ) : (
        <div>
          <b className="stor">{data.n ?? '–'}</b>
          <div>svar</div>
        </div>
      )}
      <div>
        <b className="stor">{percent(data.critical)}</b>
        <div>av svara har høg risiko · lågare er betre</div>
      </div>
      <div>
        <ul className="sone-tal">
          {perNiva(data.persons, s.ordsett).map((p) => (
            <li key={p.zone}>
              <SoneMerke zone={p.zone} /> <b>{p.count ?? '–'}</b>
            </li>
          ))}
        </ul>
        <div>{s.ordsett === 'farge' ? 'tilsette per sone' : 'tilsette per nivå'}</div>
      </div>
    </div>
  );
}

/** The themes (the scored questions), the most serious first. With points a bar that grows when it
 * gets better; the bar repeats the number, so it is hidden from screen readers. */
function Tema({ questions }: { questions: Zones['questions'] }) {
  const s = useSprak();
  return (
    <ul className={s.poeng ? 'samla-tema' : 'samla-tema ord'}>
      {verstFyrst(questions, s.poeng, s.ordsett).map((q) => (
        <li key={q.id}>
          <SoneMerke zone={q.zone} />
          <div>
            <div className="samla-tema-linje">
              <b>{q.label}</b>
              <span>{talTekst(q, s.poeng)}</span>
            </div>
            {s.poeng && q.mean !== null && (
              <div className="maal" aria-hidden="true">
                <span className={s.soneKlasse(q.zone)} style={{ width: `${poeng(q.mean)}%` }} />
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Zones({ data }: { data: Zones }) {
  const s = useSprak();
  const header = data.questions;
  const name = s.poeng
    ? 'Poeng per gruppe og spørsmål'
    : 'Svar med høg risiko per gruppe og spørsmål';
  return (
    <Fold title="Samla vurdering">
      <p className="under">{forklaring(s.poeng)}</p>
      <Hero data={data} />
      <p className="under">
        {soneGrenser(s.ordsett, s.poeng)} <Korleis del="grenser" />
      </p>
      {header.length > 0 && (
        <>
          <h3 className="vurdering-tittel">Tema</h3>
          <Tema questions={header} />
        </>
      )}
      <h3 className="vurdering-tittel">Per gruppe</h3>
      <div className="tabell-wrap gruppe-tabell" tabIndex={0} role="region" aria-label={name}>
        <table className={s.poeng ? 'rute' : 'rute ord'}>
          <thead>
            <tr>
              <th>Gruppe</th>
              {header.map((q) => (
                <th key={q.id} title={q.label}>
                  {q.label}
                </th>
              ))}
              <th>Samla</th>
              <th>{RISK_LABEL.nn}</th>
            </tr>
          </thead>
          <tbody>
            {data.grid.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.label}</th>
                {r.questions.map((q) => (
                  <Celle key={q.id} stats={q} label={q.label} />
                ))}
                <Celle stats={r} label={`${r.label}, samla`} samla />
                <td>{percent(r.critical)}</td>
              </tr>
            ))}
            <tr className="sumrad">
              <th scope="row">Alle</th>
              {header.map((q) => (
                <Celle key={q.id} stats={q} label={q.label} />
              ))}
              <Celle stats={data} label="Alle, samla" samla />
              <td>{percent(data.critical)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Fold>
  );
}
