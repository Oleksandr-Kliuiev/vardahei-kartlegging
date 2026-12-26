// pg-boss 10 is patched to read schedules with cron-parser 5 (GHSA-r9w7-75q6-r884, pnpm-workspace.yaml). The nightly
// retention and the hourly progress clean-up hang on it: each is sent within its minute, and at no other time.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

interface Timekeeper {
  prototype: {
    shouldSendIt(this: { clockSkew: number }, cron: string, tz: string): boolean;
  };
}
let timekeeper: Timekeeper;
beforeAll(async () => {
  // Inside the package and without types: the patched file itself.
  const file: string = 'pg-boss/src/timekeeper.js';
  timekeeper = ((await import(file)) as { default: Timekeeper }).default;
});
const sends = (cron: string, at: number): boolean => {
  vi.setSystemTime(at);
  return timekeeper.prototype.shouldSendIt.call({ clockSkew: 0 }, cron, 'UTC');
};

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

it.each([
  ['retention.run', '0 3 * * *', (d: Date) => d.getUTCHours() === 3 && d.getUTCMinutes() === 0],
  ['progress.ttl', '0 * * * *', (d: Date) => d.getUTCMinutes() === 0],
])('%s is sent in its minute only', (_name, cron, due) => {
  // Over the last night of the year, every 20 seconds, as pg-boss looks.
  const from = Date.UTC(2026, 11, 31, 12, 0, 10);
  for (let at = from; at < from + 24 * 3_600_000; at += 20_000)
    expect(sends(cron, at), new Date(at).toISOString()).toBe(due(new Date(at)));
});

it('a schedule that is no schedule is refused before it is saved', () => {
  expect(() => sends('0 99 * * *', Date.UTC(2026, 11, 26))).toThrow();
});
