import { Icon } from './icons.js';
import { HandoverForm } from './handover-form.js';
import { useState } from 'react';
import { useRounds, useClients } from './queries.js';

export function ExportPage() {
  const rounds = useRounds(),
    clients = useClients();
  const [round, setRound] = useState(''),
    [client, setClient] = useState('');
  const q = new URLSearchParams({ round, ...(client ? { client } : {}) }).toString();
  const closed = ['closed', 'archived'].includes(
    rounds.data?.find((r) => r.id === round)?.status ?? '',
  );
  return (
    <section className="del smal">
      <h2>Last ned data</h2>
      <p>Samla tal til kunden, svarrader til Vardahei IT.</p>
      <div className="eksport-val">
        <label>
          Runde{' '}
          <select aria-label="Runde" value={round} onChange={(e) => setRound(e.target.value)}>
            <option value="">Vel runde</option>
            {rounds.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kunde{' '}
          <select aria-label="Kunde" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Alle</option>
            {clients.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {round && (
        <div className="handlingar">
          {client && (
            <a className="knapp" href={'/api/admin/exports/client.csv?' + q}>
              <Icon name="ned" /> Samla CSV til kunden
            </a>
          )}
          <a className="knapp" href={'/api/admin/exports/rows.csv?' + q}>
            <Icon name="ned" /> Svarrader (CSV)
          </a>
          <a
            className="knapp"
            href={'/api/admin/exports/analyse.csv?round=' + round}
            title="Same oppsett som Excel-arket «Master_Analyse» frå runde 1"
          >
            <Icon name="ned" /> Analysefil (CSV)
          </a>
          <a className="knapp" href={'/api/admin/exports/analyse-personar.csv?round=' + round}>
            <Icon name="ned" /> Svar per tilsett (CSV)
          </a>
        </div>
      )}
      {round && closed && (
        <div className="arkiv">
          <a className="knapp" href={'/api/admin/exports/archive.json?round=' + round} download>
            <Icon name="ned" /> Last ned arkiv
          </a>
          <p className="under">
            Arkivet har dei publiserte samla tala for heile runden, med definisjonane bak dei. Ingen
            svar, initialar eller fritekst. Det kan lesast inn att i ein tom database.
          </p>
        </div>
      )}
      {client && <HandoverForm key={client} client={client} />}
    </section>
  );
}
