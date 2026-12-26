// The action plan of a client (2.31): its words, the bodies of its routes and the day a measure is due when
// nobody has said another.
import { z } from 'zod';
import type { Due } from '../insight/report-input.js';
import { area, day, line, priority, type Priority, text } from './tech-input.js';

export const PARTIES = {
  vardahei: 'Vardahei IT',
  kunde: 'Kunden',
  leverandor: 'Leverandør',
} as const;
export type Party = keyof typeof PARTIES;
export const PLAN_STATUS = {
  open: 'Ikkje starta',
  doing: 'I arbeid',
  done: 'Gjennomført',
  accepted: 'Akseptert risiko',
  dropped: 'Teke ut av planen',
} as const;
export type PlanStatus = keyof typeof PLAN_STATUS;
/** What still has to be done. */
export const PENDING: readonly PlanStatus[] = ['open', 'doing'];

const party = z.enum(Object.keys(PARTIES) as [Party, ...Party[]]);
const status = z.enum(Object.keys(PLAN_STATUS) as [PlanStatus, ...PlanStatus[]]);
const version = z.iso.datetime();

export const PlanInput = z.strictObject({
  /** Null: the plan had no row of its own when the form was opened. */
  version: version.nullable(),
  agreed_on: day.nullable(),
  agreed_with: line(200),
  next_review_on: day.nullable(),
});
export type PlanInput = z.infer<typeof PlanInput>;

const fields = {
  title: line(200).refine((t) => t.length > 0),
  detail: text(4000),
  reason: text(1000),
  priority,
  area,
  party,
  person: line(120),
  due_on: day.nullable(),
  note: text(4000),
};
export const CreateAction = z.strictObject({
  ...fields,
  detail: fields.detail.default(''),
  reason: fields.reason.default(''),
  person: fields.person.default(''),
  note: fields.note.default(''),
});
export type CreateAction = z.infer<typeof CreateAction>;

/** Any of the fields; what is left out stays. The rules between them are checked on the whole row. */
export const SaveAction = z
  .strictObject({ ...fields, status, outcome: text(2000), done_on: day.nullable() })
  .partial()
  .extend({ version });
export type SaveAction = z.infer<typeof SaveAction>;

export const FillInput = z.strictObject({
  tech: z.array(z.uuid()).max(500).default([]),
  report: z.array(z.uuid()).max(500).default([]),
});
export type FillInput = z.infer<typeof FillInput>;

/** «2027-01-31» + 1 month = «2027-02-28»: the last day of a shorter month. */
export function addMonths(from: string, months: number): string {
  const [y = 0, m = 1, d = 1] = from.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
/** A proposed due day: a month for what is urgent, then three and six months, as the report says it. */
const MONTHS: Record<Due, number> = { no: 1, tre: 3, seks: 6 };
export const DUE_OF: Record<Priority, Due> = { hog: 'no', middels: 'tre', lag: 'seks' };
export const dueDay = (due: Due, from: string) => addMonths(from, MONTHS[due]);
