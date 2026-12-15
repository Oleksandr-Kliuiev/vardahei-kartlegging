import { useState } from 'react';
import { FjordTrail } from './fjord-trail.js';
import { Icon } from './icons.js';
import { uninvited, type Progress, type Round } from './models.js';
import { follow } from './nav.js';
import { deadlineText, nextDeadline } from './runde-frist.js';
import './idag.css';

type Props = {
  round: Round;
  progress: ReadonlyMap<string, Progress>;
};

/** A missing row is still loading or unavailable. Never present it as zero answers. */
export function coverage({ round, progress }: Props) {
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

export function RoundHero({
  rounds,
  selected,
  onSelect,
  progress,
  loading,
}: {
  rounds: Round[];
  selected: Round | undefined;
  onSelect: (id: string) => void;
  progress: Props['progress'];
  loading: boolean;
}) {
  const stats = selected ? coverage({ round: selected, progress }) : null;
  const count = selected?.round_clients.length ?? 0;
  const deadline = selected && nextDeadline(selected);
  const url = selected ? `/admin/rounds/${selected.id}` : '/admin/rounds?ny=1';
  return (
    <section className="fjell idag-runde" aria-labelledby="aktiv-runde">
      <FjordTrail key={selected?.id} reached={stats?.reached ?? null} count={count} />
      <div className="fjell-info">
        <div className="fjell-val">
          {selected && (
            <span className="fjell-status">
              <span className="live-dot" />
              Open runde
            </span>
          )}
          {rounds.length > 1 && (
            <label className="fjell-byt">
              <span aria-hidden="true">Byt runde</span>
              <Icon name="chev" small />
              <select
                aria-label="Vel open runde"
                value={selected?.id}
                onChange={(e) => onSelect(e.target.value)}
              >
                {rounds.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <h2 id="aktiv-runde" className={(selected?.name.length ?? 0) > 44 ? 'lang' : undefined}>
          {selected?.name ?? 'Ingen rundar er opne no.'}
        </h2>
        {selected ? (
          <div className="fjell-fakta">
            <span aria-live="polite">
              <Icon name="folk" small />
              {!count
                ? 'Ingen kundar i runden'
                : stats
                  ? `${stats.responses} svar · ${stats.reached} av ${count} ${count === 1 ? 'kunde' : 'kundar'} med svar`
                  : loading
                    ? 'Hentar svar …'
                    : 'Svartala er ikkje tilgjengelege'}
            </span>
            {deadline && (
              <span>
                <Icon name="kalender" small />
                {deadlineText(deadline)}
              </span>
            )}
          </div>
        ) : (
          <p>Vel eit skjema og legg til kundar for å kome i gang.</p>
        )}
        <div className="fjell-handling">
          <a className="btn primary" href={url} onClick={(e) => follow(e, url)}>
            {selected ? 'Sjå runden' : 'Start ein runde'}
            <Icon name={selected ? 'pil' : 'pluss'} small />
          </a>
          {selected?.template_version_id ? (
            <a
              className="btn"
              href={`/r?preview=${encodeURIComponent(selected.template_version_id)}`}
              target="_blank"
              rel="noopener"
            >
              <Icon name="start" small />
              Prøv skjema<span className="sr-only"> i ny fane</span>
            </a>
          ) : (
            !selected && (
              <a className="btn" href="/admin/surveys" onClick={(e) => follow(e, '/admin/surveys')}>
                Sjå skjema
              </a>
            )
          )}
        </div>
      </div>
    </section>
  );
}

/** Compare absolute counts on the same scale. Each row opens the client's actual follow-up. */
export function AnswerChart({ round, progress }: Props) {
  const [sort, setSort] = useState('name');
  const clients = round.round_clients.map((c) => ({
    ...c,
    total: progress.get(c.id)?.responses_total,
  }));
  const max = Math.max(1, ...clients.map((c) => c.total ?? 0));
  if (sort === 'answers') clients.sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
  if (sort === 'deadline')
    clients.sort((a, b) => (a.deadline ?? 'z').localeCompare(b.deadline ?? 'z'));
  return (
    <section className="kort svar-graf" aria-labelledby="svar-kunde">
      <div className="kort-hovud">
        <h2 id="svar-kunde">
          Svar per kunde <span className="idag-tal">{clients.length}</span>
        </h2>
        {clients.length > 1 && (
          <select
            aria-label="Sorter kundane"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="name">Namn</option>
            <option value="answers">Flest svar</option>
            <option value="deadline">Frist</option>
          </select>
        )}
      </div>
      <div className="kort-innhald">
        {clients.length === 0 && <p className="under">Ingen kundar i runden.</p>}
        {clients.length > 1 && (
          <p className="under">Talet på svar. Den lengste stolpen viser flest svar.</p>
        )}
        <ul>
          {clients.map((c) => {
            const first = uninvited(c, c.total) ? '&tekst=invitasjon' : '';
            const to = `/admin/rounds/${round.id}/utsending?kunde=${c.id}${first}`;
            return (
              <li key={c.id}>
                <a href={to} onClick={(e) => follow(e, to)}>
                  <span className="svar-namn">
                    <b>{c.client.name}</b>
                    <small>
                      {c.status === 'draft'
                        ? 'Ikkje opna'
                        : c.status !== 'open'
                          ? 'Stengd'
                          : c.deadline
                            ? deadlineText(c.deadline)
                            : 'Ingen frist'}
                    </small>
                  </span>
                  <span className="svar-stolpe" aria-hidden="true">
                    <i style={{ transform: `scaleX(${(c.total ?? 0) / max})` }} />
                  </span>
                  <span className="svar-tal">{c.total ?? '–'} svar</span>
                  <Icon name="chev" small />
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
