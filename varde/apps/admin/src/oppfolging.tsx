// How a survey finding is followed up beside the plan (2.17, 3.1): open, taken up at a seminar (with a link to
// it) or done. The status lives beside the saved finding of a closed round, and every change is in the log.
// «Funn» on the client page is the one place to change it (2.34); the actions chosen in conversations (2.22b,
// kunde-samtale-tiltak.tsx) use the same control.
import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { follow } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage } from './queries.js';
import type { Seminar } from './seminar-models.js';
import { useToast } from './shell.js';

export interface FindingFollowUp {
  /** The saved finding a new status goes to. */
  id: string;
  round: string;
  rule_key: string;
  status: 'open' | 'in_seminar' | 'closed';
  seminar: { id: string; topic: string; starts_at: string } | null;
  changed_by: string | null;
  changed_at: string | null;
  /** Not in the round's current release any more, but still followed up from an older one; the
   * rule's text, null for a computed rule. */
  dropped?: { text: string | null };
}

export const FOLLOW_UP: Record<string, readonly [string, string]> = {
  open: ['Open', 'chip'],
  in_seminar: ['I seminar', 'chip accent'],
  closed: ['Ferdig', 'chip ok'],
};
/** What the status control reads of a row: a finding, or an action chosen in a conversation (2.22b). */
export type FollowUp = Pick<FindingFollowUp, 'status' | 'seminar' | 'changed_by' | 'changed_at'>;

/** The value of the choice: `open`, `closed` or `seminar:<id>`. */
const choiceOf = (row: FollowUp) =>
  row.status === 'in_seminar' && row.seminar ? `seminar:${row.seminar.id}` : row.status;

/** The body of `PUT /api/admin/findings/:id/status`; a done finding keeps its seminar. */
export function statusBody(choice: string, row: FollowUp) {
  if (choice.startsWith('seminar:')) return { status: 'in_seminar', seminar: choice.slice(8) };
  if (choice === 'closed')
    return row.seminar ? { status: 'closed', seminar: row.seminar.id } : { status: 'closed' };
  return { status: 'open' };
}

/** The status of a finding and its editor. `to` and `noun` let an action of a conversation (2.22b)
 * use the same control: where the status goes, and what it is called in the labels. */
export function Oppfolging({
  row,
  text,
  seminars,
  to,
  noun = 'funnet',
  calm = false,
}: {
  row: FollowUp & { id?: string };
  text: string;
  seminars: Seminar[];
  to?: string;
  noun?: string;
  /** On a list where most are open: an open one says nothing and only offers the seminar. */
  calm?: boolean;
}) {
  const still = calm && row.status === 'open' && !row.seminar;
  const queries = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(choiceOf(row));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [label, chip] = FOLLOW_UP[row.status] ?? FOLLOW_UP.open!;
  // Focus goes to the choice when the editor opens and back to «Endre status» when it closes, so a
  // keyboard or screen reader user is never left on the page body.
  const opener = useRef<HTMLButtonElement>(null),
    field = useRef<HTMLSelectElement>(null),
    back = useRef(false);
  useEffect(() => {
    if (editing) field.current?.focus();
    else if (back.current) {
      back.current = false;
      opener.current?.focus();
    }
  }, [editing]);
  const close = () => {
    back.current = true;
    setEditing(false);
  };
  // The client's seminars, and the one the finding is taken up at even if the client left it.
  const options = [
    ...seminars.map((s) => ({ id: s.id, topic: s.topic_nn, starts_at: s.starts_at })),
    ...(row.seminar && !seminars.some((s) => s.id === row.seminar!.id) ? [row.seminar] : []),
  ];
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await mutate(to ?? `/api/admin/findings/${row.id}/status`, 'PUT', statusBody(choice, row));
      await queries.invalidateQueries({ queryKey: ['seminars'] });
      close();
      toast(`Status for ${noun} er lagra.`);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Noko gjekk gale.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="oppfolging">
      <span className="oppfolging-status">
        {!still && <span className={chip}>{label}</span>}
        {row.seminar && (
          <a
            href={`/admin/seminars/${row.seminar.id}`}
            onClick={(e) => follow(e, `/admin/seminars/${row.seminar!.id}`)}
          >
            {row.seminar.topic} · {shortDate(row.seminar.starts_at)}
          </a>
        )}
        {!still && row.changed_by && row.changed_at && (
          <small>
            Endra av {row.changed_by} {shortDate(row.changed_at)}
          </small>
        )}
        {!editing && (
          <button
            ref={opener}
            type="button"
            // The status beside it is a chip with an edge; a ghost here would be the only thing on
            // the row that can be pressed and the only one that looks like text.
            className={still ? 'linkbtn' : 'btn sm'}
            aria-label={`${still ? 'Seminar' : 'Endre status'} for ${noun}: ${text}`}
            onClick={() => {
              setChoice(choiceOf(row));
              setEditing(true);
            }}
          >
            {still ? 'Ta opp på seminar' : 'Endre status'}
          </button>
        )}
      </span>
      {editing && (
        <span
          className="oppfolging-endre"
          role="group"
          aria-label={`Ny status for ${noun}: ${text}`}
        >
          <select
            ref={field}
            aria-label={`Status for ${noun}: ${text}`}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="open">Open</option>
            {options.map((s) => (
              <option key={s.id} value={`seminar:${s.id}`}>
                I seminar: {s.topic} ({shortDate(s.starts_at)})
              </option>
            ))}
            <option value="closed">Ferdig</option>
          </select>
          <button
            type="button"
            className="btn sm primary"
            disabled={busy || choice === choiceOf(row)}
            onClick={() => void save()}
          >
            Lagre
          </button>
          <button type="button" className="btn sm" onClick={close}>
            Avbryt
          </button>
          {options.length === 0 && (
            <small>Kunden er ikkje med på noko seminar. Lag seminaret under «Seminar» først.</small>
          )}
        </span>
      )}
      <ErrorMessage error={error} />
    </div>
  );
}

/** Findings that a new release of the round no longer has, but that an older one put into a
 * seminar: their status can still change here, so «I seminar» can end. */
export function Utfalne({ rows, seminars }: { rows: FindingFollowUp[]; seminars: Seminar[] }) {
  return (
    <div className="kunde-funn-utfalne">
      <h3>Ikkje lenger med i resultatet</h3>
      <p className="forklaring">
        Ei ny utgåve av resultatet har ikkje desse funna lenger, men dei har framleis ein status.
      </p>
      <ul>
        {rows.map((r) => {
          const text = r.dropped?.text ?? 'Funn rekna ut frå tala i runden';
          return (
            <li key={r.id}>
              <p>{text}</p>
              <Oppfolging row={r} text={text} seminars={seminars} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The follow-up of every saved finding of the client, by the finding. `release` changes when a round is
 * released again, so the statuses follow a new release and not every new read. */
export const useFollowUp = (client: string, release: string) =>
  useQuery({
    queryKey: ['seminars', 'finding-status', client, release],
    queryFn: () => api<{ rows: FindingFollowUp[] }>(`/api/admin/clients/${client}/finding-status`),
    placeholderData: keepPreviousData,
  });
