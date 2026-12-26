// «Planlagt og gjort» on the client's «Status» (2.32, 2.34): one line through time. Above «I dag» what is planned
// for this client — a survey twice a year and nothing else, everything once, or something Varde has no name
// for — and under it what goes on now and what has been done, newest first. Nothing is said to be missing
// that nobody has planned.
import { type ReactNode, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { follow, useAskedFor } from './nav.js';
import {
  type ClientActivity,
  factsOf,
  KIND,
  placeOf,
  STATE,
  useOpplegg,
} from './opplegg-models.js';
import { EndreAktivitet, LeggTilOpplegg } from './opplegg-skjema.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import './tiltak.css';

const two = (n: number) => String(n).padStart(2, '0');
const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export interface Komande {
  key: string;
  /** «2027-01-18» */
  day: string;
  row: ReactNode;
}

export function KundeTid({
  client,
  coming,
  history,
}: {
  client: string;
  /** Planned somewhere else (a seminar): it stands among what is planned here, by its day. */
  coming: readonly Komande[];
  history: ReactNode;
}) {
  const query = useOpplegg(client);
  const queries = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  useAskedFor(() => setAdding(true));
  const [editing, setEditing] = useState<ClientActivity | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ['innsikt'] });
  // The page goes on without what is planned; the error stands here.
  const activities = query.data?.activities ?? [];
  // What has no day comes last; what was planned here keeps its order.
  const lines = [
    ...activities.map((activity) => ({ day: activity.next ?? '9', activity })),
    ...coming,
  ].sort((a, b) => a.day.localeCompare(b.day));
  const saved = (said: string) => {
    // The dialog stands until the list is new, so the next change names the version this one gave.
    void refresh().then(() => {
      setAdding(false);
      setEditing(null);
      toast(said);
    });
  };
  async function done(a: ClientActivity) {
    setBusy(a.id);
    setError(null);
    try {
      await mutate(`/api/admin/clients/${client}/activities/${a.id}`, 'PUT', {
        version: a.version,
        last_on: localToday(),
        // The day that was chosen is used up: from here the interval counts, or it was the only time.
        next_on: null,
      });
      toast(`«${a.title}» er merkt som gjort i dag.`);
    } catch (e) {
      setError(e as Error);
    } finally {
      await refresh();
      setBusy('');
    }
  }
  return (
    <section className="status-del" aria-labelledby="kunde-opplegg">
      <div className="status-hovud">
        <h2 id="kunde-opplegg">Planlagt og gjort</h2>
        <button type="button" className="btn sm" onClick={() => setAdding(true)}>
          <Icon name="pluss" small />
          Planlegg noko
        </button>
      </div>
      <ErrorMessage error={query.error ?? error} />
      <ol className="kort tid">
        {query.data && !activities.length && !coming.length && (
          <li className="tid-tom">
            Ingenting er planlagt. Varde minner om det du legg til, éin gong eller fast.
          </li>
        )}
        {lines.map((line) => {
          if ('row' in line) return line.row;
          const a = line.activity;
          const place = placeOf(a, client);
          const due = a.state === 'late' || a.state === 'soon' || a.state === 'open';
          const [cls, word] = STATE[a.state];
          return (
            <li key={a.id} aria-busy={busy === a.id}>
              <span
                className={a.state === 'late' ? 'tid-ikon sein' : 'tid-ikon'}
                aria-hidden="true"
              >
                <Icon name={KIND[a.kind].icon} small />
              </span>
              <div className="tid-tekst">
                <b>{a.title}</b>
                <small>{factsOf(a)}</small>
              </div>
              <div className="tid-ende">
                {a.state !== 'planned' && <span className={cls}>{word}</span>}
                {place && (due || a.state === 'going') && (
                  <a className="btn sm" href={place.to} onClick={(e) => follow(e, place.to)}>
                    {place.word}
                  </a>
                )}
                {!place && due && (
                  <button
                    type="button"
                    className="btn sm"
                    disabled={busy === a.id}
                    aria-label={`Merk som gjort: ${a.title}`}
                    onClick={() => void done(a)}
                  >
                    Gjort i dag
                  </button>
                )}
                <button
                  type="button"
                  className="ikonknapp"
                  aria-label={`Endre: ${a.title}`}
                  onClick={() => setEditing(a)}
                >
                  <Icon name="blyant" small />
                </button>
              </div>
            </li>
          );
        })}
        <li className="tid-idag">
          <span>I dag</span>
        </li>
        {history}
      </ol>
      {adding && (
        <LeggTilOpplegg client={client} onClose={() => setAdding(false)} onSaved={saved} />
      )}
      {editing && (
        <EndreAktivitet
          client={client}
          activity={editing}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </section>
  );
}
