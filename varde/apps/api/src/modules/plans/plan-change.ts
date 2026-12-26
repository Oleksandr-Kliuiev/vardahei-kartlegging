// «Dette har endra seg» on the sheet for the client: the proof that the work was worth it, and the other way when
// something slid. Pure. It says only what was measured twice — a survey against the one before it, and control
// points that were answered in more than one review — and nothing at all when nothing was. The numbers of a survey
// are those of its own report (released cells of the client), in the words the client gets.
import type { InsightService } from '../insight/insight.service.js';
import { type DocSprak, poengOf, poengText, riskText, zoneWord } from '../insight/sprak-ord.js';
import type { Turned } from './tech-checks.js';

type Survey = Awaited<ReturnType<InsightService['surveys']>>[number];
export type Turn = 'betre' | 'svakare' | 'likt';
export const TURN_WORD: Record<Turn, string> = {
  betre: 'Betre',
  svakare: 'Svakare',
  likt: 'Som før',
};
/** So many control points are named; the rest are counted. The sheet is a page, not a register. */
const NAMED = 12;

/** Higher is better. */
const turnOf = (before: number, now: number): Turn =>
  now === before ? 'likt' : now > before ? 'betre' : 'svakare';

function surveyRow(s: Survey, sprak: DocSprak) {
  const c = s.change;
  if (!c || s.zone.mean === null) return [];
  const row = { key: s.id, what: 'Svara frå dei tilsette', before_when: c.round, now_when: s.name };
  if (sprak.kunde === 'poeng')
    return [
      {
        ...row,
        before: poengText(c.before),
        now: poengText(c.now),
        turn: turnOf(poengOf(c.before), poengOf(c.now)),
      },
    ];
  // Without points the client sees the share of answers with high risk, so that is what is compared.
  if (c.before_critical === null || s.zone.critical === null) return [];
  const say = (zone: number | null, share: number) =>
    [zone === null ? null : zoneWord(zone, sprak.ordsett), riskText(share)]
      .filter(Boolean)
      .join(' · ');
  const percent = (share: number) => Math.round(share * 100);
  return [
    {
      ...row,
      before: say(c.before_zone, c.before_critical),
      now: say(s.zone.zone, s.zone.critical),
      turn: turnOf(-percent(c.before_critical), -percent(s.zone.critical)),
    },
  ];
}

export interface ChangeInput {
  surveys: readonly Survey[];
  sprak: DocSprak;
  /** Of the control points answered more than once. */
  checks: { count: number; before: number; now: number } | null;
  turned: Turned;
  /** When the control points were as they stood before; the plan goes back to the first time. */
  first?: string;
}

const named = (points: Turned['fixed']) => ({
  points: points.slice(0, NAMED).map((p) => p.text),
  more: Math.max(0, points.length - NAMED),
});

export function composeChanges({ surveys, sprak, checks, turned, first }: ChangeInput) {
  const asked = surveys.flatMap((s) => surveyRow(s, sprak));
  const rows = [
    ...(checks?.count
      ? [
          {
            key: 'kontroll',
            what: 'Kontrollpunkt vi har sett på fleire gonger',
            before: `${checks.before} av ${checks.count} i orden`,
            before_when: first ?? 'Første gong',
            now: `${checks.now} av ${checks.count} i orden`,
            now_when: 'Sist',
            turn: turnOf(checks.before, checks.now),
          },
        ]
      : []),
    ...asked,
  ].map((r) => ({ ...r, word: TURN_WORD[r.turn] }));
  if (!rows.length) return null;
  const only = (t: Turn) => rows.every((r) => r.turn === t);
  return {
    // Said as good news only when all of it is.
    title: only('betre') && !turned.lost.length ? 'Dette er blitt betre' : 'Dette har endra seg',
    rows,
    fixed: named(turned.fixed),
    lost: named(turned.lost),
    note: asked.length
      ? 'Det er ikkje nødvendigvis dei same personane som har svart begge gongene.'
      : null,
  };
}
export type Changes = NonNullable<ReturnType<typeof composeChanges>>;
