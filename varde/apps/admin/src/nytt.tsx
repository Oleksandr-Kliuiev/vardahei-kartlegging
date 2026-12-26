// «Nytt» (portal concept of 23.12): one place to start anything. On a client's page it is for that client;
// elsewhere what belongs to one client asks for the client next. Each choice opens the form that already
// exists, on its own page, with the client filled in.
import { useState } from 'react';
import { Icon, type IconName } from './icons.js';
import { follow } from './nav.js';
import { Panel } from './panel.js';
import { useClients } from './queries.js';

interface Slag {
  icon: IconName;
  label: string;
  /** Where it is made, for a client or without one; null: it belongs to one client, so ask for the client. */
  to: (client: string | null) => string | null;
}
const of = (path: string) => (client: string | null) =>
  client ? `/admin/clients/${client}${path}` : null;
export const SLAG: readonly Slag[] = [
  {
    icon: 'flagg',
    label: 'Undersøking',
    to: (c) => `/admin/rounds?ny=1${c ? `&kundar=${c}` : ''}`,
  },
  { icon: 'prat', label: 'Samtale', to: (c) => `/admin/samtalar?ny=1${c ? `&kundar=${c}` : ''}` },
  { icon: 'teknisk', label: 'Teknisk gjennomgang', to: of('/teknisk?ny=1') },
  { icon: 'tiltak', label: 'Tiltak', to: of('/tiltaksplan?ny=1') },
  {
    icon: 'kalender',
    label: 'Noko planlagt',
    to: (c) => (c ? `/admin/clients/${c}?ny=opplegg` : '/admin/tiltak?ny=1'),
  },
  { icon: 'mappe', label: 'Dokument', to: of('/dokument') },
  { icon: 'folk', label: 'Seminar', to: () => '/admin/seminars?ny=1' },
  { icon: 'bygg', label: 'Kunde', to: () => '/admin/clients?ny=1' },
];

/** The client whose page is on the screen, if any. */
export const clientOf = (path: string) =>
  /^\/admin\/clients\/([0-9a-f-]{36})(?:\/|$)/i.exec(path)?.[1] ?? null;

export function Nytt({ path, onClose }: { path: string; onClose: () => void }) {
  const clients = useClients();
  const [slag, setSlag] = useState<Slag | null>(null);
  const [q, setQ] = useState('');
  const open = (clients.data ?? []).filter((c) => c.archived_at === null);
  const id = clientOf(path);
  const here = id ? open.find((c) => c.id === id) : undefined;
  // The panel leaves first: a page that asks about unsaved text asks over itself, not over the panel.
  const go = (e: Parameters<typeof follow>[0], to: string) => {
    onClose();
    follow(e, to);
  };
  if (slag) {
    const word = q.trim().toLowerCase();
    const hits = open.filter((c) => c.name.toLowerCase().includes(word));
    return (
      <Panel title={`${slag.label}: vel kunde`} onClose={onClose}>
        <div className="finn-felt">
          <Icon name="sok" small />
          <input
            className="input"
            type="search"
            placeholder="Finn kunde"
            aria-label="Finn kunde"
            value={q}
            autoFocus
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {hits.length > 0 ? (
          <ul className="nytt-kundar">
            {hits.map((c) => {
              const to = slag.to(c.id)!;
              return (
                <li key={c.id}>
                  <a href={to} onClick={(e) => go(e, to)}>
                    {c.name}
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="under">{clients.data ? 'Ingen kundar med det namnet.' : 'Hentar …'}</p>
        )}
      </Panel>
    );
  }
  return (
    <Panel title="Nytt" onClose={onClose}>
      <p className="under">
        {here ? `For ${here.name}.` : 'Vel kva du vil lage. Kunden vel du etterpå.'}
      </p>
      <ul className="nytt-val">
        {SLAG.map((s) => {
          const to = s.to(here?.id ?? null);
          const body = (
            <>
              <Icon name={s.icon} />
              {s.label}
            </>
          );
          return (
            <li key={s.label}>
              {to ? (
                <a href={to} onClick={(e) => go(e, to)}>
                  {body}
                </a>
              ) : (
                <button type="button" onClick={() => setSlag(s)}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
