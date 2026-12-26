// The same finding in two reviews is one measure (2.31). A second review of a client finds again what is not
// fixed yet; without this it would go into the plan once more. A finding is in the plan when it, or one that
// says the same about the same place with the same advice, already has a measure — unless that measure was
// done before the day of the review: then it has come back, and it is offered again.
import type { Prisma } from '@prisma/client';
import { headline } from './tech-import.js';

type Db = Pick<Prisma.TransactionClient, 'planAction'>;
export interface Matched {
  id: string;
  kind: string;
  title: string;
  place: string;
  advice: string;
}
/** The one line of a measure made from an advice. */
export const measureTitle = (advice: string) => headline(advice, 190);
/** Why: the finding and where. «Windows 10» on two PCs is two findings. */
export const findingReason = (f: Omit<Matched, 'id' | 'advice'>) =>
  f.kind === 'steg' ? '' : f.place ? `${f.title} (${f.place})` : f.title;

const key = (measure: string, reason: string) =>
  `${measure}|${reason}`
    .toLocaleLowerCase('nb')
    .replace(/[^\p{L}\p{N}|]+/gu, ' ')
    .trim();
export const findingKey = (f: Omit<Matched, 'id'>) => key(measureTitle(f.advice), findingReason(f));

export async function plannedFindings(db: Db, client: string) {
  const actions = await db.planAction.findMany({
    where: { client_id: client },
    include: { finding: { select: { kind: true, title: true, place: true, advice: true } } },
  });
  const ids = new Set(actions.map((a) => a.finding_id));
  // The last day a measure for this was done; null while one is waiting, accepted or taken out.
  const last = new Map<string, Date | null>();
  for (const a of actions) {
    // Its finding may be gone with its review: then the measure's own words say what it was about.
    const k = a.finding ? findingKey(a.finding) : key(a.title, a.reason);
    const before = last.get(k);
    if (before === null) continue;
    last.set(k, a.done_on === null ? null : before && before > a.done_on ? before : a.done_on);
  }
  return {
    planned: (f: Matched, held_on: Date | null) => {
      if (ids.has(f.id)) return true;
      const done = last.get(findingKey(f));
      return done === null || (done !== undefined && (held_on === null || done >= held_on));
    },
    /** Is there a measure in these words, whatever its state? */
    known: (measure: string, reason: string) => last.has(key(measure, reason)),
  };
}
