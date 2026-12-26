// «Kva som kjem» on «I dag» (2.35; measures, meetings and seminars since 2.36, when «Tiltak» left the menu):
// everything that is agreed with the clients, by month, and planning for many at once. What is due already has its
// button under «Ventar på deg».
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { Icon, type IconName } from './icons.js';
import { follow, useAskedFor } from './nav.js';
import { type Coming, every, KIND, MONTHS, STATE, useComing } from './opplegg-models.js';
import { LeggTilOpplegg } from './opplegg-skjema.js';
import { ErrorMessage, useClients } from './queries.js';
import type { Seminar, SeminarList } from './seminar-models.js';
import { useToast } from './shell.js';
import { kortDag } from './norsk.js';
import { type PlanOverview, plural, usePlans, who } from './tiltak-models.js';

/** One line: what comes, for whom, and the page it belongs to. */
export interface Kjem {
  key: string;
  /** The day; null for a measure nobody has set a day for. */
  next: string | null;
  icon: IconName;
  who: string;
  title: string;
  text: string;
  to: string;
  late: boolean;
}

/** «Desember», «Januar 2027»: the months in the order they come; what is late stands with the first, and what has
 * no day last. */
export function byMonth<T extends { next: string | null }>(list: readonly T[], now = new Date()) {
  const groups = new Map<string, T[]>();
  const here = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (const a of list) {
    const own = a.next?.slice(0, 7) ?? '';
    const month = own && own < here ? here : own;
    groups.set(month, [...(groups.get(month) ?? []), a]);
  }
  return [...groups]
    .sort(([a], [b]) => (a || '9').localeCompare(b || '9'))
    .map(([month, rows]) => {
      const [year = '', m = '1'] = month.split('-');
      const word = MONTHS[Number(m) - 1]!;
      return {
        month: month || 'utan',
        name: !month
          ? 'Utan frist'
          : `${word[0]!.toUpperCase()}${word.slice(1)}${year === String(now.getFullYear()) ? '' : ` ${year}`}`,
        rows,
      };
    });
}

const planned = (list: readonly Coming[]): Kjem[] =>
  list
    .filter((a) => a.next)
    .map((a) => ({
      key: a.id,
      next: a.next,
      icon: KIND[a.kind].icon,
      who: a.client.name,
      title: a.title,
      text: `${kortDag(a.next)} · ${every(a.every_months).toLowerCase()}`,
      to: `/admin/clients/${a.client.id}`,
      late: a.state === 'late',
    }));

/** The measures of the plans, one line per client and month: a plan has more of them than a list can carry. */
export function measures(data: PlanOverview): Kjem[] {
  return data.clients.flatMap((c) => {
    const to = `/admin/clients/${c.id}/tiltaksplan`;
    const groups = new Map<string, typeof c.pending>();
    for (const a of c.pending) {
      const key = !a.due_on ? 'utan' : a.due_on < data.today ? 'sein' : a.due_on.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), a]);
    }
    const lines = [...groups].map(([key, list]): Kjem => {
      const first = list.reduce((x, y) => ((y.due_on ?? '') < (x.due_on ?? '') ? y : x));
      const one = list.length === 1;
      return {
        key: `tiltak-${c.id}-${key}`,
        next: first.due_on,
        icon: 'tiltak',
        who: c.name,
        title: one ? first.title : plural(list.length, 'tiltak', 'tiltak'),
        text: [
          first.due_on && `${one ? '' : 'Først '}${kortDag(first.due_on)}`,
          one ? who(first) : first.title,
        ]
          .filter(Boolean)
          .join(' · '),
        to,
        late: key === 'sein',
      };
    });
    const day = c.next_review_on;
    return day
      ? [
          ...lines,
          {
            key: `mote-${c.id}`,
            next: day,
            icon: 'kalender',
            who: c.name,
            title: 'Statusmøte',
            text: kortDag(day),
            to,
            late: day < data.today,
          },
        ]
      : lines;
  });
}

const courses = (list: readonly Seminar[]): Kjem[] =>
  list
    .filter((s) => s.status === 'planned')
    .map((s) => ({
      key: s.id,
      next: s.starts_at.slice(0, 10),
      icon: 'folk',
      who: 'Seminar',
      title: s.topic_nn,
      text: `${kortDag(s.starts_at)} · ${plural(s.clients.length, 'kunde', 'kundar')}`,
      to: `/admin/seminars/${s.id}`,
      late: false,
    }));

export function KvaKjem() {
  const coming = useComing();
  const plans = usePlans();
  const seminars = useQuery({
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const clients = useClients();
  const queries = useQueryClient();
  const toast = useToast();
  const [planning, setPlanning] = useState(false);
  // «Noko planlagt» in «Nytt», when no client is on the screen.
  useAskedFor(() => setPlanning(true));
  const sources = [coming, plans, seminars];
  const waiting = sources.some((s) => s.isPending);
  const list = [
    ...planned(Array.isArray(coming.data) ? coming.data : []),
    ...(Array.isArray(plans.data?.clients) ? measures(plans.data) : []),
    ...courses(Array.isArray(seminars.data?.seminars) ? seminars.data.seminars : []),
  ].sort(
    (a, b) => (a.next ?? '9').localeCompare(b.next ?? '9') || a.who.localeCompare(b.who, 'nb'),
  );
  const active = (clients.data ?? []).filter((c) => c.archived_at === null);
  return (
    <>
      <ErrorMessage error={sources.find((s) => s.error)?.error ?? null} />
      {waiting && <p role="status">Hentar det som er planlagt …</p>}
      {!waiting && !list.length && sources.every((s) => s.isSuccess) && (
        <p className="kort tom">
          Ingenting er planlagt. Legg til ei fast undersøking, ein gjennomgang eller noko anna, for
          éin eller fleire kundar.
        </p>
      )}
      {!waiting &&
        byMonth(list).map((g) => (
          <section key={g.month} className="idag-gruppe" aria-labelledby={`mnd-${g.month}`}>
            <h2 id={`mnd-${g.month}`}>
              {g.name} <span className="tal">{g.rows.length}</span>
            </h2>
            <ul className="kort ting-kort">
              {g.rows.map((a) => (
                <li key={a.key}>
                  <div className="ting">
                    <span className={a.late ? 'ting-ikon sein' : 'ting-ikon'} aria-hidden="true">
                      <Icon name={a.icon} small />
                    </span>
                    <a className="ting-tekst" href={a.to} onClick={(e) => follow(e, a.to)}>
                      <b>
                        {a.who} <span className="ting-skilje">·</span> {a.title}
                      </b>
                      <small>{a.text}</small>
                    </a>
                    {a.late && <span className={STATE.late[0]}>{STATE.late[1]}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      <p className="idag-planlegg">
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
