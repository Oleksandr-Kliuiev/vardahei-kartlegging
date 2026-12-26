// When something is due (2.32): the interval counts from the last time, a chosen day comes first, and a thing
// done a little early is still the one that was planned.
import { describe, expect, it } from 'vitest';
import { activityState, type Fact, type Planned } from '../../src/modules/plans/activity.js';

const today = '2027-03-01';
const base: Planned = {
  kind: 'runde',
  template: null,
  every_months: 6,
  next_on: null,
  last_on: null,
  planned_on: '2026-01-01',
  paused: false,
};
const at = (over: Partial<Planned>, facts: Fact[] = []) =>
  activityState({ ...base, ...over }, facts, today);
const round = (day: string | null, template = 't1'): Fact => ({ kind: 'runde', day, template });

describe('activityState', () => {
  it('counts the interval from the last time, and the first from when it was planned', () => {
    // Never done, and nobody chose a day: within a month of being planned.
    expect(at({ planned_on: '2027-02-20' })).toMatchObject({
      last: null,
      next: '2027-03-22',
      state: 'soon',
    });
    expect(at({}).state).toBe('late');
    expect(at({}, [round('2026-04-10'), round('2026-10-10')])).toMatchObject({
      last: '2026-10-10',
      next: '2027-04-10',
      state: 'planned',
    });
    expect(at({}, [round('2026-09-10')])).toMatchObject({ next: '2027-03-10', state: 'soon' });
    expect(at({}, [round('2026-08-10')])).toMatchObject({ next: '2027-02-10', state: 'late' });
  });
  it('a chosen day comes first until it is met, also a little early', () => {
    const facts = [round('2026-10-10')];
    expect(at({ next_on: '2027-06-01' }, facts)).toMatchObject({ next: '2027-06-01' });
    // Closed on the twentieth of February: that is the one of the first of March.
    expect(at({ next_on: '2027-03-01' }, [round('2027-02-20')])).toMatchObject({
      next: '2027-08-20',
      state: 'planned',
    });
    // With a month between them, the one of last month is not this month's.
    expect(at({ every_months: 1, next_on: '2027-03-01' }, [round('2027-02-01')])).toMatchObject({
      next: '2027-03-01',
      state: 'soon',
    });
  });
  it('what was done before it was planned is not it', () => {
    const talk = (day: string): Fact => ({ kind: 'samtale', day });
    const plan = {
      kind: 'samtale' as const,
      every_months: null,
      planned_on: '2027-02-20',
      next_on: '2027-03-10',
    };
    expect(at(plan, [talk('2027-02-05')])).toMatchObject({ next: '2027-03-10', state: 'soon' });
    expect(at({ ...plan, every_months: 6 }, [talk('2027-02-05')]).next).toBe('2027-03-10');
    expect(at({ ...plan, next_on: null }, [talk('2027-02-05')]).state).toBe('open');
    // Done long before its day, and after it was planned: done, and not late when the day comes.
    expect(
      at({ ...plan, planned_on: '2026-06-01', next_on: '2027-02-25' }, [talk('2026-10-01')]).state,
    ).toBe('done');
  });
  it('one survey is not another, and what goes on is not late', () => {
    expect(at({ template: 't2' }, [round('2026-10-10', 't1')]).last).toBeNull();
    expect(at({}, [round('2026-01-10'), round(null)]).state).toBe('going');
  });
  it('once is once; by hand counts as well; a pause asks for nothing', () => {
    expect(at({ every_months: null }, [round('2026-10-10')])).toMatchObject({
      next: null,
      state: 'done',
    });
    expect(at({ kind: 'anna', every_months: 12, last_on: '2026-02-01' })).toMatchObject({
      last: '2026-02-01',
      by_hand: true,
      next: '2027-02-01',
      state: 'late',
    });
    expect(at({ paused: true, next_on: '2026-01-01' })).toMatchObject({
      next: null,
      state: 'paused',
    });
  });
});
