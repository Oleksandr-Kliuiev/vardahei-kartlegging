import type { Round } from './models.js';
import { daysTo, longDate, todayValue } from './overview.js';
import { planDay } from './tiltak-models.js';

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
/** «26. des.», in a table; the year only when the day is half a year away or more. A time is the day it was here. */
export const kortDag = (iso: string) => {
  const day = iso.length > 10 ? todayValue(new Date(iso)) : iso;
  const text = planDay(day);
  return Math.abs(daysTo(day) ?? 0) < 183 ? text.replace(/ \d{4}$/, '') : text;
};
/** A deadline comes as midnight in UTC: it is the day that is written, wherever it is read. */
export const fristDag = (deadline: string) => kortDag(deadline.slice(0, 10));
