import { describe, expect, it } from 'vitest';
import { reminderText } from '../src/round-client.js';
import { versionText } from '../src/models.js';

describe('reminder text', () => {
  it('names the deadline and ends with the link, in nynorsk and English', () => {
    const nn = reminderText('nn', 'https://x.test/r?c=1', '2026-06-01');
    expect(nn).toContain('Hugs å svare på undersøkinga innan');
    expect(nn.endsWith('https://x.test/r?c=1')).toBe(true);
    const en = reminderText('en', 'https://x.test/r?c=1', '2026-06-01');
    expect(en).toContain('A reminder to answer the survey by');
    expect(reminderText('nn', 'https://x.test/r', null)).not.toContain('innan');
  });
});

describe('version text', () => {
  it('shows the product name, question count and publish date', () => {
    const text = versionText({
      id: 'v',
      label: '2026-10-13',
      template: { key: 'tryggleik' },
      question_count: 16,
      published_at: '2026-10-13T08:00:00.000Z',
    });
    expect(text).toContain('IT-tryggleik · 2026-10-13');
    expect(text).toContain('16 spørsmål');
    expect(text).toContain('publisert');
  });
  it('names a version as «Skjema» does and marks one a newer version has replaced (09.12)', () => {
    const tryggleik = { template: { key: 'tryggleik' } };
    // The import from Forms came after the first form made in Varde, so it has the higher number.
    const forms = {
      ...tryggleik,
      id: 'a',
      label: 'runde1-forms-2026-01',
      version_no: 2,
      origin: 'external_import',
    };
    const v1 = { ...tryggleik, id: 'b', label: '2026-10-13', version_no: 1, origin: 'authored' };
    const v3 = { ...tryggleik, id: 'd', label: 'v3', version_no: 3, origin: 'authored' };
    const ki = { id: 'c', label: '2026-10-13', version_no: 1, template: { key: 'ki' } };
    expect([v3, forms, v1, ki].map((v) => versionText(v, [v3, forms, v1, ki]))).toEqual([
      'IT-tryggleik · v3',
      'IT-tryggleik · v2 · importert historikk',
      'IT-tryggleik · v1 · eldre versjon',
      'KI i kvardagen · v1',
    ]);
    // Only the import has a higher number: the form made in Varde is still the one in use.
    expect(versionText(v1, [forms, v1])).toBe('IT-tryggleik · v1');
  });
  it('still works when the API sends no extra facts', () => {
    expect(versionText({ id: 'v', label: 'x', template: { key: 'ki' } })).toBe(
      'KI i kvardagen · x',
    );
  });
});
