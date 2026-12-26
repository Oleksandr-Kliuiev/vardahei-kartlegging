import { type ReactNode, useState } from 'react';
import { follow } from './nav.js';
import { klokke, shortDate } from './norsk.js';
import { SECTIONS, type Report, type ReportParts } from './rapport-models.js';
import './rapport-historikk.css';

const fields: readonly [keyof ReportParts, string][] = [
  ['ramme', 'Tittel, dato og botnlinje'],
  ...SECTIONS.map(([k, label]) => [k, label] as [typeof k, string]),
  ['eige', 'Eigne avsnitt'],
  ['rekkje', 'Rekkjefølgja'],
];
const stamp = (at: string, by: string | null) =>
  [shortDate(at) + ' kl. ' + klokke(new Date(at)), by].filter(Boolean).join(' · ');

function Changes({ before, after }: { before: ReportParts; after: ReportParts }) {
  const changed = fields.filter(([k]) => (before[k] ?? null) !== (after[k] ?? null));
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

export function Historikk({
  client,
  report,
  pending,
  children,
}: {
  client: string;
  report: Report['report'];
  pending: boolean;
  /** «Start ny rapport», when the report itself does not say it. */
  children?: ReactNode;
}) {
  const [left, setLeft] = useState<number>();
  const [right, setRight] = useState<number>(-1);
  const history = report.history ?? [];
  const known = history.filter((v) => v.version > 0 && v.parts);
  const latest = history[0];
  if (!latest) return null;
  const open = (v: number) => `/admin/clients/${client}/rapport?versjon=${v}`;
  /** Several reports: each version says which it belongs to. */
  const many = report.number > 1;
  const before =
    known.find((v) => v.version === left) ?? known[report.version && known.length > 1 ? 1 : 0];
  const after = known.find((v) => v.version === right);
  const current = after?.parts ?? report.parts;
  return (
    <details className="kort rapport-historikk">
      <summary>PDF-historikk ({history.length})</summary>
      <p className="muted">
        Varde tek vare på innhaldet når du stadfestar at du har lagra PDF-en. Du kan opne rapportane
        kunden har fått, og lagre dei på nytt.
      </p>
      {children}
      {!pending && !report.version && latest.number === report.number && (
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
              <Changes before={before.parts!} after={current} />
            )}
          </div>
        </fieldset>
      )}
      <ol>
        {history.map((v) => (
          <li key={v.version}>
            <strong>
              {v.version ? 'Versjon ' + v.version : 'Tidlegare PDF'}
              {many && ` · rapport ${v.number}`}
            </strong>
            <span>{stamp(v.at, v.by)}</span>
            <span className={v.sent ? 'chip ok' : 'chip'}>
              {v.sent ? 'Sendt ' + stamp(v.sent.at, v.sent.by) : 'Ikkje merkt som sendt'}
            </span>
            {v.kept && (
              <a href={open(v.version)} onClick={(e) => follow(e, open(v.version))}>
                Opne<span className="sr-only"> versjon {v.version}</span>
              </a>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
