// The A4 sheet of the action plan for the client (2.31), composed on the server so the server decides what it
// may hold: what was agreed, how far it is, what is left and with whom, what is done and which risks the
// client has accepted. Pure. Vardahei's own note is never an input, so it cannot reach the sheet. The
// numbers are counts of the plan's own rows and of the control points of the reviews — never a score.
import { areaName } from '../insight/report-input.js';
import { VARDAHEI_CONTACT } from '../reports/contact.js';
import type { Changes } from './plan-change.js';
import type { CheckCount } from './tech-checks.js';
import { PARTIES, PENDING, PLAN_STATUS, type Party, type PlanStatus } from './plan-input.js';
import { PRIORITIES, PRIORITY_WORD, type Priority } from './tech-input.js';

export interface PlanRow {
  id: string;
  title: string;
  detail: string;
  reason: string;
  priority: Priority;
  area: string;
  party: Party;
  person: string;
  due_on: string | null;
  status: PlanStatus;
  outcome: string;
  done_on: string | null;
}
export type PriorityCount = Record<Priority, number>;
/** What the reviews say together: every point as it was seen last, and of the points answered more than once
 * how many were in order the first and the last time. Reviews need not have the same list. */
export interface Checked {
  now: CheckCount;
  change: { count: number; before: number; now: number };
  /** The day of the latest review. */
  latest: string | null;
}

const MONTHS = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember',
];
/** «23. desember 2026» from «2026-12-23». */
export function longDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

const count = (rows: readonly PlanRow[]): PriorityCount =>
  Object.fromEntries(
    PRIORITIES.map((p) => [p, rows.filter((r) => r.priority === p).length]),
  ) as PriorityCount;

/** How far the plan is. `all` is every measure agreed on so far, also those a later review brought; one that
 * was taken out is not among them, and an
 * accepted risk is counted by itself, for it is neither done nor waiting. */
export function progressOf(rows: readonly PlanRow[], today: string) {
  const of = (s: PlanStatus) => rows.filter((r) => r.status === s);
  const active = rows.filter((r) => r.status !== 'dropped');
  const left = rows.filter((r) => PENDING.includes(r.status));
  return {
    total: active.length,
    done: of('done').length,
    doing: of('doing').length,
    open: of('open').length,
    accepted: of('accepted').length,
    dropped: of('dropped').length,
    overdue: left.filter((r) => r.due_on !== null && r.due_on < today).length,
    all: count(active),
    left: count(left),
  };
}

const RANK = (r: PlanRow) => PRIORITIES.indexOf(r.priority);
/** What is due first, then what matters most; without a day last. */
export const byDue = (a: PlanRow, b: PlanRow) =>
  (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || RANK(a) - RANK(b);
const byDone = (a: PlanRow, b: PlanRow) =>
  (b.done_on ?? '').localeCompare(a.done_on ?? '') || RANK(a) - RANK(b);

export interface PlanSheetInput {
  client: string;
  today: string;
  agreed_on: string | null;
  agreed_with: string;
  next_review_on: string | null;
  rows: readonly PlanRow[];
  checks: Checked | null;
  /** What was measured twice (plan-change.ts); null: nothing was. */
  changes: Changes | null;
}

/** The first sentence: a plan that has just begun says what it holds, not «0 av 6». */
function standing({ total, done, all, left }: ReturnType<typeof progressOf>) {
  const hog = all.hog;
  if (!done)
    return total === 1
      ? `Planen har eitt tiltak${hog ? ' med høg prioritet' : ''}. Det er ikkje gjennomført enno.`
      : `Planen har ${total} tiltak${!hog ? '' : hog === total ? ', alle med høg prioritet' : `, ${hog} av dei med høg prioritet`}. Ingen er gjennomførte enno.`;
  const high = !hog
    ? ''
    : left.hog
      ? ` ${left.hog} av ${hog} tiltak med høg prioritet står att.`
      : ' Ingen tiltak med høg prioritet står att.';
  return `${done} av ${total} tiltak er ${done === 1 ? 'gjennomført' : 'gjennomførte'}.${high}`;
}

export function composePlanSheet(input: PlanSheetInput) {
  const p = progressOf(input.rows, input.today);
  const row = (r: PlanRow) => ({
    id: r.id,
    title: r.title,
    detail: r.detail,
    reason: r.reason,
    area: areaName(r.area),
    priority: r.priority,
    priority_word: PRIORITY_WORD[r.priority],
    who: r.person ? `${PARTIES[r.party]} (${r.person})` : PARTIES[r.party],
    status: PLAN_STATUS[r.status],
    due: r.due_on ? longDay(r.due_on) : null,
    overdue: PENDING.includes(r.status) && r.due_on !== null && r.due_on < input.today,
    done: r.done_on ? longDay(r.done_on) : null,
    outcome: r.outcome,
  });
  const group = (key: string, title: string, list: PlanRow[]) =>
    list.length ? [{ key, title, rows: list.map(row) }] : [];
  const of = (s: PlanStatus) => input.rows.filter((r) => r.status === s);
  const agreed = input.agreed_on
    ? `Planen vart avtalt ${input.agreed_with ? `med ${input.agreed_with} ` : ''}${longDay(input.agreed_on)}.`
    : null;
  return {
    title: `Tiltaksplan for ${input.client}`,
    meta: `${input.client} · Status per ${longDay(input.today)}`,
    intro: p.total ? standing(p) : 'Planen har ingen tiltak enno.',
    agreed,
    next: input.next_review_on ? `Neste statusmøte: ${longDay(input.next_review_on)}.` : null,
    progress: p,
    checks: input.checks && {
      ...input.checks,
      latest: input.checks.latest && longDay(input.checks.latest),
    },
    changes: input.changes,
    groups: [
      ...group(
        'left',
        'Dette står att',
        input.rows.filter((r) => PENDING.includes(r.status)).sort(byDue),
      ),
      ...group('done', 'Dette er gjort', of('done').sort(byDone)),
      ...group('accepted', 'Risiko kunden har akseptert', of('accepted').sort(byDue)),
      ...group('dropped', 'Teke ut av planen', of('dropped').sort(byDue)),
    ],
    contact: VARDAHEI_CONTACT,
    footer: ['Vardahei IT', `Tiltaksplan · ${input.client}`] as const,
  };
}
export type PlanSheet = ReturnType<typeof composePlanSheet>;
