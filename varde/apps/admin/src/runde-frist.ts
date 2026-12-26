import type { Round } from './models.js';
import { kortDag } from './norsk.js';
import { daysTo, longDate } from './overview.js';

export function deadlineText(deadline: string) {
  const days = daysTo(deadline);
  if (days === 0) return 'Frist i dag';
  if (days === 1) return 'Frist i morgon';
  const date = longDate(new Date(deadline.slice(0, 10) + 'T12:00:00'));
  return days !== null && days < 0 ? `Fristen gjekk ut ${date}` : `Frist ${date}`;
}
export const nextDeadline = (round: Round) =>
  round.round_clients
    .filter((c) => c.status === 'open')
    .flatMap((c) => (c.deadline ? [c.deadline] : []))
    .sort()[0];
/** A deadline comes as midnight in UTC: it is the day that is written, wherever it is read. */
export const fristDag = (deadline: string) => kortDag(deadline.slice(0, 10));
