// «Resultat» of one round (the round page, 2.17): zones, findings and key questions first, the rows
// of answers folded below. The round is fixed by the page; client and role filter inside it.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Dashboard } from './dashboard-models.js';
import { talNorsk } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { levelWord, type Ordsett } from './sprak.js';
import { useSprak } from './sprak-val.js';
import { KeyQuestions, Findings, CommonQuestions } from './dashboard-aggregate.js';
import { Zones } from './dashboard-zones.js';
import { AllAnswersSection, EmployeeSection, QuotesSection } from './dashboard-rows.js';
import { LeaderSection } from './dashboard-leader.js';
import { ComparisonSection } from './dashboard-comparison.js';
import './dashboard.css';
import { Fold, FoldAll, FoldProvider } from './fold.js';

/** Aggregates of a round (and client, role) — the same cache for «Resultat» and the client page. */
export const dashboardQuery = (query: string) => ({
  queryKey: ['responses', 'dashboard', query],
  queryFn: () => api<Dashboard>(`/api/admin/dashboard?${query}`),
});

export function DashboardRound({
  round,
  clients,
  client: asked,
  onClient,
}: {
  round: string;
  clients: { client_id: string; client: { name: string } }[];
  /** The client in the address (the round page): it follows to «Kundar» and survives a reload. */
  client?: string;
  onClient?: (client: string) => void;
}) {
  const [own, setOwn] = useState(''),
    [role, setRole] = useState('');
  const client = asked ?? own;
  const setClient = onClient ?? setOwn;
  const rowsQuery = new URLSearchParams({ round, ...(client ? { client } : {}) }).toString();
  const query = new URLSearchParams({
    round,
    ...(client ? { client } : {}),
    ...(role ? { role } : {}),
  }).toString();
  const result = useQuery(dashboardQuery(query));
  // Role availability is read without a role filter, so the menu remains stable.
  const options = useQuery(dashboardQuery(rowsQuery));
  const data = result.data;
  const { ordsett } = useSprak();
  return (
    <FoldProvider key={rowsQuery}>
      <div className="dashboard-filter">
        <span className="filterpar">
          <label htmlFor="dashboard-client">Kunde</label>
          <select
            id="dashboard-client"
            value={client}
            onChange={(e) => {
              setClient(e.target.value);
              setRole('');
            }}
          >
            <option value="">Alle</option>
            {clients.map((c) => (
              <option key={c.client_id} value={c.client_id}>
                {c.client.name}
              </option>
            ))}
          </select>
        </span>
        {/* No role to filter by (the role question hidden, or no answers with a role yet). */}
        {options.data?.roles.length !== 0 && (
          <span className="filterpar">
            <label htmlFor="dashboard-role">Rolle</label>
            <select id="dashboard-role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Alle</option>
              {options.data?.roles.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </span>
        )}
        <FoldAll />
      </div>
      <ErrorMessage error={result.error} />
      {result.isPending && (
        <p className="under" role="status">
          Hentar resultatet …
        </p>
      )}
      {data && (
        <>
          <p className="under" role="status">
            <strong>
              {clients.find((c) => c.client_id === client)?.client.name ?? 'Alle kundar'}
              {data.zones?.n != null ? ` · ${data.zones.n} svar` : ''}
            </strong>
            {' · '}
            {data.source === 'released'
              ? 'Publiserte tal frå den avslutta runden.'
              : 'Levande tal frå den opne runden.'}{' '}
            {data.suppression_note}
          </p>
          {data.zones && <Zones data={data.zones} />}
          <Fold title={data.template === 'ki' ? 'Kvar KI kan hjelpe' : 'Dette bør vi ta tak i'}>
            {data.finding_rules?.total === 0 ? (
              <p className="under">
                Skjemaet har ingen funn. Du lagar dei ved spørsmåla i skjemaet, under «Lag funn av
                svara», og dei gjeld frå neste versjon.
              </p>
            ) : (
              <>
                <p className="under">
                  {thresholdText(data.finding_thresholds, ordsett, data.finding_rules?.own)}
                </p>
                <Findings findings={data.findings} />
              </>
            )}
          </Fold>
          {data.template === 'tryggleik' && (
            <>
              <KeyQuestions questions={data.key_questions} />
              <ComparisonSection query={query} showClients={!client} />
            </>
          )}
          <CommonQuestions data={data} />
          <h2 className="dashboard-intern">Berre for Vardahei IT</h2>
          <p className="under">
            Desse detaljane gjeld{' '}
            {client ? clients.find((c) => c.client_id === client)?.client.name : 'alle kundane'}.
            Rollefilteret gjeld berre dei samla tala.
          </p>
          {data.mode === 'initials' && <AllAnswersSection query={rowsQuery} />}
          {data.mode === 'initials' &&
            // People are listed by their score, or by the columns the AI survey has of its own.
            (data.template === 'ki' || data.zones) && <EmployeeSection query={rowsQuery} />}
          <QuotesSection query={rowsQuery} showClient={!client} />
          <LeaderSection round={round} client={client} />
        </>
      )}
    </FoldProvider>
  );
}

const percentText = (share: number) => `${talNorsk(share * 100)} %`;

/** The thresholds of the rules in force, or a pointer to «Funn-reglar» when the rules differ (16.10).
 * A risk from the high threshold gets the set's most urgent word, below it the next (Eitt språk). */
export function thresholdText(
  t: Dashboard['finding_thresholds'],
  ordsett: Ordsett = 'handling',
  own = false,
): string {
  if (!t || t.min_count === null || t.medium === null || t.high === null)
    return own
      ? 'Funn rekna ut frå svara etter det som står ved kvart spørsmål i skjemaet.'
      : 'Funn rekna ut frå svara etter tersklane i kvar regel (sjå «Funn og tiltak» under Skjema og lister).';
  return `Funn rekna ut frå svara: minst ${t.min_count} personar og minst ${percentText(t.medium)} av svara. Ein risiko frå ${percentText(t.high)} er «${levelWord('kritisk', ordsett)}», under det «${levelWord('bor', ordsett)}».`;
}
