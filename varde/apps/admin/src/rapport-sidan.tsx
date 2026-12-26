// The parts of the sheet that only some reports have (2.41): what became of the report before, and the lines a
// technical review gives — what is in order, and what nobody could check. The server composed all of it.
import type { Sheet } from './rapport-models.js';

const TURN = { betre: 'ark-betre', svakare: 'ark-svakare', likt: 'ark-likt' } as const;
const BECAME = {
  betre: 'ark-betre',
  retta: 'ark-betre',
  att: 'ark-att',
  ukjent: 'ark-likt',
} as const;

export function Sidan({ e }: { e: NonNullable<Sheet['endring']> }) {
  return (
    <div className="a-sidan">
      <h3>Sidan førre rapport</h3>
      <p>{e.line}</p>
      {e.rows.length > 0 && (
        <div className="a-tabell-boks">
          <table className="a-tabell a-brei">
            <thead>
              <tr>
                <th scope="col">Kva vi har målt</th>
                <th scope="col">Før</th>
                <th scope="col">No</th>
                <th scope="col">Endring</th>
              </tr>
            </thead>
            <tbody>
              {e.rows.map((r) => (
                <tr key={r.key}>
                  <td data-kolonne="Kva vi har målt">{r.what}</td>
                  <td data-kolonne="Før">
                    {r.before}
                    <span>{r.before_when}</span>
                  </td>
                  <td data-kolonne="No">
                    <b>{r.now}</b>
                    <span>{r.now_when}</span>
                  </td>
                  <td data-kolonne="Endring">
                    <b className={TURN[r.turn]}>{r.word}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {e.note && <p className="a-merknad">{e.note}</p>}
      {e.points.length > 0 && (
        <div className="a-tabell-boks">
          <table className="a-tabell a-brei a-punkt">
            <thead>
              <tr>
                <th scope="col">Dette tok vi opp sist</th>
                <th scope="col">No</th>
              </tr>
            </thead>
            <tbody>
              {e.points.map((p, i) => (
                <tr key={`${i}-${p.title}`}>
                  <td data-kolonne="Dette tok vi opp sist">{p.title}</td>
                  <td data-kolonne="No">
                    <b className={p.turn === 'svakare' ? TURN.svakare : BECAME[p.became]}>
                      {p.word}
                    </b>
                    {p.now && <span>{p.now}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export const Linjer = ({ list }: { list: readonly string[] }) => (
  <ul className="a-linjer">
    {list.map((l) => (
      <li key={l}>{l}</li>
    ))}
  </ul>
);
