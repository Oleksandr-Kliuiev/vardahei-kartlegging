// The words that go with a report in an e-mail (2.42). Varde sends nothing: the text is copied, and whoever sends the
// report reads it and makes it their own. It says nothing that is not in the report.
import { find, plain } from '@varde/schema/report-doc';
import type { Sheet } from './rapport-models.js';
import { reportZoneWord, type ClientReport, TEXTS } from './report-texts.js';
import type { ReportSprak } from './report-sheet.js';

export const EPOST_KOPIERT = 'E-postteksten er kopiert. Les han før du sender.';

const stop = (t: string) => t.trim().replace(/[.!?]?$/, '.');
const lines = (parts: readonly (string | false | null | undefined)[]) =>
  parts.filter((p): p is string => !!p).join('\n\n');

/** For the combined report: how it is, the first thing to do, and what comes next — as the report says it. */
export function kunderapportTekst({ doc }: Sheet): string {
  const said = (key: string) => plain(find(doc, key)).trim();
  const measure = doc.content?.find((n) => n.type === 'rad' && n.attrs?.['item']);
  const first = plain(measure?.content?.[0]?.content?.[0]).trim();
  const line = said('endring/1');
  return lines([
    'Hei!',
    `Her er rapporten «${said('ramme/tittel') || 'IT-status'}».`,
    line && stop(line),
    first && `Det vi tilrår å gjere først: ${stop(first)}`,
    said('vidare/1') || 'Vi går gjerne gjennom rapporten saman med dykk.',
    'Ta kontakt om de lurer på noko.',
    'Helsing\nVardahei IT',
  ]);
}

const RUNDE = {
  nn: {
    hi: 'Hei!',
    here: (r: string) => `Her er rapporten frå «${r}».`,
    thanks: (n: number) => `Takk til dei ${n} som svarte.`,
    how: (w: string) => `Samla vurdering: ${w}.`,
    first: 'Det vi tilrår å gjere først:',
    none: 'Vi fann ingen tydelege problem i svara.',
    ask: 'Vi går gjerne gjennom rapporten saman med dykk. Ta kontakt om de lurer på noko.',
    bye: 'Helsing\nVardahei IT',
  },
  en: {
    hi: 'Hello,',
    here: (r: string) => `Here is the report from “${r}”.`,
    thanks: (n: number) => `Thank you to the ${n} people who answered.`,
    how: (w: string) => `Overall assessment: ${w}.`,
    first: 'What we suggest doing first:',
    none: 'We found no clear problems in the answers.',
    ask: 'We are happy to go through the report with you. Get in touch if you have questions.',
    bye: 'Kind regards\nVardahei IT',
  },
  nb: {
    hi: 'Hei!',
    here: (r: string) => `Her er rapporten fra «${r}».`,
    thanks: (n: number) => `Takk til de ${n} som svarte.`,
    how: (w: string) => `Samlet vurdering: ${w}.`,
    first: 'Det vi anbefaler å gjøre først:',
    none: 'Vi fant ingen tydelige problemer i svarene.',
    ask: 'Vi går gjerne gjennom rapporten sammen med dere. Ta kontakt om dere lurer på noe.',
    bye: 'Hilsen\nVardahei IT',
  },
} as const;

/** For the report of a round, in its language. */
export function rundeTekst(r: ClientReport, s: ReportSprak): string {
  const t = RUNDE[r.lang];
  const zone = r.zone?.zone ?? null;
  const first = r.findings[0];
  return lines([
    t.hi,
    [t.here(r.round.name), (r.respondents ?? 0) > 1 && t.thanks(r.respondents!)]
      .filter(Boolean)
      .join(' '),
    zone !== null &&
      (s.ordsett === 'farge'
        ? `${TEXTS[r.lang].zone}: ${reportZoneWord(zone, s.ordsett, r.lang)}.`
        : t.how(reportZoneWord(zone, s.ordsett, r.lang))),
    first ? `${t.first} ${stop(first.action)}` : r.zone && t.none,
    t.ask,
    t.bye,
  ]);
}
