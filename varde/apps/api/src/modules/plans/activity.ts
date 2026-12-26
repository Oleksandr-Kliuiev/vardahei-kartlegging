// What Vardahei does for a client, once or again and again (2.32, «Opplegg»): when it was done last, when it
// is due next and what state that gives. Pure. A client has the activities somebody chose and no others:
// one gets a survey twice a year and nothing else, another everything once. Nothing here counts towards a
// whole that a client would be missing parts of.
import { z } from 'zod';
import { day, line, text } from './tech-input.js';
import { addMonths } from './plan-input.js';

/** Where Varde sees by itself that it was done; `anna` is anything else, marked by hand. */
export const KINDS = ['runde', 'samtale', 'teknisk', 'rapport', 'plan', 'anna'] as const;
export type Kind = (typeof KINDS)[number];

const fields = {
  kind: z.enum(KINDS),
  title: line(160).refine((t) => t.length > 0),
  /** The survey of a round; null: any. */
  template: z.uuid().nullable(),
  every_months: z.number().int().min(1).max(120).nullable(),
  next_on: day.nullable(),
  note: text(2000),
};
export const ActivityInput = z.strictObject({
  ...fields,
  template: fields.template.default(null),
  every_months: fields.every_months.default(null),
  next_on: fields.next_on.default(null),
  note: fields.note.default(''),
});
export type ActivityInput = z.infer<typeof ActivityInput>;
/** The same activities for one client or for many at once. */
export const AddActivities = z.strictObject({
  clients: z.array(z.uuid()).min(1).max(300),
  activities: z.array(ActivityInput).min(1).max(20),
});
export type AddActivities = z.infer<typeof AddActivities>;
export const SaveActivity = z
  .strictObject({
    ...fields,
    paused: z.boolean(),
    last_on: day.nullable(),
    /** Given back by «Angre» (2.35): the plan is the one that was there, not a new one from today. */
    planned_on: day,
  })
  .partial()
  .extend({ version: z.iso.datetime() });
export type SaveActivity = z.infer<typeof SaveActivity>;

export interface Planned {
  kind: Kind;
  template: string | null;
  every_months: number | null;
  next_on: string | null;
  last_on: string | null;
  /** The day this was planned: what happened before it is history, not what was planned. */
  planned_on: string;
  paused: boolean;
}
/** One thing that happened, or is on its way (`day` null). */
export interface Fact {
  kind: Kind;
  day: string | null;
  template?: string | null;
}
export type ActivityState = 'paused' | 'going' | 'late' | 'soon' | 'planned' | 'done' | 'open';
export const SOON_DAYS = 30;

const addDays = (from: string, days: number) =>
  new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** How early something at an interval may be done and still be the time that was planned: half the interval,
 * 45 days at most. A survey closed in February is the one planned for the first of March. */
const early = (every: number) => Math.min(45, Math.floor((every * 30) / 2));
/** The first time of something at an interval that has no day and has never been done. */
const FIRST_DAYS = 30;

export function activityState(a: Planned, facts: readonly Fact[], today: string) {
  const mine = facts.filter(
    (f) => f.kind === a.kind && (a.template === null || f.template === a.template),
  );
  const seen = mine.flatMap((f) => (f.day && f.day <= today ? [f.day] : [])).sort();
  const auto = seen.at(-1) ?? null;
  const last =
    [auto, a.last_on]
      .filter((d) => d !== null)
      .sort()
      .at(-1) ?? null;
  // Since it was planned: what was done before belongs to an earlier plan, or to none.
  const since = last !== null && last > a.planned_on;
  const met =
    a.next_on !== null &&
    last !== null &&
    (last >= a.next_on ||
      (since && (a.every_months === null || last >= addDays(a.next_on, -early(a.every_months)))));
  // Once is done when it happens after it was planned, or when somebody says so.
  const once = a.every_months === null && (a.next_on !== null ? met : since || a.last_on !== null);
  const next =
    a.next_on !== null && !met
      ? a.next_on
      : a.every_months === null
        ? null
        : last !== null
          ? addMonths(last, a.every_months)
          : addDays(a.planned_on, FIRST_DAYS);
  const going = a.kind !== 'anna' && mine.some((f) => f.day === null);
  const state: ActivityState = a.paused
    ? 'paused'
    : going
      ? 'going'
      : next === null
        ? once
          ? 'done'
          : 'open'
        : next < today
          ? 'late'
          : next <= addDays(today, SOON_DAYS)
            ? 'soon'
            : 'planned';
  return {
    last,
    /** Seen by Varde, or marked by hand. */
    by_hand: last !== null && last !== auto,
    next: a.paused ? null : next,
    state,
  };
}
