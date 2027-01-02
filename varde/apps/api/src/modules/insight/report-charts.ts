// The charts Varde draws itself (2.45): what a chart in a report or on a slide shows when its numbers come from the
// portal. Pure: it takes the sheet with every part on, the released rounds and the count of the plan, and gives the
// rows of each chart; one with nothing to show is not there. Like the sheet, it holds released numbers of the client only,
// in the portal's words, and points or shares as the client gets them (Eitt språk, 2.29).
import { type Graf, GRAF_ORD, type Grafar } from '@varde/schema/report-graf';
import { LEVELS } from './insight-input.js';
import { DUES, NAAR, NO_DUE } from './report-input.js';
import type { Sheet } from './report-sheet.js';
import { levelWord, poengOf } from './sprak-ord.js';
import { PLAN_STATUS, type PlanStatus } from '../plans/plan-input.js';

/** A released round of one survey as a point in time. */
export interface ChartRound {
  name: string;
  closed: string | null;
  mean: number | null;
  critical: number | null;
}
export interface ChartInput {
  /** With every part on: a chart of the findings is there also when their text is not in the report. */
  sheet: Sheet;
  /** The scored questions of the round that says how the client stands. */
  themes: readonly { label: string; mean: number | null; critical: number | null }[];
  /** That round and the comparable ones before it, oldest first. */
  trend: readonly ChartRound[];
  plan: Partial<Record<PlanStatus, number>>;
}
const LEVEL_COLOR = { kritisk: 'raud', bor: 'gul', ok: 'gron' } as const;
const PLAN: readonly (readonly [PlanStatus, Graf['fargar'][number]])[] = [
  ['done', 'gron'],
  ['doing', 'blaa'],
  ['open', 'graa'],
  ['accepted', 'lyng'],
];
const MONTH = [
  ...['jan.', 'feb.', 'mars', 'april', 'mai', 'juni'],
  ...['juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'],
];
/** «nov. 2026»: under a point in time. */
const when = (r: ChartRound) => {
  const [y, m] = (r.closed ?? '').split('-').map(Number);
  return y && m ? `${MONTH[m - 1]} ${y}` : r.name;
};

export function composeCharts({ sheet, themes, trend, plan }: ChartInput): Grafar {
  const { ordsett, kunde } = sheet.sprak;
  const points = kunde === 'poeng';
  const scale = points ? { eining: '', maks: 100 } : { eining: '%', maks: 100 };
  const score = (r: { mean: number | null; critical: number | null }) =>
    points
      ? r.mean === null
        ? null
        : poengOf(r.mean)
      : r.critical === null
        ? null
        : Math.round(r.critical * 100);
  const how = points ? GRAF_ORD.poeng : GRAF_ORD.risiko;
  const base = { merknad: '', eining: '', maks: null };
  const out: Grafar = {};

  const blocks = [...(sheet.funn ?? []).flatMap((g) => g.blocks), ...(sheet.bra ?? [])];
  const levels = LEVELS.map((l) => [l, blocks.filter((b) => b.level === l).length] as const);
  const there = levels.filter(([, n]) => n > 0);
  if (there.length)
    out.niva = {
      ...base,
      form: 'ring',
      tittel: GRAF_ORD.niva,
      serier: ['Funn'],
      fargar: there.map(([l]) => LEVEL_COLOR[l]),
      rader: there.map(([l, n]) => [levelWord(l, ordsett), n]),
    };
  if (sheet.funn?.length)
    out.omrade = {
      ...base,
      form: 'stabla',
      tittel: GRAF_ORD.omrade,
      serier: [levelWord('kritisk', ordsett), levelWord('bor', ordsett)],
      fargar: ['raud', 'gul'],
      rader: sheet.funn.map((g) => [
        g.title,
        g.blocks.filter((b) => b.level === 'kritisk').length,
        g.blocks.filter((b) => b.level === 'bor').length,
      ]),
    };
  if (sheet.tiltak?.length) {
    const words = [...DUES.map((d) => NAAR[d]), NO_DUE];
    out.frist = {
      ...base,
      form: 'kolonne',
      tittel: GRAF_ORD.frist,
      serier: ['Tiltak'],
      fargar: ['blaa'],
      rader: words.flatMap((w): Graf['rader'] => {
        const n = sheet.tiltak!.filter((t) => t.due === w).length;
        return n || w !== NO_DUE ? [[w, n]] : [];
      }),
    };
  }
  if (sheet.kontroll)
    out.kontroll = {
      ...base,
      form: 'stabla',
      tittel: GRAF_ORD.kontroll,
      serier: ['I orden', 'Avvik', 'Ikkje kontrollert'],
      fargar: ['gron', 'raud', 'graa'],
      rader: sheet.kontroll.map((k) => [k.area, k.ok, k.avvik, k.ukjent]),
    };
  const scored = themes
    .map((t) => [t.label, score(t)] as const)
    .filter((t): t is readonly [string, number] => t[1] !== null)
    // What needs the most work first.
    .sort((a, b) => (points ? a[1] - b[1] : b[1] - a[1]));
  if (scored.length)
    out.tema = {
      ...base,
      ...scale,
      form: 'soyle',
      tittel: GRAF_ORD.tema,
      merknad: how,
      serier: [points ? 'Poeng' : 'Høg risiko'],
      fargar: ['blaa'],
      rader: scored.slice(0, 24).map(([label, n]) => [label, n]),
    };
  const over = trend.filter((r) => score(r) !== null);
  const last = over.at(-1);
  if (last)
    out.samla = {
      ...base,
      ...scale,
      form: 'maalar',
      tittel: points ? GRAF_ORD.samla : GRAF_ORD.samlaRisiko,
      merknad: how,
      serier: [points ? 'Poeng' : 'Høg risiko'],
      fargar: ['blaa'],
      rader: [[when(last), score(last)]],
    };
  if (over.length > 1)
    out.utvikling = {
      ...base,
      ...scale,
      form: 'linje',
      tittel: GRAF_ORD.utvikling,
      merknad: how,
      serier: [points ? 'Poeng' : 'Høg risiko'],
      fargar: ['blaa'],
      rader: over.map((r) => [when(r), score(r)]),
    };
  const planned = PLAN.filter(([s]) => plan[s]);
  if (planned.length)
    out.plan = {
      ...base,
      form: 'ring',
      tittel: GRAF_ORD.plan,
      serier: ['Tiltak'],
      fargar: planned.map(([, f]) => f),
      rader: planned.map(([s]) => [PLAN_STATUS[s], plan[s]!]),
    };
  return out;
}
