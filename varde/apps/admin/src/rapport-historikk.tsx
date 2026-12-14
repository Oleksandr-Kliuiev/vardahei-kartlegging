import { useState } from 'react';
import { shortDate } from './norsk.js';
import { SECTIONS, type Report, type ReportParts } from './rapport-models.js';
import './rapport-historikk.css';

const fields: readonly [keyof ReportParts, string][] = [
  ['ramme', 'Tittel, dato og språk'],
  ...SECTIONS.map(([k, label]) => [k, label] as [typeof k, string]),
];
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Oslo',
  hour: '2-digit',
  minute: '2-digit',
});
const stamp = (at: string, by: string | null) =>
  [shortDate(at) + ' kl. ' + clock.format(new Date(at)), by].filter(Boolean).join(' · ');

function Changes({ before, after }: { before: ReportParts; after: ReportParts }) {
  const changed = fields.filter(([k]) => before[k] !== after[k]);
  if (!changed.length) return <p>Ingen endringar i innhaldet.</p>;
  return (
    <ul className="versjon-skilnad">
      {changed.map(([k, name]) => (
        <li key={k}>
          <span>{name}</span>
          <strong>{before[k] == null ? 'Lagt til' : after[k] == null ? 'Teke ut' : 'Endra'}</strong>
        </li>
      ))}
    </ul>
  );
}

export function Historikk({ report, pending }: { report: Report['report']; pending: boolean }) {
  const [left, setLeft] = useState<number>();
  const [right, setRight] = useState<number>(-1);
  const history = report.history ?? [];
  const known = history.filter((v) => v.version > 0);
  const latest = history[0];
  if (!latest) return null;
  const before =
    known.find((v) => v.version === left) ?? known[report.version && known.length > 1 ? 1 : 0];
  const after = known.find((v) => v.version === right);
  const current = after?.parts ?? report.parts;
  return (
    <details className="kort rapport-historikk">
      <summary>PDF-historikk ({history.length})</summary>
      <p className="muted">
        Varde registrerer versjonen når du stadfestar at du har lagra PDF-en. Sjølve PDF-fila blir
        ikkje lagra her.
      </p>
      {!pending && !report.version && (
        <p role="status">
          {latest.version
            ? 'Rapporten har endra seg sidan førre PDF.'
            : 'Den tidlegare PDF-en kan ikkje samanliknast.'}{' '}
          Lagre ein ny PDF før du merkar rapporten som sendt.
        </p>
      )}
      {before && current && (
        <fieldset>
          <legend>Samanlikn innhald</legend>
          <div className="versjon-val">
            <label>
              Frå
              <select value={before.version} onChange={(e) => setLeft(Number(e.target.value))}>
                {known.map((v) => (
                  <option key={v.version} value={v.version}>
                    Versjon {v.version}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Til
              <select
                value={after?.version ?? -1}
                onChange={(e) => setRight(Number(e.target.value))}
              >
                <option value={-1}>Rapporten no</option>
                {known.map((v) => (
                  <option key={v.version} value={v.version}>
                    Versjon {v.version}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div aria-live="polite" aria-atomic="true">
            {pending && !after ? (
              <p>Vent til endringane er lagra.</p>
            ) : (
              <Changes before={before.parts} after={current} />
            )}
          </div>
        </fieldset>
      )}
      <ol>
        {history.map((v) => (
          <li key={v.version}>
            <strong>{v.version ? 'Versjon ' + v.version : 'Tidlegare PDF'}</strong>
            <span>{stamp(v.at, v.by)}</span>
            <span className={v.sent ? 'chip ok' : 'chip'}>
              {v.sent ? 'Sendt ' + stamp(v.sent.at, v.sent.by) : 'Ikkje merkt som sendt'}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
