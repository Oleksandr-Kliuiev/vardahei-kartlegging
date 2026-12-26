// A list of control points as text (2.30): «# Gruppe», then one point per line. Written, pasted from anywhere,
// or fetched from a list that exists; the server reads it the same way (tech-checks.ts). Used in a review and
// under «Sjekklister» in Innstillingar.
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

export interface CheckList {
  id: string;
  name: string;
  content: string;
  points: number;
  updated_by: string | null;
  version: string;
}
export interface CheckLists {
  suggested: string;
  lists: CheckList[];
}
export const useCheckLists = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: ['innsikt', 'check-lists'],
    queryFn: () => api<CheckLists>('/api/admin/check-lists'),
  });

const words = (t: string) =>
  t
    .toLocaleLowerCase('nb')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
/** A mark pasted along with a point, as the server takes it off (tech-checks.ts, `MARK`). */
const MARK = /^(?:[-*•☐□▢]\s+|\d+\)\s+|\d+\.\s+(?=\p{Lu}))/u;
/** The points of a text as the server will count them: no headings, no empty lines, none twice in a group. */
export function pointsIn(text: string) {
  const found = new Set<string>();
  let group = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#')) group = words(line);
    else if (words(line.replace(MARK, ''))) found.add(`${group}|${words(line.replace(MARK, ''))}`);
  }
  return found.size;
}

/** One list under another: a group both have is one group. The server drops a point that is there twice. */
export const joinLists = (a: string, b: string) =>
  [a.trim(), b.trim()].filter(Boolean).join('\n\n');

export function SjekklisteFelt({
  id,
  value,
  onChange,
  except,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  /** The list being edited: it is no source for itself. */
  except?: string | undefined;
}) {
  const lists = useCheckLists();
  const n = pointsIn(value);
  const sources = (lists.data?.lists ?? []).filter((l) => l.id !== except);
  return (
    <div className="tp-felt sl-felt">
      <label htmlFor={id}>Punkt, eitt per linje</label>
      <textarea
        id={id}
        rows={12}
        spellCheck
        value={value}
        placeholder={'# Nettverk\nGjestenettet er skilt frå kontoret\nAlle einingar er kjende'}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(e.target.value)}
      />
      <small id={`${id}-hint`}>
        Ei linje med «#» framfor lagar ei gruppe. Du kan lime inn frå Word og Excel.{' '}
        {n ? `${n} punkt.` : ''}
      </small>
      {lists.data && (
        <select
          aria-label="Legg til punkt frå ei liste"
          value=""
          onChange={(e) => {
            const from =
              e.target.value === 'forslag'
                ? lists.data.suggested
                : sources.find((l) => l.id === e.target.value)?.content;
            if (from) onChange(joinLists(value, from));
          }}
        >
          <option value="">Legg til punkt frå ei liste …</option>
          {sources.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.points})
            </option>
          ))}
          <option value="forslag">Forslag frå Varde ({pointsIn(lists.data.suggested)})</option>
        </select>
      )}
    </div>
  );
}
