// The open rounds beside what waits on «I dag» (portal concept of 23.12): how many of the clients have answers,
// as a trail and in words, and the next deadline. Each opens its round.
import type { Progress, Round } from './models.js';
import { follow } from './nav.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import './opne-rundar.css';

/** Counts are known when every client has a row: one that is missing is still loading, never zero. */
export function coverage({
  round,
  progress,
}: {
  round: Round;
  progress: ReadonlyMap<string, Progress>;
}) {
  let responses = 0,
    reached = 0;
  for (const client of round.round_clients) {
    const p = progress.get(client.id);
    if (!p) return null;
    responses += p.responses_total;
    if (p.responses_total > 0) reached++;
  }
  return { responses, reached };
}

const VEG = 'M6 33C40 33 48 25 84 26s42-12 78-11 40-6 62-9';
/** How far a round has come: clients with answers of all its clients. Decorative; the words say the same. */
export function Sti({ part }: { part: number }) {
  return (
    <svg className="sti" viewBox="0 0 240 40" aria-hidden="true">
      <path d={VEG} className="sti-att" />
      {part > 0 && (
        <path
          d={VEG}
          className="sti-gjort"
          pathLength={100}
          strokeDasharray={`${Math.min(1, part) * 100} 100`}
        />
      )}
      <path d="M224 11V3h9l-2 3 2 3h-9" className="sti-flagg" />
    </svg>
  );
}

export function OpneRundar({
  rounds,
  progress,
}: {
  rounds: readonly Round[];
  progress: ReadonlyMap<string, Progress>;
}) {
  return (
    <section className="idag-gruppe" aria-labelledby="opne-rundar">
      <h2 id="opne-rundar">Opne rundar</h2>
      {rounds.length === 0 ? (
        <p className="kort opne-tom">
          Ingen rundar er opne no.{' '}
          <a href="/admin/rounds?ny=1" onClick={(e) => follow(e, '/admin/rounds?ny=1')}>
            Start ein runde
          </a>
        </p>
      ) : (
        <ul className="kort opne-rundar">
          {rounds.map((r) => {
            const stats = coverage({ round: r, progress });
            const count = r.round_clients.length;
            const deadline = nextDeadline(r);
            const to = `/admin/rounds/${r.id}`;
            return (
              <li key={r.id}>
                <a href={to} onClick={(e) => follow(e, to)}>
                  <b>{r.name}</b>
                  <Sti part={stats && count ? stats.reached / count : 0} />
                  <small aria-live="polite">
                    {!count
                      ? 'Ingen kundar i runden'
                      : stats
                        ? `${stats.reached} av ${count} ${count === 1 ? 'kunde' : 'kundar'} med svar · ${stats.responses} svar`
                        : 'Svartala er ikkje henta'}
                    {deadline && (
                      <>
                        <br />
                        {deadlineText(deadline)}
                      </>
                    )}
                  </small>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
