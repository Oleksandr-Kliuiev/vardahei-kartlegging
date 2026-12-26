// «Sidan førre rapport» on the client's report (2.41): what became of the points of the report before, and what
// was measured again. Pure. It says no more than is known: a point nobody measured again and nobody has a done
// measure for is «ikkje målt på nytt», one that was measured without a clear answer is «uvisst», and a survey
// finding that is gone is «ikkje lenger eit funn», never «i orden» — some may still answer as before, too few to
// tell a client about.
import type { Changes } from '../plans/plan-change.js';

export type Became = 'betre' | 'retta' | 'att' | 'uvisst' | 'ukjent';
export const BECAME: Record<Became, string> = {
  betre: 'Betre',
  retta: 'Retta',
  att: 'Står att',
  uvisst: 'Uvisst',
  ukjent: 'Ikkje målt på nytt',
};
const ORDER: readonly Became[] = ['retta', 'betre', 'att', 'uvisst', 'ukjent'];

/** A point of the report before, and how it stands. */
export interface Since {
  title: string;
  became: Became;
  /** What says so: «6 av 14»; empty when the word is all there is. */
  now: string;
  /** The round that says it. */
  where?: string;
  /** A point that stands, on another level than it was: less serious now, or more. */
  turn?: 'betre' | 'svakare';
}
const STANDS = { betre: 'Betre, men står att', svakare: 'Svakare enn sist' } as const;
export interface SinceInput {
  /** The day the report before was saved, «2026-05-04». */
  saved: string;
  points: readonly Since[];
  /** Points of this report that were not in the one before. */
  fresh: number;
  /** Surveys and control points measured since then. */
  changes: Changes | null;
}

const MONTHS = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember',
];
/** «3. desember 2026». */
export function longDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${MONTHS[(m ?? 1) - 1]} ${y}`;
}
/** «betre eller retta», or the one of them that there is. */
const better = (points: readonly Since[]) =>
  (['betre', 'retta'] as const).filter((b) => points.some((p) => p.became === b)).join(' eller ');
/** «6 er betre eller retta, 4 står att og 1 er ikkje målt på nytt», without the parts that are none. */
function counts(points: readonly Since[]) {
  const n = (...b: Became[]) => points.filter((p) => b.includes(p.became)).length;
  const done = n('betre', 'retta');
  const parts = [
    done && `${done} er ${better(points)}`,
    n('att') && `${n('att')} står att`,
    n('uvisst') && `${n('uvisst')} er uvisst`,
    n('ukjent') && `${n('ukjent')} er ikkje målt på nytt`,
  ].filter((p): p is string => !!p);
  return parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} og ${parts.at(-1)}`;
}

export function composeSince({ saved, points, fresh, changes }: SinceInput) {
  const done = points.filter((p) => p.became === 'betre' || p.became === 'retta').length;
  const line = [
    points.length
      ? points.length === 1
        ? `Det var eitt punkt å følgje opp i rapporten frå ${longDay(saved)}: ${BECAME[points[0]!.became].toLowerCase()}.`
        : `Av dei ${points.length} punkta i rapporten frå ${longDay(saved)}: ${counts(points)}.`
      : `Førre rapport er frå ${longDay(saved)}.`,
    fresh ? `${fresh} punkt i denne rapporten er ${fresh === 1 ? 'nytt' : 'nye'}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    line,
    /** For the summary; null when nothing is put right. */
    good:
      done && points.length > 1
        ? `Sidan førre rapport er ${done} av ${points.length} punkt ${better(points)}.`
        : null,
    rows:
      changes?.rows.map(({ key, what, before, before_when, now, now_when, turn, word }) => ({
        key,
        what,
        before,
        before_when,
        now,
        now_when,
        turn,
        word,
      })) ?? [],
    points: [...points]
      .sort((a, b) => ORDER.indexOf(a.became) - ORDER.indexOf(b.became))
      .map((p) => ({
        ...p,
        word: p.became === 'att' && p.turn ? STANDS[p.turn] : BECAME[p.became],
      })),
    note: changes?.note ?? null,
  };
}
export type SinceView = ReturnType<typeof composeSince>;
