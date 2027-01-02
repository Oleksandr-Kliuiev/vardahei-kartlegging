// A chart in a report or on a slide (2.45): what it shows, as the document keeps it. The numbers stand in the block
// itself, so a saved version is the same chart for ever. `kjelde` names the source in the portal the numbers come
// from; without one they are somebody's own. Everything is lists and plain values: a database that sorts the fields of
// an object would give the same chart another fingerprint. No dependencies, for the server and the editor both use it.

export const GRAF_FORMER = ['soyle', 'kolonne', 'stabla', 'linje', 'ring', 'maalar'] as const;
export type GrafForm = (typeof GRAF_FORMER)[number];

export const GRAF_KJELDER = [
  'niva',
  'omrade',
  'frist',
  'kontroll',
  'tema',
  'utvikling',
  'samla',
  'plan',
] as const;
export type GrafKjelde = (typeof GRAF_KJELDER)[number];

/** In the order the series get them: two that stand beside each other are told apart also by the colour-blind
 * (checked with the validator of the dataviz method). Grey is for what is not known, and is never given by itself. */
export const GRAF_FARGAR = ['blaa', 'oransje', 'gron', 'lyng', 'gul', 'raud', 'graa'] as const;
export type GrafFarge = (typeof GRAF_FARGAR)[number];

export type GrafRad = [namn: string, ...tal: (number | null)[]];
export interface Graf {
  form: GrafForm;
  kjelde: GrafKjelde | null;
  tittel: string;
  /** Under the title, small: what the numbers are of. */
  merknad: string;
  /** After each number: «%», «poeng». */
  eining: string;
  /** The top of the axis, when the scale has one of its own (0–100); else it follows the numbers. */
  maks: number | null;
  serier: string[];
  /** One per series; with a single series one per row, or one for all of them. */
  fargar: GrafFarge[];
  rader: GrafRad[];
}

export const GRAF_MAKS = { serier: 6, rader: 24, namn: 120, tittel: 160, eining: 12 } as const;

const line = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f]+/g, ' ')
        .trim()
        .slice(0, max)
    : '';
const tal = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12
    ? Math.round(v * 100) / 100
    : null;
const one = <T extends string>(list: readonly T[], v: unknown): T | null =>
  list.includes(v as T) ? (v as T) : null;

/** What is known of these attributes, each with a value the drawing understands. */
export function grafAv(attrs: Record<string, unknown> | undefined): Graf {
  const a = attrs ?? {};
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const serier = list(a.serier)
    .slice(0, GRAF_MAKS.serier)
    .map((s) => line(s, GRAF_MAKS.namn));
  const width = Math.max(1, serier.length);
  const rader = list(a.rader)
    .slice(0, GRAF_MAKS.rader)
    .map((r): GrafRad => {
      const [namn, ...rest] = list(r);
      return [line(namn, GRAF_MAKS.namn), ...Array.from({ length: width }, (_, i) => tal(rest[i]))];
    });
  const maks = tal(a.maks);
  const kjelde = one(GRAF_KJELDER, a.kjelde);
  return {
    // Without a form of its own, a chart of the portal has the one its source is best drawn in.
    form: one(GRAF_FORMER, a.form) ?? (kjelde ? GRAF_PASSAR[kjelde][0]! : 'soyle'),
    kjelde,
    tittel: line(a.tittel, GRAF_MAKS.tittel),
    merknad: line(a.merknad, GRAF_MAKS.tittel),
    eining: line(a.eining, GRAF_MAKS.eining),
    maks: maks !== null && maks > 0 ? maks : null,
    serier,
    fargar: list(a.fargar)
      .slice(0, Math.max(GRAF_MAKS.rader, GRAF_MAKS.serier))
      .map((f) => one(GRAF_FARGAR, f) ?? 'blaa'),
    rader,
  };
}
/** As the document keeps it: what says nothing is left out. */
export function grafAttrs(g: Graf): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(g).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length)),
  );
}

/** What is kept of a chart somebody sends. A title that is taken away on purpose stays away; one that was never written
 * is the source's own. */
export function reinGraf(attrs: Record<string, unknown>): Record<string, unknown> {
  const blank = (['tittel', 'merknad'] as const).filter((k) => attrs[k] === '');
  return { ...grafAttrs(grafAv(attrs)), ...Object.fromEntries(blank.map((k) => [k, ''])) };
}

/** The colour of a mark: by its series; where the rows are the parts of a whole, or there is one series, by its row. */
export function fargeAv(g: Graf, rad: number, serie = 0): GrafFarge {
  if (g.serier.length > 1) return g.fargar[serie] ?? GRAF_FARGAR[serie % 6]!;
  if (g.fargar.length > 1) return g.fargar[rad] ?? 'graa';
  if (g.form === 'ring') return g.fargar[rad] ?? GRAF_FARGAR[rad % 6]!;
  return g.fargar[0] ?? 'blaa';
}

/** Nothing to draw: no number at all, or a whole that is zero. */
export const grafTom = (g: Graf) =>
  !g.rader.some(([, ...t]) =>
    t.some((n) => n !== null && (g.form !== 'ring' && g.form !== 'stabla' ? true : n > 0)),
  );

/** «1 234,5»: a number as it is written in Norwegian. */
export function talTekst(n: number | null): string {
  if (n === null) return '–';
  const [whole, part] = String(Math.abs(n)).split('.');
  const grouped = whole!.length > 4 ? whole!.replace(/\B(?=(\d{3})+$)/g, '\u00a0') : whole!;
  return `${n < 0 ? '−' : ''}${grouped}${part ? `,${part}` : ''}`;
}
export const medEining = (g: Pick<Graf, 'eining'>, n: number | null) =>
  n === null || !g.eining ? talTekst(n) : `${talTekst(n)}\u00a0${g.eining}`;

/** The chart in words: for those who do not see it, and where only text goes (the handover). */
export function grafTekst(attrs: Record<string, unknown> | undefined): string {
  const g = grafAv(attrs);
  if (grafTom(g)) return g.tittel;
  const rows = g.rader.map(([namn, ...t]) => {
    const said =
      g.serier.length > 1
        ? t.map((n, i) => `${g.serier[i]} ${medEining(g, n)}`).join(', ')
        : medEining(g, t[0] ?? null);
    return namn ? `${namn}: ${said}` : said;
  });
  return [g.tittel, ...rows].filter(Boolean).join('\n');
}

/** What a source in the portal fills in; the form, and a title somebody has written, are the chart's own. */
export type GrafData = Omit<Graf, 'kjelde'>;
export type Grafar = Partial<Record<GrafKjelde, GrafData>>;

/** The forms that can show the numbers of a source: a whole in parts and a scale are not the same drawing. */
export const GRAF_PASSAR: Record<GrafKjelde, readonly GrafForm[]> = {
  niva: ['ring', 'soyle', 'kolonne'],
  omrade: ['stabla', 'soyle', 'kolonne'],
  frist: ['kolonne', 'soyle', 'ring'],
  kontroll: ['stabla', 'soyle', 'kolonne'],
  tema: ['soyle', 'kolonne'],
  samla: ['maalar'],
  utvikling: ['linje', 'kolonne'],
  plan: ['ring', 'soyle', 'kolonne'],
};
/** What Varde itself writes over and under a chart. It follows the source and the portal's words: points today may be
 * shares tomorrow, and a line that explains the other scale would be wrong. Anything else is somebody's own. */
export const GRAF_ORD = {
  niva: 'Funna i rapporten',
  omrade: 'Funn per område',
  frist: 'Når tiltaka bør gjerast',
  kontroll: 'Dette kontrollerte vi',
  tema: 'Svara frå dei tilsette, tema for tema',
  samla: 'Samla resultat i kartlegginga',
  samlaRisiko: 'Svar med høg risiko',
  utvikling: 'Utviklinga over tid',
  plan: 'Tiltaksplanen no',
  poeng: 'Poeng frå 0 til 100. Høgare er betre.',
  risiko: 'Del av svara med høg risiko. Lågare er betre.',
} as const;
const VARDE_SINE = new Set<string>(Object.values(GRAF_ORD));
/** The words of a chart that somebody has written, also when that is nothing at all. */
export const eigneOrd = (
  attrs: Record<string, unknown>,
): Partial<Record<'tittel' | 'merknad', string>> =>
  Object.fromEntries(
    (['tittel', 'merknad'] as const).flatMap((k) => {
      const v = attrs[k];
      return typeof v === 'string' && !VARDE_SINE.has(v) ? [[k, v]] : [];
    }),
  );
/** What stands around the chart, not in it. */
const RAMME = ['key', 'breidd', 'just'] as const;

/** The chart with the numbers of its source today. A source that has nothing to say any more leaves it empty. */
export function fyllGraf(attrs: Record<string, unknown>, grafar: Grafar): Record<string, unknown> {
  const g = grafAv(attrs);
  if (!g.kjelde) return attrs;
  const ramme = Object.fromEntries(
    RAMME.flatMap((k) => (attrs[k] === undefined || attrs[k] === null ? [] : [[k, attrs[k]]])),
  );
  const d = grafar[g.kjelde];
  if (!d) return { ...ramme, ...reinGraf({ ...attrs, serier: [], fargar: [], rader: [] }) };
  const form = GRAF_PASSAR[g.kjelde].includes(g.form) ? g.form : d.form;
  return { ...ramme, ...reinGraf({ ...d, kjelde: g.kjelde, form, ...eigneOrd(attrs) }) };
}
