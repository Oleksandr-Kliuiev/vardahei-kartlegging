import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Comparison, ComparisonRow } from './dashboard-models.js';
import { percent } from './dashboard-models.js';
import { ErrorMessage } from './queries.js';
import { Fold } from './fold.js';
import { type Endring, poengEndring, risikoEndring, soneNamn } from './resultat-sprak.js';
import { poengText, RISK_LABEL } from './sprak.js';
import { SoneMerke, useSprak } from './sprak-val.js';

/** A change between the rounds: the arrow follows the number, the word says better or worse, and the
 * colour only repeats the word. */
export function EndringMerke({ value }: { value: Endring | null }) {
  if (!value) return <>–</>;
  return (
    <span className={`endring ${value.kind}`}>
      {value.arrow && <span aria-hidden="true">{value.arrow} </span>}
      {value.text}
    </span>
  );
}

/** Points (with the word) or the word alone, then the share of answers with high risk. */
function ComparisonTable({ rows }: { rows: ComparisonRow[] }) {
  const s = useSprak();
  const side = (x: ComparisonRow['now']) =>
    x.zone === null ? (
      <td>–</td>
    ) : (
      <td>
        {s.poeng && `${poengText(x.mean)} `}
        <SoneMerke zone={x.zone} />
      </td>
    );
  return (
    <div
      className="tabell-wrap"
      tabIndex={0}
      role="region"
      aria-label="Samanlikning mellom rundane"
    >
      <table className="runde-samanlikning">
        <thead>
          <tr>
            <th rowSpan={2} scope="col">
              Gruppe / spørsmål
            </th>
            <th colSpan={s.poeng ? 3 : 2} scope="colgroup">
              {s.poeng ? 'Poeng' : soneNamn(s.ordsett)}
            </th>
            <th colSpan={3} scope="colgroup">
              {RISK_LABEL.nn}
            </th>
          </tr>
          <tr>
            <th scope="col">Runde 1</th>
            <th scope="col">No</th>
            {s.poeng && <th scope="col">Endring</th>}
            <th scope="col">Runde 1</th>
            <th scope="col">No</th>
            <th scope="col">Endring</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.id === 'all' ? 'sumrad' : ''}>
              <th scope="row">{r.label}</th>
              {side(r.before)}
              {side(r.now)}
              {s.poeng && (
                <td>
                  <EndringMerke value={poengEndring(r.before.mean, r.now.mean, r.change)} />
                </td>
              )}
              <td>{percent(r.before.critical)}</td>
              <td>{percent(r.now.critical)}</td>
              <td>
                <EndringMerke value={risikoEndring(r.critical_change)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function ComparisonSection({ query, showClients }: { query: string; showClients: boolean }) {
  const s = useSprak();
  const result = useQuery({
    queryKey: ['responses', 'comparison', query],
    queryFn: () => api<Comparison | null>(`/api/admin/dashboard/comparison?${query}`),
  });
  const data = result.data;
  if (!data && !result.error) return null;
  return (
    <Fold title="Samanlikning med runde 1">
      <ErrorMessage error={result.error} />
      {data && (
        <>
          <p className="under">{data.note}</p>
          <p>
            {s.poeng
              ? 'Høgare poeng er betre. Færre svar med høg risiko er betre.'
              : 'Færre svar med høg risiko er betre.'}
          </p>
          {showClients && (
            <>
              <h3 className="samanlikning-tittel">Per kunde</h3>
              <ComparisonTable rows={data.clients} />
            </>
          )}
          <h3 className="samanlikning-tittel">Per spørsmål</h3>
          {data.not_yet.length > 0 && (
            <p className="under">
              Berre kundar som har svart i begge rundane. Ikkje med enno: {data.not_yet.join(', ')}.
            </p>
          )}
          <ComparisonTable rows={[...data.questions, data.total]} />
        </>
      )}
    </Fold>
  );
}
