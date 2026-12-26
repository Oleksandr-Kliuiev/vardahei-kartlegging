// «Kva som kjem» on «Tiltak» (2.32): what is late and what comes for every client, by day. The same survey due
// for several clients is one round to start; planning for many clients at once is one dialog.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from './icons.js';
import { follow, useAskedFor } from './nav.js';
import { type Coming, every, KIND, startRound, STATE, useComing } from './opplegg-models.js';
import { LeggTilOpplegg } from './opplegg-skjema.js';
import { ErrorMessage, useClients } from './queries.js';
import { useToast } from './shell.js';
import { planDay } from './tiltak-models.js';
import './samtale.css';
import './tiltak.css';

export const isDue = (a: Coming) => a.state === 'late' || a.state === 'soon';
/** Surveys that are due, by the survey and its name: each group is one round to start. */
export function dueRounds(list: readonly Coming[]) {
  const groups = new Map<string, Coming[]>();
  for (const a of list.filter((x) => x.kind === 'runde' && isDue(x))) {
    const key = `${a.template?.id ?? ''}|${a.title.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()];
}
const PAGE = 20;

export function KvaSomKjem() {
  const query = useComing();
  const clients = useClients();
  const queries = useQueryClient();
  const toast = useToast();
  const [planning, setPlanning] = useState(false);
  useAskedFor(() => setPlanning(true));
  const [all, showAll] = useState(false);
  const list = Array.isArray(query.data) ? query.data : [];
  const shown = all ? list : list.slice(0, PAGE);
  return (
    <section className="kort s12" aria-labelledby="ok-tittel">
      <div className="kort-hovud">
        <h2 id="ok-tittel">Kva som kjem ({list.length})</h2>
        <button
          type="button"
          className="btn sm"
          disabled={!clients.data}
          onClick={() => setPlanning(true)}
        >
          <Icon name="pluss" small />
          Planlegg for fleire kundar
        </button>
      </div>
      <div className="kort-innhald">
        <ErrorMessage error={query.error} />
        {query.data && !list.length && (
          <p className="tom">
            Ingenting er planlagt. Legg til ei fast undersøking, ein gjennomgang eller noko anna,
            for éin eller fleire kundar.
          </p>
        )}
        {dueRounds(list)
          .filter((g) => g.length > 1)
          .map((g) => {
            const to = startRound(
              g[0]!,
              g.map((a) => a.client.id),
            );
            return (
              <p key={g[0]!.id} className="tg-melding">
                <Icon name="flagg" small />
                <span>
                  «{g[0]!.title}» er klar for {g.length} kundar.{' '}
                  <a href={to} onClick={(e) => follow(e, to)}>
                    Start éin runde for alle
                  </a>
                </span>
              </p>
            );
          })}
        <ul className="op-liste">
          {shown.map((a) => {
            const to = `/admin/clients/${a.client.id}`;
            const [cls, word] = STATE[a.state];
            return (
              <li key={a.id}>
                <span className="op-ikon" aria-hidden="true">
                  <Icon name={KIND[a.kind].icon} small />
                </span>
                <div className="tp-tekst">
                  <a className="tp-lenkje" href={to} onClick={(e) => follow(e, to)}>
                    {a.client.name}
                  </a>
                  <small>
                    {a.title} · {planDay(a.next)} · {every(a.every_months)}
                  </small>
                </div>
                <span className={cls}>{word}</span>
              </li>
            );
          })}
        </ul>
        {shown.length < list.length && (
          <button type="button" className="btn" onClick={() => showAll(true)}>
            Vis alle {list.length}
          </button>
        )}
      </div>
      {planning && clients.data && (
        <LeggTilOpplegg
          clients={clients.data}
          onClose={() => setPlanning(false)}
          onSaved={(said) => {
            setPlanning(false);
            toast(said);
            void queries.invalidateQueries({ queryKey: ['innsikt'] });
          }}
        />
      )}
    </section>
  );
}
