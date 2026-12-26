// The standard words for a client (2.41), pure: every rule whose findings can reach a report has them, in both
// languages, and none is a note to Vardahei or a number of its own.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STANDARD } from '../../src/modules/findings/client-text-standard.js';
import { SEED_DIR } from '../support/seed-dir.js';

const rules = ['tryggleik', 'ki'].flatMap(
  (f) =>
    JSON.parse(readFileSync(resolve(SEED_DIR, `findings/${f}.json`), 'utf8')) as {
      key: string;
      channel: string;
      action_text: { nn: string };
    }[],
);
const reach = rules.filter((r) => r.channel === 'aggregate');

describe('the standard words for a client', () => {
  it('cover every rule that reaches a report, and only those', () => {
    expect(Object.keys(STANDARD).sort()).toEqual(reach.map((r) => r.key).sort());
  });
  it.each(Object.entries(STANDARD))('%s speaks to the client, in both languages', (key, t) => {
    for (const text of [t.action.nn, t.action.en, t.why.nn, t.why.en]) {
      expect(text.trim()).toBe(text);
      expect(text).toMatch(/[.]$/);
      // The finding has its number; a product or «the customer» is ours to talk about.
      expect(text).not.toMatch(/\d|\bkunden\b|\bcustomer’s\b|Bitwarden|Entra/);
    }
    expect(t.action.nn.length).toBeLessThanOrEqual(300);
    expect(t.action.nn).not.toBe(rules.find((r) => r.key === key)!.action_text.nn);
  });
});
