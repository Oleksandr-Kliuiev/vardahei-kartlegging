// The report before anything is chosen for it: a first one, or the next one after a report that is ended (2.41).
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { follow } from './nav.js';
import { innsiktKey } from './innsikt-models.js';
import { ErrorMessage } from './queries.js';
import { formerReport, type Report } from './rapport-models.js';

export function RapportTom({
  client,
  report,
  funn,
}: {
  client: string;
  report: Report['report'];
  /** Where findings are chosen. */
  funn: string;
}) {
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const next = report.number > 1;
  async function back() {
    setBusy(true);
    setError(null);
    try {
      await formerReport(client, report.number);
      await queries.invalidateQueries({ queryKey: innsiktKey(client) });
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="kort">
      <div className="tom">
        <p>
          {next
            ? 'Den nye rapporten er tom. Vel kva kunden skal lese om denne gongen.'
            : 'Ingen funn er valde enno.'}
        </p>
        <p className="tom-handling">
          <a className="btn sm primary" href={funn} onClick={(e) => follow(e, funn)}>
            Gå til funna
          </a>
          {next && (
            <button type="button" className="btn sm" disabled={busy} onClick={() => void back()}>
              Gå tilbake til førre rapport
            </button>
          )}
        </p>
        <ErrorMessage error={error} />
      </div>
    </section>
  );
}
