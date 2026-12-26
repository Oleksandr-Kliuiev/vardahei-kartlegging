// 2.44: which round says how the client stands as a whole, now that any survey can give a zone.
import { expect, it } from 'vitest';
import { assessment } from '../../src/modules/reports/round-insight.js';

const round = (id: string, themes: number, zone: number | null = 1) => ({
  id,
  zone: { zone },
  themes: Array.from({ length: themes }),
});

it('the broadest score counts, the newest between equals, and none without a score', () => {
  // Newest first, as the rounds come.
  expect(assessment([round('kort', 1), round('tryggleik', 16)])!.id).toBe('tryggleik');
  expect(assessment([round('ny', 5), round('gammal', 5)])!.id).toBe('ny');
  expect(assessment([round('ki', 0, null), round('kort', 1)])!.id).toBe('kort');
  // A zone that privacy hid is no zone.
  expect(assessment([round('skjult', 16, null)])).toBeNull();
  expect(assessment([])).toBeNull();
});
