// The words for the e-mail that goes with a report (2.42): only what the report itself says.
import { describe, expect, it } from 'vitest';
import { kunderapportTekst, rundeTekst } from '../src/epost.js';
import type { Sheet } from '../src/rapport-models.js';
import type { ClientReport, ReportLang } from '../src/report-texts.js';

const sheet = (over: Partial<Sheet> = {}): Sheet => ({
  title: 'IT-status for Daco',
  meta: '',
  samandrag: null,
  tal: null,
  tiltak: [
    { item: 'a', due: 'Så snart som mogleg', area: 'Nettverk', action: 'Skil gjestenettet frå' },
    { item: 'b', due: 'Innan tre månader', area: 'Nettverk', action: 'Byt ruter' },
  ],
  funn: null,
  bra: null,
  grunnlag: null,
  footer: ['', ''],
  print: true,
  ...over,
});

describe('kunderapportTekst', () => {
  it('says what became of the last one, the first thing to do and what comes next', () => {
    const contact = { name: 'Vardahei IT', phone: '', email: '' };
    const text = kunderapportTekst(
      sheet({
        endring: { line: '1 er retta og 1 står att', rows: [], points: [], note: null },
        vidare: { text: 'Neste statusmøte er 12. januar 2027.', contact },
      }),
    );
    expect(text.split('\n\n')).toEqual([
      'Hei!',
      'Her er rapporten «IT-status for Daco».',
      '1 er retta og 1 står att.',
      'Det vi tilrår å gjere først: Skil gjestenettet frå.',
      'Neste statusmøte er 12. januar 2027.',
      'Ta kontakt om de lurer på noko.',
      'Helsing\nVardahei IT',
    ]);
  });
  it('names no measure when the report has none', () => {
    expect(kunderapportTekst(sheet({ tiltak: null }))).not.toMatch(/først|undefined|null/);
  });
});

describe('rundeTekst', () => {
  const report = (lang: ReportLang, over: Partial<ClientReport> = {}) =>
    ({
      lang,
      round: { name: 'Tryggleik haust' },
      respondents: 14,
      zone: { mean: 1.2, critical: 0.3, zone: 1 },
      findings: [{ action: 'Slå på MFA' }],
      ...over,
    }) as unknown as ClientReport;
  const s = { ordsett: 'handling', kunde: 'poeng' } as const;
  it('is written in the language of the report', () => {
    expect(rundeTekst(report('nn'), s)).toContain(
      'Her er rapporten frå «Tryggleik haust». Takk til dei 14 som svarte.\n\nSamla vurdering: Bør rettast.\n\nDet vi tilrår å gjere først: Slå på MFA.',
    );
    expect(rundeTekst(report('en'), s)).toContain('What we suggest doing first: Slå på MFA.');
    expect(rundeTekst(report('nb'), s)).toContain('Det vi anbefaler å gjøre først: Slå på MFA.');
  });
  it('leaves out a count and an assessment that are hidden', () => {
    const text = rundeTekst(report('nn', { respondents: null, zone: null, findings: [] }), s);
    expect(text).not.toMatch(/Takk til|vurdering|null|ingen tydelege/);
  });
});
