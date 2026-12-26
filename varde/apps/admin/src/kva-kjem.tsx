// «Kva som kjem» on «I dag» (2.35): everything that is planned for the clients, by month, and planning for many
// at once. What is due already has its button under «Ventar på deg».
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from './icons.js';
import { follow } from './nav.js';
import { type Coming, every, KIND, MONTHS, STATE, useComing } from './opplegg-models.js';
import { LeggTilOpplegg } from './opplegg-skjema.js';
import { ErrorMessage, useClients } from './queries.js';
import { useToast } from './shell.js';
import { planDay } from './tiltak-models.js';

/** «Desember», «Januar 2027»: the months in the order they come; what is late stands with the first. */
export function byMonth(list: readonly Coming[], now = new Date()) {
  const groups = new Map<string, Coming[]>();
  const here = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (const a of list) {
    const month = a.next!.slice(0, 7) < here ? here : a.next!.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), a]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, rows]) => {
      const [year = '', m = '1'] = month.split('-');
      const word = MONTHS[Number(m) - 1]!;
      return {
        month,
        name: `${word[0]!.toUpperCase()}${word.slice(1)}${year === String(now.getFullYear()) ? '' : ` ${year}`}`,
        rows,
      };
    });
}

export function KvaKjem() {
  const query = useComing();
  const clients = useClients();
  const queries = useQueryClient();
  const toast = useToast();
  const [planning, setPlanning] = useState(false);
  const list = (Array.isArray(query.data) ? query.data : []).filter((a) => a.next);
  const active = (clients.data ?? []).filter((c) => c.archived_at === null);
  return (
    <>
      <ErrorMessage error={query.error} />
      {query.isPending && <p role="status">Hentar det som er planlagt …</p>}
      {query.data && !list.length && (
        <p className="kort tom">
          Ingenting er planlagt. Legg til ei fast undersøking, ein gjennomgang eller noko anna, for
          éin eller fleire kundar.
        </p>
      )}
      {byMonth(list).map((g) => (
        <section key={g.month} className="idag-gruppe" aria-labelledby={`mnd-${g.month}`}>
          <h2 id={`mnd-${g.month}`}>
            {g.name} <span className="idag-tal">{g.rows.length}</span>
          </h2>
          <ul className="kort ting-kort">
            {g.rows.map((a) => {
              const to = `/admin/clients/${a.client.id}`;
              const late = a.state === 'late';
              return (
                <li key={a.id}>
                  <div className="ting">
                    <span className={late ? 'ting-ikon sein' : 'ting-ikon'} aria-hidden="true">
                      <Icon name={KIND[a.kind].icon} small />
                    </span>
                    <a className="ting-tekst" href={to} onClick={(e) => follow(e, to)}>
                      <b>
                        {a.client.name} <span className="ting-skilje">·</span> {a.title}
                      </b>
                      <small>
                        {planDay(a.next)} · {every(a.every_months).toLowerCase()}
                      </small>
                    </a>
                    {late && <span className={STATE.late[0]}>{STATE.late[1]}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p>
        <button
          type="button"
          className="btn"
          disabled={!clients.data}
          onClick={() => setPlanning(true)}
        >
          <Icon name="pluss" small />
          Planlegg for fleire kundar
        </button>
      </p>
      {planning && (
        <LeggTilOpplegg
          clients={active}
          onClose={() => setPlanning(false)}
          onSaved={(said) => {
            setPlanning(false);
            toast(said);
            void queries.invalidateQueries({ queryKey: ['innsikt'] });
          }}
        />
      )}
    </>
  );
}
