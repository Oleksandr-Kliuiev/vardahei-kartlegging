// Norwegian order and dates in one place. No browser carries data for `nn`, so `localeCompare(…,
// 'nn')` and `toLocaleDateString('nn-NO')` quietly fall back to the language of the browser: in a
// Russian Chrome «Åsen» then sorts before «Bergen» and a date reads «9 нояб. 2026 г.». `nb` has the
// same alphabet (… x, y, z, æ, ø, å) and every browser knows it; dates are built from fixed parts,
// so they read the same wherever the admin is opened. Never pass `nn` to Intl — `norsk.test.ts`
// guards that.
const ORDER = new Intl.Collator('nb');

/** Names and titles in Norwegian order; `æ`, `ø` and `å` come last, as they should. */
export const byNorsk = (a: string, b: string) => ORDER.compare(a, b);

/** The same word in one case, so «Kari» and «kari» are one name. */
export const flatNorsk = (s: string) => s.toLocaleLowerCase('nb');

const ONE_DECIMAL = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 1 });
/** «12,5» the way Norwegian writes it, at most one decimal. */
export const talNorsk = (n: number) => ONE_DECIMAL.format(n);
/** «Tilsette, dagleg leiar og økonomiansvarleg»: a list in words. */
export const listText = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} og ${items.at(-1)}`;

/** The months as a table and a tile write them. */
export const MND = [
  'jan.',
  'feb.',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'des.',
] as const;
/** «16. okt. 2026» from «2026-10-16…»: the one way a day is written in lists; '' without one. */
export const dag = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[3])}. ${MND[Number(m[2]) - 1]} ${m[1]}` : '';
};
const OSLO = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Oslo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The same from a moment: the day it was in Oslo. */
export const shortDate = (iso: string) => dag(OSLO.format(new Date(iso)));
/** «26. des.»: the year only when the day is half a year away or more. A time is the day it was in Oslo. */
export const kortDag = (iso: string | null | undefined, now = new Date()) => {
  if (!iso) return '';
  const day = iso.length > 10 ? OSLO.format(new Date(iso)) : iso;
  const far = Math.abs(Date.parse(day) - Date.parse(OSLO.format(now))) >= 183 * 86_400_000;
  return far ? dag(day) : dag(day).replace(/ \d{4}$/, '');
};
/** «14.32», as Norwegian writes the time. */
export const klokke = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
