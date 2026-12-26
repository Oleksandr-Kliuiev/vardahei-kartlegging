// The plan's numbers and its sheet for the client (2.31): pure functions over the plan's rows.
import { describe, expect, it } from 'vitest';
import { addMonths } from '../../src/modules/plans/plan-input.js';
import { composePlanSheet, type PlanRow, progressOf } from '../../src/modules/plans/plan-sheet.js';

const row = (over: Partial<PlanRow>): PlanRow => ({
  id: Math.random().toString(36),
  title: 'Del nettet',
  detail: '',
  reason: '',
  priority: 'middels',
  area: 'nett',
  party: 'vardahei',
  person: '',
  due_on: null,
  status: 'open',
  outcome: '',
  done_on: null,
  ...over,
});
const today = '2027-02-01';
const rows = [
  row({ priority: 'hog', status: 'done', done_on: '2027-01-10', outcome: 'Testa.' }),
  row({ priority: 'hog', status: 'doing', due_on: '2027-01-31', title: 'Sein' }),
  row({ status: 'open', due_on: '2027-02-01', title: 'I dag', party: 'kunde', person: 'Kari' }),
  row({ priority: 'lag', status: 'accepted', outcome: 'Kunden vil vente.' }),
  row({ status: 'dropped', outcome: 'Dobbelt.' }),
];
const base = {
  client: 'Fjordhuset',
  today,
  agreed_on: null,
  agreed_with: '',
  next_review_on: null,
  rows,
  checks: null,
  changes: null,
};

describe('progressOf', () => {
  it('counts the start and what is left; late is before today, never today', () => {
    expect(progressOf(rows, today)).toEqual({
      total: 4,
      done: 1,
      doing: 1,
      open: 1,
      accepted: 1,
      dropped: 1,
      overdue: 1,
      all: { hog: 2, middels: 1, lag: 1 },
      left: { hog: 1, middels: 1, lag: 0 },
    });
  });
});

describe('composePlanSheet', () => {
  it('says what is left first, by day, then what is done, accepted and taken out', () => {
    const s = composePlanSheet(base);
    expect(s.groups.map((g) => [g.key, g.rows.length])).toEqual([
      ['left', 2],
      ['done', 1],
      ['accepted', 1],
      ['dropped', 1],
    ]);
    expect(s.groups[0]!.rows.map((r) => [r.title, r.overdue])).toEqual([
      ['Sein', true],
      ['I dag', false],
    ]);
    expect(s.groups[0]!.rows[1]!.who).toBe('Kunden (Kari)');
    expect(s.intro).toBe('1 av 4 tiltak er gjennomført. 1 av 2 tiltak med høg prioritet står att.');
    expect(s).toMatchObject({ agreed: null, next: null, checks: null });
  });
  it('does not call an accepted risk done, and an empty plan says so', () => {
    expect(composePlanSheet({ ...base, rows: [] }).intro).toBe('Planen har ingen tiltak enno.');
    const all = composePlanSheet({
      ...base,
      agreed_on: '2027-01-02',
      agreed_with: 'styret',
      next_review_on: '2027-04-01',
      rows: [row({ priority: 'hog', status: 'done', done_on: today })],
    });
    expect(all.intro).toBe(
      '1 av 1 tiltak er gjennomført. Ingen tiltak med høg prioritet står att.',
    );
    const fresh = (...of: ('hog' | 'middels')[]) =>
      composePlanSheet({ ...base, rows: of.map((priority) => row({ priority })) }).intro;
    expect(fresh('hog', 'hog')).toBe(
      'Planen har 2 tiltak, alle med høg prioritet. Ingen er gjennomførte enno.',
    );
    expect(fresh('hog', 'middels', 'middels')).toBe(
      'Planen har 3 tiltak, 1 av dei med høg prioritet. Ingen er gjennomførte enno.',
    );
    expect(fresh('middels')).toBe('Planen har eitt tiltak. Det er ikkje gjennomført enno.');
    expect(all.contact.name).toBe('Vardahei IT');
    expect(all.agreed).toBe('Planen vart avtalt med styret 2. januar 2027.');
    expect(all.next).toBe('Neste statusmøte: 1. april 2027.');
  });
});

it('a month from the last day of a long month is the last day of the short one', () => {
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  expect(addMonths('2026-12-23', 3)).toBe('2027-03-23');
  expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
});
