// The numbers of a chart while they are typed (2.45): text in cells, as people write numbers and as Excel gives them.
import { GRAF_MAKS, type GrafRad } from '@varde/schema/report-graf';

export interface Tabell {
  serier: string[];
  rader: string[][];
}
/** «1 234,5», «−3» and «40 %» are numbers; an empty cell is none, and anything else is wrong. */
export function lesTal(raw: string): number | null | undefined {
  const t = raw.replace(/[\s\u00a0%]/g, '').replace(/−/g, '-');
  if (!t) return null;
  const n = Number(
    /,\d{1,2}$|,$/.test(t) || !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, ''),
  );
  return Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : undefined;
}
export const skrivTal = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));

export const fraGraf = (serier: readonly string[], rader: readonly GrafRad[]): Tabell => ({
  serier: serier.length ? [...serier] : [''],
  rader: rader.map(([namn, ...t]) => [namn, ...t.map(skrivTal)]),
});
export const tomTabell = (): Tabell => ({
  serier: [''],
  rader: [
    ['', ''],
    ['', ''],
    ['', ''],
  ],
});
/** What is drawn: rows without a name and a number are not there. */
export function tilGraf({ serier, rader }: Tabell): { serier: string[]; rader: GrafRad[] } {
  return {
    serier: serier.map((s, i) => s.trim() || (serier.length > 1 ? `Serie ${i + 1}` : '')),
    rader: rader
      .filter((r) => r.some((c) => c.trim()))
      .map(([namn = '', ...t]): GrafRad => [
        namn.trim(),
        ...serier.map((_, i) => lesTal(t[i] ?? '') ?? null),
      ]),
  };
}
export const feilI = ({ rader }: Tabell) =>
  rader.some((r) => r.slice(1).some((c) => lesTal(c) === undefined));

const wide = (t: Tabell) => t.serier.length + 1;
const row = (n: number) => Array.from({ length: n }, () => '');
export const nyRad = (t: Tabell): Tabell => ({ ...t, rader: [...t.rader, row(wide(t))] });
export const nySerie = (t: Tabell): Tabell => ({
  serier: [...t.serier, ''],
  rader: t.rader.map((r) => [...r, '']),
});
export const utanRad = (t: Tabell, i: number): Tabell => ({
  ...t,
  rader: t.rader.filter((_, k) => k !== i),
});
export const utanSerie = (t: Tabell, s: number): Tabell => ({
  serier: t.serier.filter((_, k) => k !== s),
  rader: t.rader.map((r) => r.filter((_, k) => k !== s + 1)),
});
export const setCelle = (t: Tabell, i: number, k: number, v: string): Tabell => ({
  ...t,
  rader: t.rader.map((r, n) => (n === i ? r.map((c, m) => (m === k ? v : c)) : r)),
});

/** A piece of a spreadsheet put in from a cell on: the table grows to hold it. When its first line is names and it is
 * put in at the top, they are the names of the series. Null: it is one cell, and the field takes it itself. */
export function limInn(t: Tabell, i: number, k: number, text: string): Tabell | null {
  let cells = text
    .replace(/\r/g, '')
    .replace(/\n+$/, '')
    .split('\n')
    .map((l) => l.split('\t').map((c) => c.trim()));
  if (cells.length < 2 && (cells[0]?.length ?? 0) < 2) return null;
  let serier = [...t.serier];
  const [head, ...rest] = cells;
  const names = head!.slice(k ? 0 : 1);
  // «2025» over a column is a name and no number, when nothing stands in the corner beside it.
  const corner = k === 0 && !head![0];
  const words = names.every((c) => !c || lesTal(c) === undefined);
  if (i === 0 && rest.length && names.some(Boolean) && (corner || words)) {
    names.slice(0, GRAF_MAKS.serier - Math.max(0, k - 1)).forEach((c, n) => {
      serier[Math.max(0, k - 1) + n] = c;
    });
    cells = rest;
  }
  const width = Math.min(
    GRAF_MAKS.serier + 1,
    Math.max(serier.length + 1, k + Math.max(...cells.map((c) => c.length))),
  );
  serier = Array.from({ length: width - 1 }, (_, n) => serier[n] ?? '');
  const high = Math.min(GRAF_MAKS.rader, Math.max(t.rader.length, i + cells.length));
  const rader = Array.from({ length: high }, (_, n) =>
    Array.from({ length: width }, (_, m) => {
      const from = cells[n - i]?.[m - k];
      return n >= i && m >= k && from !== undefined ? from : (t.rader[n]?.[m] ?? '');
    }),
  );
  return { serier, rader };
}
