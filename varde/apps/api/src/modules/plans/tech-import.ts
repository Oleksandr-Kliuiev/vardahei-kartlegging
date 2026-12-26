// Reads a technical report of Vardahei's own into a draft review (2.30), from the text «Dokument» already
// keeps (document-text.ts: a table row is one line, its cells parted by « · »). It knows the tables our
// reports have — «# · Prioritet · Funn · Tilråding», «Funn · Kvar · Risiko · Tiltak» and «Funn · Kvar ·
// Risiko» with the measures as «☐» lines under «Steg 1–3» — and takes nothing it does not recognise. It only
// proposes: the review is a draft, and a human reads every row before it is done. No model is involved.
// Word files only: the text of a PDF has lost which column a wrapped line belongs to, and half a table of
// findings is worse than none.
import type { Area } from '../insight/report-input.js';
import type { Priority } from './tech-input.js';

export interface ImportedFinding {
  kind: 'funn' | 'steg';
  priority: Priority;
  area: Area;
  title: string;
  place: string;
  detail: string;
  advice: string;
}
export interface Imported {
  summary: string;
  in_order: string;
  unchecked: string;
  findings: ImportedFinding[];
  /** Rows whose cells could not be told apart for certain, or that had no priority we know. */
  unsure: number;
}

const MAX_ROWS = 200;
const CELL = ' · ';
const clip = (t: string, max: number) =>
  t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;

/** The first statement of a text as a heading. A full stop ends it only before a capital letter, so
 * «192.168.1.0/24», «pkt. 1» and «3. etasje» do not. */
export function headline(text: string, max = 140): string {
  const t = text.replace(/\s+/g, ' ').trim();
  for (const m of t.matchAll(/[.!?](?=\s+[\p{Lu}«])|[;:](?=\s)|\s–(?=\s)/gu))
    if (m.index >= 15) return clip(t.slice(0, m.index).trim(), max);
  return clip(t.replace(/[.;:]$/, ''), max);
}

const WORDS: readonly (readonly [Area, RegExp])[] = [
  ['backup', /backup|sikkerheitskopi|gjenoppret|beredskap|\bUPS\b/giu],
  [
    'innlogging',
    /\bMFA\b|\b2FA\b|tofaktor|passord|kontoar|\bkonto\b|administratorar|innlogging|pålogging/giu,
  ],
  [
    'nett',
    /\bV?LAN\b|nettet|\bnett\b|\w+nett\b|brannmur|svitsj|wi-?fi|ruter|\bSNMP\b|tilgangspunkt|\bDHCP\b|\bDNS\b|UniFi|\bSSH\b|Telnet|UPnP/giu,
  ],
  [
    'einingar',
    /Windows|\bPC\b|\bPC-|BitLocker|antivirus|Huntress|\bdisk\b|patch|oppdatering|skrivar|\bSMBv?1?\b|tenar|\bserver|Intune/giu,
  ],
  ['program', /lisens|\bOffice\b|\bJava\b|programvare|\bSQL\b|databas/giu],
  ['folk', /opplæring|phishing|rutine|tilsette/giu],
];
/** The area a finding most likely belongs to; its heading counts three times. A guess to correct. */
export function areaOf(title: string, rest: string): Area {
  let best: Area = 'anna';
  let top = 0;
  for (const [area, words] of WORDS) {
    const score = 3 * (title.match(words)?.length ?? 0) + (rest.match(words)?.length ?? 0);
    if (score > top) [best, top] = [area, score];
  }
  return best;
}

function priorityOf(cell: string | undefined): Priority | null {
  if (!cell) return null;
  if (/^(kritisk|høg|høy)/i.test(cell)) return 'hog';
  if (/^(middels|medium|moderat)/i.test(cell)) return 'middels';
  if (/^(låg|lav)/i.test(cell)) return 'lag';
  return null;
}

interface Columns {
  size: number;
  finding: number;
  priority: number;
  advice: number;
  place: number;
}
/** The header of a table of findings: it has a finding and a priority. */
function header(cells: readonly string[]): Columns | null {
  const at = (words: RegExp) => cells.findIndex((c) => words.test(c.trim()));
  const c = {
    size: cells.length,
    finding: at(/^(funn|avvik|observasjon)$/i),
    priority: at(/^(prioritet|risiko|alvor|alvorsgrad)$/i),
    advice: at(/^(tilråding|tiltak|tilrådd tiltak|anbefaling)$/i),
    place: at(/^(kvar|stad|eining|einingar)$/i),
  };
  return c.finding >= 0 && c.priority >= 0 && cells.length >= 3 ? c : null;
}

const NUMBERED = /^\d+(?:\.\d+)*\.?\s+\p{Lu}/u;
const plain = (line: string) => line.replace(/^\d+(?:\.\d+)*\.?\s+/, '');
const isTitle = (line: string, words: RegExp) => line.length < 80 && words.test(plain(line));
const UNCHECKED = /^(ikkje kontrollert|opne spørsmål)/i;
/** Where a table of findings has ended for certain. */
const SECTION =
  /^(tilrådingar|tilrådde tiltak|tiltaksplan|ikkje kontrollert|opne spørsmål|vedlegg|konklusjon)\b/i;

export function readReport(source: string): Imported {
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const out: Imported = { summary: '', in_order: '', unchecked: '', findings: [], unsure: 0 };
  let table: Columns | null = null;
  // After a line inside the table that is no row (a cell across all columns): the next line is a row of the
  // table only when it has a priority where the table has it.
  let broken = false;
  // «☐» is a measure under the steps only: under «Opne spørsmål» it is a question.
  let measures = false;
  let hasAdvice = false;
  let step: Priority = 'middels';
  const steps: ImportedFinding[] = [];

  for (const line of lines) {
    const cells = line.split(CELL);
    const head = cells.length >= 3 ? header(cells) : null;
    if (head) {
      table = head;
      broken = false;
      hasAdvice ||= head.advice >= 0;
      continue;
    }
    if (
      table &&
      cells.length >= table.size &&
      (!broken || priorityOf(cells[table.priority]?.trim())) &&
      out.findings.length < MAX_ROWS
    ) {
      // « · » inside a cell makes one too many: the rest belongs to the last column.
      const row = [...cells.slice(0, table.size - 1), cells.slice(table.size - 1).join(CELL)].map(
        (c) => (c.trim() === '–' ? '' : c.trim()),
      );
      const said = row[table.finding] ?? '';
      const priority = priorityOf(row[table.priority]);
      if (!said) continue;
      if (!priority || cells.length > table.size) out.unsure += 1;
      const title = headline(said);
      const place = table.place >= 0 ? (row[table.place] ?? '') : '';
      const advice = table.advice >= 0 ? (row[table.advice] ?? '') : '';
      out.findings.push({
        kind: 'funn',
        priority: priority ?? 'middels',
        area: areaOf(title, `${said} ${advice}`),
        title,
        place: clip(place, 400),
        // The heading is the whole finding: nothing more to say under it.
        detail: said.replace(/[.;:]$/, '') === title ? '' : clip(said, 4000),
        advice: clip(advice, 4000),
      });
      continue;
    }
    if (NUMBERED.test(line) || isTitle(line, SECTION)) table = null;
    broken = true;
    if (isTitle(line, /^(tilrådingar|tilrådde tiltak|tiltaksplan)$/i)) measures = true;
    if (isTitle(line, UNCHECKED)) measures = false;
    const part = /^steg\s+(\d)/i.exec(line);
    if (part && line.length < 120) {
      measures = true;
      table = null;
      step = part[1] === '1' ? 'hog' : part[1] === '2' ? 'middels' : 'lag';
      continue;
    }
    const box = /^[☐□▢]\s*(.+)$/u.exec(line)?.[1];
    if (box && measures && steps.length < MAX_ROWS) {
      const title = headline(box);
      steps.push({
        kind: 'steg',
        priority: step,
        area: areaOf(title, box),
        title,
        place: '',
        detail: '',
        advice: clip(box, 4000),
      });
      continue;
    }
    const good = /^(?:kva som er i orden|dette er i orden|i orden|positivt)\s*:\s*(.+)$/iu.exec(
      line,
    );
    if (good && !out.in_order) out.in_order = clip(good[1]!, 4000);
  }
  // Where every finding has its own measure, the first steps say the same once more; the last one
  // («rutinar og vidare drift») has what is no finding, so it is kept.
  out.findings.push(...steps.filter((s) => !hasAdvice || s.priority === 'lag'));

  const start = lines.findIndex((l) => isTitle(l, /^samandrag$/i));
  if (start >= 0) {
    const said: string[] = [];
    for (const l of lines.slice(start + 1, start + 8)) {
      // Whole sentences only: a heading, a table or «Viktigaste tiltak:» ends the summary.
      if (l.includes(CELL) || l.length < 40 || !/[.!?]$/.test(l)) break;
      said.push(l);
    }
    out.summary = clip(said.join('\n'), 4000);
  }
  const open = lines.findIndex((l) => isTitle(l, UNCHECKED));
  if (open >= 0) {
    const said: string[] = [];
    for (const l of lines.slice(open + 1, open + 41)) {
      if (/^vedlegg\b/i.test(l) || NUMBERED.test(l) || l.includes(CELL)) break;
      said.push(l.replace(/^[☐□▢•-]\s*/u, ''));
    }
    out.unchecked = clip(said.join('\n'), 4000);
  }
  return out;
}
