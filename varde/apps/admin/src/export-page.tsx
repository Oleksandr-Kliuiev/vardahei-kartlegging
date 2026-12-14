import { mayLeave } from './nav.js';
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
  const company = clients.data?.find((c) => c.id === client)?.name;
  const selected = rounds.data?.find((r) => r.id === round);
  const roundName = selected?.name;
  const member = selected?.round_clients.some((c) => c.client_id === client);
  const closed = ['closed', 'archived'].includes(selected?.status ?? '');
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
          <select
            aria-label="Kunde"
            value={client}
            onChange={(e) => {
              if (mayLeave()) setClient(e.target.value);
            }}
          >
            <option value="">Alle</option>
            {clients.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {roundName && (
        <div className="eksport-grupper">
          {company && !member && (
            <p className="under" role="status">
              {company} er ikkje med i «{roundName}». Vel ein annan kunde eller runde for å laste
              ned kundedata.
            </p>
          )}
          {company && member && (
            <section aria-labelledby="eksport-kunde">
              <h3 id="eksport-kunde">Til kunden · {company}</h3>
              <p className="under">{roundName} · Berre samla tal for denne kunden.</p>
              <a
                className="knapp"
                href={'/api/admin/exports/client.csv?' + q}
                aria-describedby="eksport-kunde"
              >
                <Icon name="ned" /> Samla CSV til kunden
              </a>
            </section>
          )}
          {company && member && (
            <section aria-labelledby="eksport-internt">
              <h3 id="eksport-internt">Internt · {company}</h3>
              <p className="under">Svar frå denne kunden i «{roundName}». Berre for Vardahei IT.</p>
              <a
                className="knapp"
                href={'/api/admin/exports/rows.csv?' + q}
                aria-describedby="eksport-internt"
              >
                <Icon name="ned" /> Svarrader (CSV)
              </a>
            </section>
          )}
          <section aria-labelledby="eksport-alle">
            <h3 id="eksport-alle">Internt · heile runden</h3>
            <p className="under">
              Alle kundane i «{roundName}», uavhengig av kundevalet. Berre for Vardahei IT.
            </p>
            <div className="handlingar">
              {!client && (
                <a
                  className="knapp"
                  href={'/api/admin/exports/rows.csv?' + q}
                  aria-describedby="eksport-alle"
                >
                  <Icon name="ned" /> Svarrader (CSV)
                </a>
              )}
              <a
                className="knapp"
                href={'/api/admin/exports/analyse.csv?round=' + round}
                aria-describedby="eksport-alle"
                title="Same oppsett som Excel-arket «Master_Analyse» frå runde 1"
              >
                <Icon name="ned" /> Analysefil (CSV)
              </a>
              <a
                className="knapp"
                href={'/api/admin/exports/analyse-personar.csv?round=' + round}
                aria-describedby="eksport-alle"
              >
                <Icon name="ned" /> Svar per tilsett (CSV)
              </a>
            </div>
          </section>
        </div>
      )}
      {round && closed && (
        <div className="arkiv">
          <h3>Arkiv · {roundName}</h3>
          <a className="knapp" href={'/api/admin/exports/archive.json?round=' + round} download>
            <Icon name="ned" /> Last ned arkiv
          </a>
          <p className="under">
            Arkivet har dei publiserte samla tala for heile runden, med definisjonane bak dei. Ingen
            svar, initialar eller fritekst. Det kan lesast inn att i ein tom database.
          </p>
        </div>
      )}
      {company && <HandoverForm key={client} client={client} company={company} />}
    </section>
  );
}
