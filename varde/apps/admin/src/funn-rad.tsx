// The rows of «Funn» (2.34): what was found, how serious it is, what to do about it and where it comes from,
// with «Rapport» and «Plan»; and the quiet rows of a theme or of what is in order, with «Rapport» only.
import type { ReactNode } from 'react';
import { type FindingRow, KJELDE, sourcePage } from './funnliste-models.js';
import { Icon } from './icons.js';
import { shortDay } from './innsikt-models.js';
import { follow } from './nav.js';
import { poeng, riskText } from './sprak.js';
import { Merke, NivaMerke, useSprak } from './sprak-val.js';

function Bryter({
  on,
  busy,
  word,
  title,
  onPress,
  locked = false,
}: {
  on: boolean;
  /** Being saved: it takes no press, and keeps the focus. */
  busy: boolean;
  word: string;
  /** What it is about, for a screen reader. */
  title: string;
  onPress: () => void;
  /** Taken care of: it says so and cannot be pressed off here. */
  locked?: boolean;
}) {
  return (
    <button
      type="button"
      className="funn-bryter"
      aria-pressed={on}
      aria-busy={busy}
      disabled={locked}
      aria-label={`${word}: ${title}`}
      onClick={() => !busy && onPress()}
    >
      {(on || !locked) && <Icon name={on ? 'hake' : 'pluss'} small />}
      {word}
    </button>
  );
}

function Kjelde({ row, client }: { row: FindingRow; client: string }) {
  const to = sourcePage(row, client);
  const day = shortDay(row.source.day);
  const name = `${row.source.name}${day ? ` · ${day}` : ''}`;
  return (
    <small>
      {row.kind !== 'theme' && `${KJELDE[row.kind]} · `}
      {to ? (
        <a href={to} onClick={(e) => follow(e, to)}>
          {name}
        </a>
      ) : (
        name
      )}
    </small>
  );
}

export interface RadHandling {
  client: string;
  busy: ReadonlySet<string>;
  onReport: (row: FindingRow) => void;
  /** For what is out of the report and can go for good. */
  onDelete: (row: FindingRow) => void;
}

/** What became of a measure that is not going to be done. */
const UTE: Record<string, string> = { dropped: 'Ikkje i planen', accepted: 'Akseptert risiko' };

/** A mark that is taken out of the report stays with what was written for it, until somebody deletes it. */
function Slett({ row, onDelete }: { row: FindingRow; onDelete: (row: FindingRow) => void }) {
  if (!row.highlight || row.in_report || row.plan || row.ended) return null;
  return (
    <button
      type="button"
      className="linkbtn"
      aria-label={`Slett: ${row.title}`}
      onClick={() => onDelete(row)}
    >
      Slett
    </button>
  );
}

export function FunnRad({
  row,
  client,
  busy,
  onReport,
  onDelete,
  chosen,
  onChoose,
  onPlan,
  children,
}: RadHandling & {
  row: FindingRow;
  chosen: boolean;
  onChoose: () => void;
  onPlan: () => void;
  /** Its follow-up at a seminar. */
  children?: ReactNode;
}) {
  const place = row.place ? ` (${row.place})` : '';
  const ute = row.plan && UTE[row.plan.status];
  return (
    <li className={chosen ? 'funn-rad vald' : 'funn-rad'}>
      <label className="funn-hak">
        <input type="checkbox" checked={chosen} onChange={onChoose} />
        <span className="sr-only">Vel {row.title}</span>
      </label>
      <div className="funn-tekst">
        {row.opportunity ? <Merke cls="mog">Moglegheit</Merke> : <NivaMerke level={row.level} />}
        <b>
          {row.title}
          {place}
        </b>
        {(row.kind === 'interview' || row.kind === 'document') && row.detail && <p>{row.detail}</p>}
        <p>{row.advice || <span className="under">Ingen tilråding enno.</span>}</p>
        <div className="funn-linje">
          <Kjelde row={row} client={client} />
          {children}
          <Slett row={row} onDelete={onDelete} />
        </div>
      </div>
      <div className="funn-brytarar" role="group" aria-label={`Ta vidare: ${row.title}`}>
        <Bryter
          on={row.in_report}
          busy={busy.has(row.key)}
          word="Rapport"
          title={row.title}
          onPress={() => onReport(row)}
        />
        <Bryter
          on={!!row.plan && !ute}
          busy={busy.has(row.key)}
          word={ute || 'Plan'}
          title={row.title}
          locked={!!row.plan}
          onPress={onPlan}
        />
      </div>
    </li>
  );
}

/** A theme with its number, or something that is in order. */
export function RolegRad({
  row,
  client,
  busy,
  onReport,
  onDelete,
}: RadHandling & { row: FindingRow }) {
  const s = useSprak();
  const score = row.score;
  return (
    <li className="funn-rad roleg">
      <div className="funn-tekst">
        {score ? (
          <Merke cls={s.soneKlasse(score.zone)}>{s.sone(score.zone)}</Merke>
        ) : (
          <NivaMerke level={row.level} />
        )}
        <b>{row.title}</b>
        {score ? (
          <small>{s.poeng ? `${poeng(score.mean)} av 100` : riskText(score.critical)}</small>
        ) : (
          <Kjelde row={row} client={client} />
        )}
        <Slett row={row} onDelete={onDelete} />
      </div>
      <div className="funn-brytarar">
        <Bryter
          on={row.in_report}
          busy={busy.has(row.key)}
          word="Rapport"
          title={row.title}
          onPress={() => onReport(row)}
        />
      </div>
    </li>
  );
}
