import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Employees, Quotes } from './dashboard-models.js';
import { ErrorMessage } from './queries.js';
import { Fold } from './fold.js';
import { soneNamn } from './resultat-sprak.js';
import { poengText, RISK_LABEL } from './sprak.js';
import { SoneMerke, useSprak } from './sprak-val.js';

const employeesQuery = (query: string) => ({
  queryKey: ['responses', 'employees', query],
  queryFn: () => api<Employees>(`/api/admin/rows/per-employee?${query}`),
});

/** «Alle svar» (19.11): every answer of everyone who has answered, question by question, one
 * column per person. Read and audit the rows only on explicit request. */
export function AllAnswersSection({ query }: { query: string }) {
  return (
    <Fold title="Alle svar, person for person" closed lazy>
      <AllAnswers query={query} />
    </Fold>
  );
}
function AllAnswers({ query }: { query: string }) {
  const result = useQuery(employeesQuery(query));
  const data = result.data;
  if (result.error) return <ErrorMessage error={result.error} />;
  if (!data) return <p role="status">Hentar svara …</p>;
  if (!data.rows.length) return <p className="under">Ingen har svart enno.</p>;
  return (
    <>
      <p className="under">
        {data.rows.length === 1 ? 'Éitt svar.' : `${data.rows.length} svar.`} Oransje og raudt er
        svar med høg risiko. Berre for Vardahei IT.
      </p>
      <div
        className="tabell-wrap alle-svar-wrap"
        tabIndex={0}
        role="region"
        aria-label="Alle svar, person for person"
      >
        <table className="alle-svar">
          <thead>
            <tr>
              <th scope="col">Spørsmål</th>
              {data.rows.map((r) => (
                <th scope="col" key={r.submission_id}>
                  <span className="alle-svar-kven">{r.respondent_key || '–'}</span>
                  {!data.client && <span className="alle-svar-kunde">{r.client_name}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.questions.map((q, i) => (
              <tr key={q.id}>
                {/* The whole question, as the person read it (01.12): the short label left
                    Vardahei guessing what «Passord» had asked. */}
                <th scope="row">{q.text || q.label}</th>
                {data.rows.map((r) => {
                  const a = r.replies[i];
                  return (
                    <td
                      key={r.submission_id}
                      className={a?.score && a.score >= 2 ? `m${a.score}` : ''}
                    >
                      {a?.text ?? (
                        <span
                          className="alle-svar-tom"
                          title={
                            a?.shown === false ? 'Ikkje vist for denne personen' : 'Ikkje svart'
                          }
                        >
                          –
                        </span>
                      )}
                      {a?.free && <span className="alle-svar-fritt">«{a.free}»</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Rows per employee: read (and logged) only when the block is opened. */
export function EmployeeSection({ query }: { query: string }) {
  return (
    <Fold title="Svar per tilsett" closed lazy>
      <EmployeeRows query={query} />
    </Fold>
  );
}
function EmployeeRows({ query }: { query: string }) {
  const result = useQuery(employeesQuery(query));
  const data = result.data;
  const s = useSprak();
  return (
    <>
      <p className="under">
        Denne tabellen er berre for Vardahei IT. Bedrifta får eit samla bilete utan initialar.
      </p>
      <ErrorMessage error={result.error} />
      {data && (
        <>
          {!data.client && data.previous_round && (
            <p className="under">
              Alle kundane blir samanlikna med same runde ({data.previous_round.name}). Vel éin
              kunde for å sjå den førre runden deira.
            </p>
          )}
          {data.rows.some((r) => r.ambiguous) && (
            <p className="under">
              Same initialar går att hos kunden i minst éin runde. Desse svara er merkte «Uvisst» og
              blir ikkje samanlikna.
            </p>
          )}
          {data.summary.matched > 0 && (
            <p>
              {data.summary.matched} svar med eintydige initialar i begge rundane.{' '}
              {data.summary.better} betre, {data.summary.worse} verre, {data.summary.same} omtrent
              likt.
            </p>
          )}
          <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Svar per tilsett">
            <table className="tilsette">
              <thead>
                <tr>
                  <th>Initialar</th>
                  <th>Rolle</th>
                  {!data.client && <th>Kunde</th>}
                  {data.template === 'ki' ? (
                    <>
                      {data.columns.map((c) => (
                        <th key={c.id}>{c.label}</th>
                      ))}
                      {data.previous_round && <th>Førre runde</th>}
                    </>
                  ) : (
                    <>
                      {s.poeng && <th>Poeng</th>}
                      <th>{soneNamn(s.ordsett)}</th>
                      <th>{data.previous_round?.name ?? 'Førre runde'}</th>
                      <th>{RISK_LABEL.nn}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.submission_id}>
                    <th scope="row">
                      {r.respondent_key || '–'}
                      {r.ambiguous && (
                        <details>
                          <summary>Uvisst · innsendings-ID</summary>
                          <code>{r.submission_id}</code>
                        </details>
                      )}
                    </th>
                    <td>{r.role}</td>
                    {!data.client && <td>{r.client_name}</td>}
                    {data.template === 'ki' ? (
                      <>
                        {r.columns.map((c) => (
                          <td key={c.id} className={c.marked ? 'markert' : ''}>
                            {c.label}
                          </td>
                        ))}
                        {data.previous_round && (
                          <td>
                            {r.previous?.label ?? '–'}
                            {r.previous?.change && ` → ${r.previous.change}`}
                          </td>
                        )}
                      </>
                    ) : (
                      <>
                        {s.poeng && <td>{poengText(r.mean)}</td>}
                        <td>
                          <SoneMerke zone={r.zone} />
                          {r.coverage && r.coverage.total > 0 && (
                            <small className="under">
                              {' '}
                              {r.coverage.answered} av {r.coverage.total} svar med poeng
                            </small>
                          )}
                        </td>
                        <td>
                          {r.previous ? (
                            <span className="forre">
                              <span>
                                <SoneMerke zone={r.previous.zone} />
                                {s.poeng && ` ${poengText(r.previous.mean)}`}
                              </span>
                              {r.previous.change && (
                                <small>
                                  {r.previous.change === 'likt'
                                    ? 'omtrent likt'
                                    : `no ${r.previous.change}`}
                                </small>
                              )}
                            </span>
                          ) : (
                            '–'
                          )}
                        </td>
                        <td>
                          {r.marked.length ? (
                            <>
                              {r.marked.map((m, i) => (
                                <span className={`m${m.score}`} key={m.id}>
                                  {i ? ', ' : ''}
                                  {m.label}
                                </span>
                              ))}
                            </>
                          ) : (
                            '–'
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
/** Free-text answers: read (and logged) only when the block is opened. */
export function QuotesSection({ query, showClient }: { query: string; showClient: boolean }) {
  return (
    <Fold title="Sitat frå tilsette" closed lazy>
      <QuoteRows query={query} showClient={showClient} />
    </Fold>
  );
}
function QuoteRows({ query, showClient }: { query: string; showClient: boolean }) {
  const result = useQuery({
    queryKey: ['responses', 'quotes', query],
    queryFn: () => api<Quotes>(`/api/admin/rows/quotes?${query}`),
  });
  const quotes = result.data?.quotes ?? [];
  const questions = [...new Set(quotes.map((q) => q.question))];
  return (
    <>
      <ErrorMessage error={result.error} />
      {questions.length ? (
        questions.map((id) => (
          <div key={id}>
            <h3>{quotes.find((q) => q.question === id)?.label}</h3>
            <ul className="sitat-liste">
              {quotes
                .filter((q) => q.question === id)
                .map((q, i) => (
                  <li key={`${q.submission_id}-${i}`}>
                    <blockquote>{q.text}</blockquote>
                    <details>
                      <summary>Innsendings-ID for sletting</summary>
                      <code>{q.submission_id}</code>
                    </details>
                    <span className="kjelde">
                      {[showClient ? q.client_name : null, q.role].filter(Boolean).join(', ')}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="under">
          {result.data ? 'Ingen fritekstsvar i dette utvalet enno.' : 'Hentar sitata …'}
        </p>
      )}
    </>
  );
}
