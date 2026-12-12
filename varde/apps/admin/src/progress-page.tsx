// «Framdrift» of one round (the round page, 2.17): key numbers, the trail per client, the table and
// where people stop. Only aggregates from the progress API (ADR-021).
import { useQuery } from '@tanstack/react-query';
import { FjordTrail } from './fjord-trail.js';
import { Icon } from './icons.js';
import { follow } from './nav.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import { api } from './api.js';
import type { Cell, Progress, Round } from './models.js';
import { listText } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { ClientTrails, dayText, isDone, Kpis } from './overview.js';

const value = (cell: Cell) => (cell.suppressed ? '–' : cell.value);
/** The progress of one round, shared by «I dag», the round page and its client cards. */
export const progressQuery = (id: string) => ({
  queryKey: ['progress', id],
  queryFn: () =>
    api<{ class: 'aggregate'; clients: Progress[] }>(`/api/admin/rounds/${id}/progress`),
  // Active sessions expire without a write, so refresh the time-derived cells too.
  refetchInterval: 60_000,
});
export function ProgressRound({ round }: { round: Round }) {
  const progress = useQuery(progressQuery(round.id));
  const clients = progress.data?.clients ?? [];
  // A closed round (09.12): nobody is answering, so the live columns and the stops of the last day
  // have nothing to say; the page keeps what stays true.
  const done = isDone(round);
  const deadline = nextDeadline(round);
  const distribution = `/admin/rounds/${round.id}/utsending`;
  const loaded = !!progress.data && clients.length === round.round_clients.length;
  const reached = loaded ? clients.filter((c) => c.responses_total > 0).length : null;
  const name = (p: Progress) =>
    round.round_clients.find((rc) => rc.id === p.round_client_id)?.client.name ?? '';
  // One card per client with something to show; the others share one line instead of a card each
  // saying the same.
  const shown = clients.filter(
    (p) => !p.started.suppressed || Object.values(p.stopped).some((cell) => !cell.suppressed),
  );
  const quiet = clients.filter((p) => !shown.includes(p));
  return (
    <>
      {!done && (
        <div className="runde-land">
          <section className="fjell" aria-labelledby="runde-sti">
            <FjordTrail reached={reached} count={round.round_clients.length} />
            <div className="fjell-info">
              <div className="fjell-fakta">
                <span>
                  <Icon name="kalender" small />
                  {deadline ? deadlineText(deadline) : 'Ingen frist'}
                </span>
              </div>
              <h2 id="runde-sti">
                {!round.round_clients.length
                  ? 'Ingen kundar enno'
                  : reached === null
                    ? 'Kundar med svar'
                    : `${reached} av ${round.round_clients.length} ${round.round_clients.length === 1 ? 'kunde' : 'kundar'} med svar`}
              </h2>
              <div className="fjell-handling">
                <a
                  href={distribution}
                  className="btn primary"
                  onClick={(e) => follow(e, distribution)}
                >
                  Sjå utsending
                  <Icon name="pil" small />
                </a>
                {round.template_version_id && (
                  <a
                    className="btn"
                    href={`/r?preview=${encodeURIComponent(round.template_version_id)}`}
                    target="_blank"
                    rel="noopener"
                  >
                    <Icon name="start" small />
                    Prøv skjema<span className="sr-only"> i ny fane</span>
                  </a>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      <Kpis clients={clients} loading={!loaded} round={round} />
      <div className="flate">
        <ClientTrails round={round} clients={clients} />
      </div>
      <section className="del">
        <h2>Framdrift i {round.name}</h2>
        <p className="under">
          {done
            ? 'Kolonnane viser svar, siste svardag og median svartid. Små grupper er ikkje viste. «–» tyder at talet ikkje er tilgjengeleg.'
            : 'Kolonnane viser svar, aktive økter, avbrot, siste svardag og median svartid. Aktive økter: siste 15 minutt; avbrot: minst 30 minutt utan aktivitet. Små grupper er ikkje viste. «–» tyder at talet ikkje er tilgjengeleg.'}
        </p>
        <ErrorMessage error={progress.error} />
        <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Framdrift per kunde">
          <table className="framdrift">
            <thead>
              <tr>
                <th scope="col">Kunde</th>
                <th scope="col">Svar</th>
                {!done && <th scope="col">Aktive økter</th>}
                {!done && <th scope="col">Avbrotne økter</th>}
                <th scope="col">Siste svardag</th>
                <th scope="col">Median svartid</th>
              </tr>
            </thead>
            <tbody>
              {round.round_clients.map((rc) => {
                const p = clients.find((p) => p.round_client_id === rc.id);
                if (!p) return null;
                return (
                  <tr key={rc.id} aria-label={rc.client.name}>
                    <th scope="row">{rc.client.name}</th>
                    <td>
                      <b>{p.responses_total}</b>
                    </td>
                    {!done && <td>{value(p.in_progress)}</td>}
                    {!done && <td>{value(p.abandoned)}</td>}
                    <td>{dayText(p.last_response_day)}</td>
                    <td>
                      {p.median_duration_s.suppressed
                        ? '–'
                        : p.median_duration_s.value < 60
                          ? 'under 1 min.'
                          : `${Math.round(p.median_duration_s.value / 60)} min.`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {(!done || shown.length > 0) && (
        <section className="del">
          <h2>Kvar stoppar folk</h2>
          <p className="under">
            Berre grupper med minst 3 økter er viste. Framdrifta gjeld dei siste 24 timane.
          </p>
          {quiet.length > 0 && (
            <p className="forklaring" data-stille>
              Færre enn 3 økter siste døgn hos{' '}
              {quiet.length === clients.length && quiet.length > 1
                ? 'alle kundane'
                : quiet.length <= 3
                  ? listText(quiet.map(name))
                  : `${quiet.length} kundar`}
              , så tala blir ikkje viste.
            </p>
          )}
          {shown.length > 0 && (
            <div className="rutenett">
              {shown.map((p) => (
                <div key={p.round_client_id} className="skjemablokk">
                  <h3>{name(p)}</h3>
                  <p>
                    {p.started.suppressed
                      ? `Færre enn 3 økter siste døgn, så talet blir ikkje vist. ${p.responses_total} svar sende.`
                      : `${p.started.value} økter starta, ${p.responses_total} svar sende.`}
                  </p>
                  <ul>
                    {Object.entries(p.stopped)
                      .filter(([, cell]) => !cell.suppressed)
                      .sort(([, a], [, b]) => Number(value(b)) - Number(value(a)))
                      .map(([question, cell]) => (
                        <li key={question} data-question={question}>
                          {question === '0' ? 'Før første spørsmål' : `Spørsmål ${question}`}:{' '}
                          {value(cell)} avbrote
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
