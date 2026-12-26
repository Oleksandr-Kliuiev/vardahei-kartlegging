// A report of a client as the API gives it (2.43), for the tests of the page.
import type { FindingRow, Findings } from '../src/funnliste-models.js';
import type { Report, ReportItem, Section } from '../src/rapport-models.js';
import { eksempel } from './rapport-dok-eksempel.js';

export const C = '11111111-1111-4111-8111-111111111111';
export const ALLE: Record<Section, boolean> = {
  samandrag: true,
  tal: true,
  endring: true,
  tiltak: true,
  funn: true,
  bra: true,
  uvisst: true,
  vidare: true,
  grunnlag: true,
};
export const item = (n: number, over: Partial<ReportItem> = {}): ReportItem => ({
  id: `i${n}`,
  highlight: `h${n}`,
  kind: 'finding',
  about: `tryggleik.f${n}`,
  origin: 'runde',
  level: 'kritisk',
  included: true,
  available: true,
  area: 'innlogging',
  due: 'no',
  title: `Funn ${n}`,
  title_default: `Funn ${n}`,
  action: `Tiltak ${n}`,
  comment: `Kommentar ${n}`,
  note: '',
  status: 'godkjend',
  stale: false,
  from: 'mal',
  length: 'kort',
  approved: { by: 'Kari', at: '2026-12-08T10:00:00.000Z' },
  ...over,
});
let visit = 0;
export function rapport(over: Partial<Report['report']> = {}, items = [item(1), item(2)]): Report {
  // The stores live per client for the whole visit: each test reads a report of its own.
  visit += 1;
  return {
    client: { id: `${C}-${visit}`, name: 'Daco' },
    report: {
      id: `r${visit}`,
      sections: { ...ALLE },
      tone: 'kort',
      read: { by: 'Kari', at: '2026-12-08T10:00:00.000Z' },
      mark: 'ark-1',
      version: over.exported ? 4 : null,
      exported: null,
      sent: null,
      rev: 1,
      number: 1,
      has: { endring: false, uvisst: false },
      ...over,
    },
    items,
    document: { doc: eksempel(), hash: 'd1', own: [], moved: [], gone: [], news: false },
  };
}
export const rad = (n: number, over: Partial<FindingRow> = {}): FindingRow => ({
  key: `finding:${n}`,
  kind: 'finding',
  ref: { finding: String(n) },
  level: 'kritisk',
  opportunity: false,
  title: `Funn ${n}`,
  advice: '',
  why: '',
  note: '',
  place: '',
  detail: '',
  source: { id: 'r', name: 'Haust 2026', day: null },
  highlight: null,
  in_report: false,
  plan: null,
  saved: null,
  due_on: '2027-01-24',
  ...over,
});
export const funna = (rows: FindingRow[]): Findings => ({
  client: { id: C, name: 'Daco' },
  k: 3,
  rounds: [],
  round_pending: null,
  interview: null,
  interview_pending: null,
  documents: 0,
  report: { number: 1, included: 2, versions: 0, settled: null },
  rows,
});
