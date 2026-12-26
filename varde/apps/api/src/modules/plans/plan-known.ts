// Which measure a finding already has (2.34), by what it is about and never by the words of the advice: the
// rule of a survey finding, the question of a guide, the finding and place of a technical review. The same
// thing found in a new round, or in a round released again, is not a second measure; two findings with the same
// advice are two. A measure that was done before the thing was found again does not count: it has come back.
import type { Prisma } from '@prisma/client';
import type { ReportSources, Resolved } from '../insight/report-sources.js';
import type { Reader } from '../insight/report-store.js';
import { type PlanStatus, PENDING } from './plan-input.js';
import { type Matched, plannedFindings } from './plan-match.js';
import { dayOf } from './tech-input.js';

export interface Measured {
  id: string;
  status: string;
}
export interface About {
  highlight: string | null;
  /** What `ReportSources.subjects` says it is about; null for the words of a document. */
  subject: string | null;
  title: string;
  /** The day it was found. */
  day: string | null;
}
/** The day the source of a highlight is of: a round closed, a conversation held. */
export async function foundOn(reader: Reader, s: Resolved): Promise<string | null> {
  if (s.kind === 'interview') return s.talk.held_on;
  if ((s.kind === 'finding' || s.kind === 'theme') && s.round)
    return (await reader.block(s.round))?.closed ?? null;
  return null;
}
const words = (t: string) =>
  t
    .toLocaleLowerCase('nb')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export async function knownMeasures(
  db: Prisma.TransactionClient,
  sources: ReportSources,
  client: string,
) {
  const { measure } = await plannedFindings(db, client);
  const actions = await db.planAction.findMany({
    where: { client_id: client, finding_id: null },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      status: true,
      done_on: true,
      reason: true,
      highlight: { select: { id: true, kind: true, ref: true } },
    },
  });
  type Action = (typeof actions)[number];
  const subjects = await sources.subjects(
    client,
    actions.flatMap((a) => (a.highlight ? [a.highlight] : [])),
  );
  const waits = (a: Action) => PENDING.includes(a.status as PlanStatus);
  const byHighlight = new Map<string, Action>();
  const bySubject = new Map<string, Action>();
  // Its highlight is gone, or it was written by hand: what it says it is for is all there is.
  const byReason = new Map<string, Action>();
  const keep = (map: Map<string, Action>, key: string, a: Action) => {
    const before = map.get(key);
    if (!before || waits(a) || !waits(before)) map.set(key, a);
  };
  for (const a of actions) {
    if (a.highlight) {
      byHighlight.set(a.highlight.id, a);
      const subject = subjects.get(a.highlight.id);
      if (subject) keep(bySubject, subject, a);
    } else if (words(a.reason)) keep(byReason, words(a.reason), a);
  }
  const said = (a: Action | undefined | null): Measured | null =>
    a ? { id: a.id, status: a.status } : null;
  return {
    /** Of a finding of a technical review. */
    tech: (f: Matched, held_on: Date | null): Measured | null => {
      const a = measure(f, held_on);
      return a && { id: a.id, status: a.status };
    },
    /** Of anything else. */
    of: ({ highlight, subject, title, day }: About): Measured | null => {
      const own = highlight ? byHighlight.get(highlight) : undefined;
      if (own) return said(own);
      const same = (subject && bySubject.get(subject)) || byReason.get(words(title));
      if (!same) return null;
      const done = same.status === 'done' ? dayOf(same.done_on) : null;
      return done && day && done < day.slice(0, 10) ? null : said(same);
    },
  };
}
