// «Funn» on the client page (2.34): everything that was found at a client in one list — survey findings,
// rated questions of a conversation, findings of technical reviews and marked words of documents — each with
// its level in the same three steps, the advice a measure starts from, and whether it is in the client report
// and in the action plan. Pure: the service reads, this puts together.
import type { Level } from '../insight/insight-input.js';

export type RowKind = 'finding' | 'interview' | 'tech' | 'document' | 'manual' | 'theme';
export interface RowPlan {
  id: string;
  status: string;
}
export interface FindingRow {
  /** `<kind>:<source>`, the canonical key of a highlight: the same fact is one row. */
  key: string;
  kind: RowKind;
  /** What the server needs to mark it; null for a document's words, which are marked in the document. */
  ref: Record<string, unknown> | null;
  level: Level;
  /** An opportunity is no risk (2.28). */
  opportunity: boolean;
  title: string;
  /** What to do about it, in the words the portal has; empty when somebody has to write it. */
  advice: string;
  /** What the client reads under it (2.41); empty when there are no words, or somebody has written some. */
  why: string;
  /** To Vardahei: how it is done. Never the client's. */
  note: string;
  place: string;
  /** More of what was found: the question of a conversation, the details of a review. */
  detail: string;
  source: { id: string | null; name: string; day: string | null };
  /** Its highlight, made or not; and whether it is ticked in the report. */
  highlight: string | null;
  in_report: boolean;
  plan: RowPlan | null;
  /** The rule of a survey finding: its follow-up at a seminar is kept by it, through every release. */
  rule?: string;
  /** What somebody wrote for it in the report, which goes when the highlight is deleted; null: nothing. */
  saved: { version: string; fields: string } | null;
  /** It was in a report that is ended (2.41): what was written for it is kept there. */
  ended?: boolean;
  /** Of an earlier round or conversation than the one the list is of: it is here because it is in the report. */
  older?: boolean;
  /** A theme of the survey: the released numbers. */
  score?: { zone: number; mean: number; critical: number | null };
}

/** What is known of a highlight and its item in the report. */
export interface Marked {
  id: string;
  kind: string;
  source: string;
  level: Level;
  /** What its source says now, when the list does not say it; null too when the source no longer gives it. */
  title: string | null;
  ref: Record<string, unknown>;
  item: { included: boolean; title: string | null; action: string; comment: string } | null;
  ended: boolean;
  /** A later round or conversation has measured the same since. */
  older: boolean;
  saved: FindingRow['saved'];
}
export type Found = Omit<FindingRow, 'highlight' | 'in_report' | 'saved' | 'ended' | 'older'>;

const RANK: Record<Level, number> = { kritisk: 0, bor: 1, ok: 2 };
const ORDER: Record<RowKind, number> = {
  finding: 0,
  tech: 1,
  interview: 2,
  document: 3,
  manual: 4,
  theme: 5,
};

/** Puts the highlights on what was found; one whose source is not among it (an older round, a document) gets a
 * row of its own, so nothing that is in the report is missing from the list. Most urgent first. */
export function findingRows(
  found: readonly Found[],
  marked: readonly Marked[],
  extra: (
    m: Marked,
  ) => Pick<Found, 'source' | 'plan' | 'advice' | 'why' | 'note' | 'place' | 'detail'>,
): FindingRow[] {
  const byKey = new Map(marked.map((m) => [`${m.kind}:${m.source}`, m]));
  const on = (m: Marked | undefined) => ({
    highlight: m?.id ?? null,
    saved: m?.ended ? null : (m?.saved ?? null),
    // The item is made when the report is first read; until then a highlight is in the report.
    in_report: !!m && !m.ended && (m.item?.included ?? true),
    ...(m?.ended ? { ended: true } : {}),
  });
  const rows: FindingRow[] = found.map((f) => {
    const m = byKey.get(f.key);
    byKey.delete(f.key);
    return {
      ...f,
      ...on(m),
      level: m?.level ?? f.level,
      title: m?.item?.title?.trim() || m?.title || f.title,
      advice: m?.item?.action.trim() || f.advice,
      why: m?.item?.comment.trim() ? '' : f.why,
    };
  });
  for (const [key, m] of byKey) {
    const { advice, why, ...rest } = extra(m);
    rows.push({
      key,
      kind: m.kind as RowKind,
      ref: m.kind === 'document' || m.kind === 'manual' ? null : m.ref,
      level: m.level,
      opportunity: false,
      title: m.item?.title?.trim() || m.title || 'Kjelda er ikkje tilgjengeleg lenger',
      advice: m.item?.action.trim() || advice,
      why: m.item?.comment.trim() ? '' : why,
      ...rest,
      ...on(m),
      ...(m.older ? { older: true } : {}),
    });
  }
  return rows
    .map((row, i) => ({ row, i }))
    .sort(
      (a, b) =>
        RANK[a.row.level] - RANK[b.row.level] || ORDER[a.row.kind] - ORDER[b.row.kind] || a.i - b.i,
    )
    .map(({ row }) => row);
}
