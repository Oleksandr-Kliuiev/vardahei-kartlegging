// «Seminar» (3a): what is planned and what has been held, as «Rundar» shows its rounds; a new seminar, how many
// contacts wait for the yearly check (under «Personvern»), and one seminar.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { Icon } from './icons.js';
import { useListPosition } from './list-state.js';
import { follow, useAskedFor, useTitle } from './nav.js';
import { MND } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { SlettSporsmal } from './seminar-delete.js';
import { useFormSlot } from './form-draft.js';
import { SeminarForm } from './seminar-form.js';
import {
  emptyDraft,
  go,
  names,
  perCompany,
  registered,
  type Seminar,
  type SeminarList,
} from './seminar-models.js';
import { SeminarView } from './seminar-view.js';
import './idag.css';
import './seminar.css';

/** The yearly check of contacts lives under «Personvern» (2.17); the seminars say how many wait. */
function Contacts({ count }: { count: number }) {
  const to = '/admin/personvern/kontaktar';
  return (
    <p className="under sem-sjekk">
      {count === 0
        ? 'Ingen kontaktar ventar på den årlege sjekken.'
        : `${count} ${count === 1 ? 'kontakt ventar' : 'kontaktar ventar'} på den årlege sjekken.`}{' '}
      <a className="tekstlenkje" href={to} onClick={(e) => follow(e, to)}>
        Sjå kontaktane
      </a>
    </p>
  );
}

function SeminarRow({ s }: { s: Seminar }) {
  const [asking, setAsking] = useState(false);
  const [, m = '1', d = '1'] = s.date.split('-');
  const planned = s.status === 'planned';
  if (asking) return <SlettSporsmal s={s} onCancel={() => setAsking(false)} />;
  return (
    <div className="ting sem-rad">
      <span className={planned ? 'sem-dato' : 'sem-dato halden'} aria-hidden="true">
        <b>{Number(d)}</b>
        <small>{MND[Number(m) - 1]}</small>
      </span>
      <a
        className="ting-tekst"
        href={`/admin/seminars/${s.id}`}
        onClick={(e) => go(e, `/admin/seminars/${s.id}`)}
      >
        <b>{s.topic_nn}</b>
        <small>
          {s.when} · {s.place}
        </small>
        {s.clients.length > 0 && <small>For {names(s.clients.map((c) => c.name))}</small>}
      </a>
      <span className="sem-ende">
        <small title={perCompany(s.registrations)}>{registered(s.registrations.total)}</small>
        {planned && (
          <button
            type="button"
            className="ikonknapp"
            aria-label={`Slett seminaret ${s.topic_nn}`}
            title="Slett seminaret"
            onClick={() => setAsking(true)}
          >
            <Icon name="slett" small />
          </button>
        )}
        <Icon name="chev" small />
      </span>
    </div>
  );
}

function SeminarListPage() {
  useTitle('Seminar');
  const slot = useFormSlot('seminar');
  const list = useQuery({
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const [creating, setCreating] = useState(false);
  useAskedFor(() => setCreating(true));
  useListPosition(!!list.data);
  const seminars = Array.isArray(list.data?.seminars) ? list.data.seminars : [];
  const groups = (
    [
      ['Planlagde', seminars.filter((s) => s.status === 'planned')],
      ['Gjennomførte', seminars.filter((s) => s.status !== 'planned')],
    ] as const
  ).filter(([, rows]) => rows.length > 0);
  return (
    <>
      <div className="sidetittel">
        <h1>Seminar</h1>
        {!creating && (
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="pluss" small />
            {slot.has() ? 'Hald fram med seminaret' : 'Nytt seminar'}
          </button>
        )}
      </div>
      {creating && (
        <section className="kort sem-nytt">
          <div className="kort-hovud">
            <h2>Nytt seminar</h2>
          </div>
          <div className="kort-innhald">
            <SeminarForm
              initial={emptyDraft()}
              onCancel={() => setCreating(false)}
              onSaved={(id) => {
                setCreating(false);
                go(null, `/admin/seminars/${id}`);
              }}
            />
          </div>
        </section>
      )}
      <ErrorMessage error={list.error} />
      {list.isPending && <p role="status">Hentar seminara …</p>}
      {list.isSuccess && seminars.length === 0 && !creating && (
        <div className="kort tomt">
          <Icon name="folk" />
          <h2>Ingen seminar enno</h2>
          <p>Lag eit seminar, så får du påmelding, invitasjon og live-spørsmål på same stad.</p>
        </div>
      )}
      {groups.map(([title, rows]) => (
        <section key={title} className="idag-gruppe" aria-label={title}>
          <h2>
            {title} <span className="tal">{rows.length}</span>
          </h2>
          <ul className="kort ting-kort sem-liste">
            {rows.map((s) => (
              <li key={s.id}>
                <SeminarRow s={s} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list.data && <Contacts count={list.data.contacts_to_review ?? 0} />}
    </>
  );
}

export function SeminarPage({ id }: { id?: string | undefined }) {
  return id ? <SeminarView key={id} id={id} /> : <SeminarListPage />;
}
