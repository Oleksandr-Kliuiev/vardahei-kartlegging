// «Funn» on the client page (2.34): the one list as the API gives it, and the two things done with a finding —
// in the client report or not, and into the report and the plan with a measure somebody has read.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { innsiktKey, type InsightRound } from './innsikt-models.js';
import type { Counts } from './samtale-models.js';
import type { Level } from './sprak.js';

export type RowKind = 'finding' | 'interview' | 'tech' | 'document' | 'manual' | 'theme';
export interface FindingRow {
  /** `<kind>:<source>`: the same fact is the same row, also after a change. */
  key: string;
  kind: RowKind;
  /** Null for the words of a document, which are marked in the document. */
  ref: Record<string, unknown> | null;
  level: Level;
  opportunity: boolean;
  title: string;
  /** What a measure starts from; empty when somebody has to write it. */
  advice: string;
  /** What the client reads under it (2.41); empty when there are no words, or somebody has written some. */
  why: string;
  /** To Vardahei: how it is done. */
  note: string;
  place: string;
  detail: string;
  source: { id: string | null; name: string; day: string | null };
  highlight: string | null;
  in_report: boolean;
  plan: { id: string; status: string } | null;
  /** The rule of a survey finding: its follow-up at a seminar is kept by it. */
  rule?: string;
  /** What somebody wrote for it in the report; null: nothing would be lost with it. */
  saved: { version: string; fields: string } | null;
  /** It was in a report that is ended: what was written for it is kept there. */
  ended?: boolean;
  /** Of an earlier round or conversation: it is on the list because it is in the report. */
  older?: boolean;
  /** The day a measure made now is due. */
  due_on: string;
  score?: { zone: number; mean: number; critical: number | null };
}
export type FindingRound = Pick<
  InsightRound,
  'id' | 'name' | 'closed' | 'respondents' | 'zone' | 'change'
> & { hidden_themes: number; hidden_groups: { id: string; label: string }[] };
export interface Findings {
  client: { id: string; name: string };
  k: number;
  /** The rounds the survey findings are of: the latest of each survey, newest first. */
  rounds: FindingRound[];
  /** The round that says how the client stands as a whole: the one with the broadest score (2.44). */
  assessed?: string | null;
  round_pending: { name: string; open: boolean } | null;
  interview: { id: string; held_on: string | null; round: string; counts: Counts } | null;
  interview_pending: { name: string } | null;
  documents: number;
  /** The client report in short (2.41); `settled`: it stands as it was saved or sent. */
  report: {
    number: number;
    included: number;
    versions: number;
    settled: { at: string; sent: boolean } | null;
  };
  rows: FindingRow[];
}

const url = (client: string) => `/api/admin/clients/${client}/findings`;
/** Under the client's key, so every change to its report, reviews or plan reads the list again. */
export const useFindings = (client: string, round: string | null = null) =>
  useQuery({
    queryKey: [...innsiktKey(client), 'funn', round],
    queryFn: () => api<Findings>(url(client) + (round ? `?round=${round}` : '')),
    placeholderData: keepPreviousData,
  });

export const setInReport = (client: string, row: FindingRow, on: boolean) =>
  mutate<{ on: boolean }>(
    `${url(client)}/report`,
    'PUT',
    row.highlight
      ? { on, highlight: row.highlight }
      : { on: true, mark: { kind: row.kind, ref: row.ref } },
  );
export const takeOn = (client: string, items: readonly { row: FindingRow; text: string }[]) =>
  mutate<{ added: number; unread: number; asked: number }>(`${url(client)}/measures`, 'POST', {
    items: items.map(({ row, text }) => ({
      ...(row.highlight
        ? { highlight: row.highlight }
        : { mark: { kind: row.kind, ref: row.ref } }),
      // As this screen showed them: the server refuses when one of them has changed since.
      title: row.title,
      level: row.level,
      advice: row.advice,
      why: row.why,
      text,
    })),
  });

/** Where something was found, in the words of the filters. */
export const KJELDE: Record<Exclude<RowKind, 'theme'>, string> = {
  finding: 'Undersøking',
  tech: 'Teknisk',
  interview: 'Samtale',
  document: 'Dokument',
  manual: 'Eige punkt',
};
export const DONE = 'done';
/** What waits for somebody to decide: neither in the report nor in the plan. */
export const isOpen = (r: FindingRow) => !r.in_report && !r.plan;
/** How many findings ask for a decision: those that must be followed up; and all of them while nobody has
 * chosen anything. What is less serious may be left without the client waiting on it for ever. */
export function asking(rows: readonly FindingRow[], finished = false): number {
  const { main } = parts(rows, finished);
  const must = main.filter((r) => r.level === 'kritisk' && isOpen(r)).length;
  return must || (main.every(isOpen) ? main.length : 0);
}

/** The list in its parts: what is to be put right, what was put right, and what is in order — with the themes of
 * the survey, which say how it stands and not what was found. `past`: what a finished report (2.41) was about and
 * has been measured again since; while the report is being changed it stands among the rest. */
export function parts(rows: readonly FindingRow[], finished = false) {
  const main: FindingRow[] = [],
    done: FindingRow[] = [],
    good: FindingRow[] = [],
    past: FindingRow[] = [];
  for (const r of rows)
    (finished && r.older
      ? past
      : r.kind === 'theme' || r.level === 'ok'
        ? good
        : r.plan?.status === DONE
          ? done
          : main
    ).push(r);
  return { main, done, good, past };
}

/** The page of the source, for «kvar kjem dette frå». */
export function sourcePage(r: Pick<FindingRow, 'kind' | 'source'>, client: string): string | null {
  const id = r.source.id;
  if (!id) return null;
  if (r.kind === 'finding' || r.kind === 'theme') return `/admin/rounds/${id}/resultat`;
  if (r.kind === 'interview') return `/admin/samtalar/${id}/oppsummering`;
  if (r.kind === 'tech') return `/admin/clients/${client}/teknisk?gjennomgang=${id}`;
  return `/admin/clients/${client}/dokument?fil=${id}`;
}
