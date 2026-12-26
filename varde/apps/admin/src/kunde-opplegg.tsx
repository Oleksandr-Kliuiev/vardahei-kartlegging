// «Opplegget» on the client's overview (2.32): what is done for this client and when — a survey twice a year and
// nothing else, everything once, or something Varde has no name for. What was done without being planned
// stands under it, so nothing that has happened is missing, and nothing is said to be missing that nobody
// has planned.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { follow } from './nav.js';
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
import { planDay } from './tiltak-models.js';
import './samtale.css';
import './tiltak.css';

const two = (n: number) => String(n).padStart(2, '0');
const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export function KundeOpplegg({ client }: { client: string }) {
  const query = useOpplegg(client);
  const queries = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ClientActivity | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ['innsikt'] });
  const data = query.data;
  // The page around it goes on without this card; the error stands in it.
  if (!data?.activities)
    return query.error ? (
      <section className="kort s12 opplegg">
        <div className="kort-innhald">
          <ErrorMessage error={query.error} />
        </div>
      </section>
    ) : null;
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
    <section className="kort s12 opplegg" aria-labelledby="kunde-opplegg">
      <div className="kort-hovud">
        <h2 id="kunde-opplegg">Opplegget</h2>
        <button type="button" className="btn sm" onClick={() => setAdding(true)}>
          <Icon name="pluss" small />
          Legg til
        </button>
      </div>
      <div className="kort-innhald">
        {!data.activities.length && (
          <p className="under">
            Ingenting er planlagt. Legg til det som skal gjerast for denne kunden, éin gong eller
            fast. Varde minner om det når tida kjem.
          </p>
        )}
        <ErrorMessage error={error} />
        <ul className="op-liste">
          {data.activities.map((a) => {
            const place = placeOf(a, client);
            const due = a.state === 'late' || a.state === 'soon' || a.state === 'open';
            const [cls, word] = STATE[a.state];
            return (
              <li key={a.id} aria-busy={busy === a.id}>
                <span className="op-ikon" aria-hidden="true">
                  <Icon name={KIND[a.kind].icon} small />
                </span>
                <div className="tp-tekst">
                  <b>{a.title}</b>
                  <small>{factsOf(a)}</small>
                </div>
                <span className={cls}>{word}</span>
                <div className="tp-knappar">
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
        </ul>
        {data.other.length > 0 && (
          <p className="under op-anna">
            Òg gjort:{' '}
            {data.other
              .map((o) =>
                [KIND[o.kind].word.toLowerCase(), o.going ? '(i gang)' : o.last && planDay(o.last)]
                  .filter(Boolean)
                  .join(' '),
              )
              .join(', ')}
            .
          </p>
        )}
      </div>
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
