// The A4 sheet of a client's report (2.24, the concept's `teiknArk`), composed on the server so the server,
// not the browser, decides what the sheet may hold. Pure: it takes the items as the builder has them and
// what the latest released round and the conversations of the included items may say, and gives the
// texts of every ticked section. The note «Til oss» is never an input. From a conversation the sheet says
// at most «ein samtale med leiinga» and its day: no role, no name, no counts of its ratings (decision of
// 08.12). It is written as a document in report-doc-compose.ts; what somebody changes there is theirs (2.43).
// Eitt språk (2.29): the levels and the zone in the words of the portal's set, and the round's number as
// the client gets it (points, or the share of answers with high risk). The setting is on the sheet, so the
// fingerprint of the print sheet (the read-through mark) changes with it.
import type { Level } from './insight-input.js';
import {
  type Area,
  areaName,
  DUES,
  type Due,
  KJELDE,
  NAAR,
  NO_DUE,
  sortAreas,
  type Section,
  type Status,
} from './report-input.js';
import { listText } from './report-draft.js';
import { longDay, type SinceView } from './report-since.js';
import { VARDAHEI_CONTACT } from '../reports/contact.js';
import { byGroup, lastSeen, type Point } from '../plans/tech-checks.js';
import {
  type DocSprak,
  levelWord,
  lower,
  type Ordsett,
  poengText,
  riskText,
  zoneWord,
} from './sprak-ord.js';

const LEVELS: readonly Level[] = ['kritisk', 'bor', 'ok'];

export interface SheetItem {
  id: string;
  origin: keyof typeof KJELDE;
  level: Level;
  area: Area;
  due: Due | null;
  title: string;
  action: string;
  comment: string;
  status: Status;
  /** In the report: ticked «med» and its source still gives it. */
  active: boolean;
  /** The round a theme or a finding is of; the day of the conversation a question is of. */
  round: string | null;
  talk: { id: string; held_on: string | null } | null;
  /** Internal grouping key only. No document metadata is printed. */
  document?: string | null;
  /** The technical review a finding is of (2.30), with its control points. */
  review?: {
    id: string;
    held_on: string | null;
    points: readonly Point[];
    /** What the review says is in order, and what nobody could check: a line each. */
    in_order?: string;
    unchecked?: string;
  } | null;
}
export interface SheetRound {
  id: string;
  name: string;
  closed: string | null;
  respondents: number | null;
  zone: number | null;
  mean: number | null;
  /** The share of answers with high risk. */
  critical: number | null;
}
export interface SheetInput {
  client: string;
  now: Date;
  sections: Record<Section, boolean>;
  items: readonly SheetItem[];
  /** The client's latest released round (Nøkkeltal), and every round an item is of. */
  latest: SheetRound | null;
  rounds: ReadonlyMap<string, SheetRound>;
  k: number;
  /** As it was before the report was a document (2.43): the fingerprint of one that is out holds. */
  legacy?: boolean;
  /** The portal's words and what the client gets (Innstillingar). */
  sprak: DocSprak;
  /** What became of the report before; null when there is none. */
  since?: SinceView | null;
  /** What comes after the report (2.42). */
  next?: { planned: boolean; meeting: string | null };
}
export interface SheetBlock {
  item: string;
  title: string;
  source: string;
  level: Level;
  /** Null: there is none yet. */
  comment: string | null;
  /** Always false; it is in the fingerprint of the reports that are out. */
  draft: false;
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
const K_WORDS = ['null', 'eitt', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti'];

/** «14. november» (with the year when asked) from «2026-11-14». */
function day(iso: string, year: boolean) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${MONTHS[(m ?? 1) - 1]}${year ? ` ${y}` : ''}`;
}
/** «Desember 2026» in Oslo. */
function monthOf(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? 1);
  const name = MONTHS[m - 1] ?? '';
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${parts.find((p) => p.type === 'year')?.value ?? ''}`;
}
const byLevel = (a: SheetItem, b: SheetItem) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);
const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const EMPTY = 'Ingen funn er med i rapporten enno.';
/** The lines of a text somebody wrote as a list, each once. */
const linesOf = (texts: readonly (string | undefined)[]) => [
  ...new Set(
    texts.flatMap((t) =>
      (t ?? '')
        .split('\n')
        .map((l) => l.replace(/^\s*(?:[-*•☐□▢]\s+|\d+[.)]\s+)?/u, '').trim())
        .filter(Boolean),
    ),
  ),
];

/** What the report is about: every finding that is in it. A report that was saved before it could be edited (2.43)
 * was the approved ones of the ticked sections; it stays that sheet. */
export function activeItems(input: Pick<SheetInput, 'items' | 'sections' | 'legacy'>) {
  return input.items.filter(
    (h) =>
      h.active &&
      (!input.legacy ||
        ((h.level === 'ok' ? input.sections.bra : input.sections.funn) &&
          h.status === 'godkjend' &&
          h.comment.trim() !== '')),
  );
}

/** The concept's «2 punkt må følgjast opp, 1 bør rettast, og 3 er i orden», without the parts that are
 * none: «1 punkt må følgjast opp og 2 er i orden». Another set of words says its word (Eitt språk):
 * «2 punkt: raud, 1: gul, 1: grøn». */
function countsText(count: (level: Level) => number, ordsett: Ordsett) {
  const levels = LEVELS.filter((level) => count(level) > 0);
  if (!levels.length) return '';
  if (ordsett !== 'handling')
    return `${levels
      .map((l, i) => `${count(l)}${i ? '' : ' punkt'}: ${lower(levelWord(l, ordsett))}`)
      .join(', ')}.`;
  const parts = levels.map(
    (l) => `${count(l)} ${l === 'ok' ? 'er ' : ''}${lower(levelWord(l, ordsett))}`,
  );
  parts[0] = parts[0]!.replace(/^(\d+) /, '$1 punkt ');
  return parts.length === 3 ? `${parts[0]}, ${parts[1]}, og ${parts[2]}.` : `${listText(parts)}.`;
}

export function composeSheet(input: SheetInput) {
  const a = activeItems(input);
  const { ordsett, kunde } = input.sprak;
  const funn = a.filter((h) => h.level !== 'ok');
  const bra = a.filter((h) => h.level === 'ok');
  const count = (n: Level) => a.filter((h) => h.level === n).length;
  const block = (h: SheetItem): SheetBlock => ({
    item: h.id,
    title: h.title,
    source: `${KJELDE[h.origin]} · ${levelWord(h.level, ordsett)}`,
    level: h.level,
    comment: h.comment.trim() ? h.comment : null,
    draft: false,
  });
  // The rounds and conversations the included items are of, oldest first.
  const roundIds = [
    ...new Set(a.flatMap((h) => (h.origin === 'runde' && h.round ? [h.round] : []))),
  ];
  const rounds = roundIds
    .flatMap((id) => input.rounds.get(id) ?? [])
    .sort((x, y) => (x.closed ?? '').localeCompare(y.closed ?? ''));
  const talks = [
    ...new Map(
      a.flatMap((h) => (h.origin === 'samtale' && h.talk ? [[h.talk.id, h.talk]] : [])),
    ).values(),
  ].sort((x, y) => (x.held_on ?? '').localeCompare(y.held_on ?? ''));

  const documents = new Set(
    a.flatMap((h) => (h.origin === 'dok' && h.document ? [h.document] : [])),
  ).size;
  const material = documents
    ? `${documents === 1 ? 'eitt' : documents} dokument frå den tekniske kartlegginga`
    : null;

  const reviews = [
    ...new Map(a.flatMap((h) => (h.review ? [[h.review.id, h.review]] : []))).values(),
  ].sort((x, y) => (x.held_on ?? '').localeCompare(y.held_on ?? ''));
  // What was looked at, by group, over the reviews the report uses: each point as it was seen last. The key is
  // there only when there is such a review: a sheet without one is the same sheet, with the same
  // fingerprint, as before 2.30. A list nobody has answered says nothing about what was controlled.
  const seen = input.sections.tal ? byGroup(lastSeen(reviews.map((r) => r.points))) : [];
  const kontroll = seen.some((c) => c.ok || c.avvik)
    ? seen.map(({ group, ...c }) => ({ area: group, ...c }))
    : null;

  let samandrag: string | null = null;
  if (input.sections.samandrag) {
    if (!a.length) samandrag = input.legacy ? EMPTY : null;
    else {
      const sources = [
        ...(rounds.length === 1 && rounds[0]!.respondents !== null
          ? [`svar frå ${rounds[0]!.respondents} tilsette`]
          : rounds.length
            ? ['svar frå tilsette']
            : []),
        ...(talks.length === 1
          ? ['ein samtale med leiinga']
          : talks.length
            ? [`${talks.length} samtalar med leiinga`]
            : []),
        ...(reviews.length === 1
          ? ['ein teknisk gjennomgang']
          : reviews.length
            ? [`${reviews.length} tekniske gjennomgangar`]
            : []),
        ...(material ? [material] : []),
      ];
      // The most serious, and of those the most urgent; among equals the order somebody put them in.
      const urgent = (h: SheetItem) => (h.due ? DUES.indexOf(h.due) : DUES.length);
      const first = [...funn].sort((x, y) => byLevel(x, y) || urgent(x) - urgent(y))[0];
      samandrag = [
        sources.length ? `Rapporten byggjer på ${listText(sources)}.` : '',
        countsText(count, ordsett),
        first ? `Det viktigaste først: ${first.title.replace(/[.!?]$/, '')}.` : '',
        (input.sections.endring && input.since?.good) || '',
      ]
        .filter(Boolean)
        .join(' ');
    }
  }

  const latest = input.latest;
  const zoned = latest && latest.zone !== null ? latest : null;
  // Under the word, the round's number as the client gets it: points, or the share with high risk.
  const note = !zoned
    ? null
    : kunde === 'poeng'
      ? zoned.mean !== null
        ? poengText(zoned.mean)
        : null
      : zoned.critical !== null
        ? riskText(zoned.critical)
        : null;
  const was = input.since?.rows.find((r) => r.key === latest?.id);
  const before = was && zoned ? { text: was.before, when: was.before_when } : null;
  const tal = input.sections.tal
    ? {
        zone: latest?.zone ?? null,
        zone_label: ordsett === 'farge' ? 'Sone i kartlegginga' : 'Samla vurdering i kartlegginga',
        zone_word: zoned ? zoneWord(zoned.zone!, ordsett) : '–',
        zone_note: note,
        respondents: latest?.respondents ?? null,
        /** The same number in the round before, when the client has had a report since (2.42). */
        ...(before ? { zone_before: before } : {}),
        follow: count('kritisk') + count('bor'),
      }
    : null;

  const tiltak = input.sections.tiltak
    ? [...DUES, null].flatMap((due) =>
        funn
          .filter((h) => h.due === due && h.action.trim())
          .sort(byLevel)
          .map((h) => ({
            item: h.id,
            due: due ? NAAR[due] : NO_DUE,
            area: areaName(h.area),
            action: h.action.trim(),
          })),
      )
    : [];

  const groups = input.sections.funn
    ? sortAreas(funn.map((h) => h.area)).map((area) => {
        const list = funn.filter((h) => h.area === area).sort(byLevel);
        return { area, title: areaName(area), blocks: list.map(block) };
      })
    : [];

  let grunnlag: string | null = null;
  if (input.sections.grunnlag) {
    // What the report rests on: every round a number of it comes from (Nøkkeltal is of the latest one),
    // and each conversation by its day only.
    const used = [...rounds];
    if (tal && latest && !used.some((r) => r.id === latest.id)) used.push(latest);
    const parts: { text: string; day: string | null }[] = [
      ...used.map((r) => ({
        text: `kartlegginga «${r.name}» blant dei tilsette (${[
          r.respondents !== null ? `${r.respondents} svar` : '',
          r.closed ? 'avslutta {day}' : '',
        ]
          .filter(Boolean)
          .join(', ')})`.replace(' ()', ''),
        day: r.closed,
      })),
      ...talks.map((t) => ({
        text: t.held_on ? 'ein samtale med leiinga {day}' : 'ein samtale med leiinga',
        day: t.held_on,
      })),
      ...reviews.map((r) => ({
        text: r.held_on ? 'ein teknisk gjennomgang {day}' : 'ein teknisk gjennomgang',
        day: r.held_on,
      })),
      ...(material ? [{ text: material, day: null }] : []),
    ];
    // The year once, at the last day — and at every day of another year.
    const lastDay = parts.reduce<number>((n, p, i) => (p.day ? i : n), -1);
    const lastYear = parts[lastDay]?.day?.slice(0, 4);
    const said = parts.map((p, i) =>
      p.day
        ? p.text.replace('{day}', day(p.day, i === lastDay || p.day.slice(0, 4) !== lastYear))
        : p.text,
    );
    grunnlag = said.length
      ? [
          `${capital(listText(said))}.`,
          ...(used.length
            ? [
                `Svar frå tilsette er viste samla. Grupper under ${K_WORDS[input.k] ?? input.k} personar er ikkje med.`,
              ]
            : []),
        ].join(' ')
      : input.legacy
        ? EMPTY
        : null;
  }

  // The keys of 2.41 are there only when they have something to say: a sheet without them has the fingerprint it
  // had before.
  const orden = input.sections.bra ? linesOf(reviews.map((r) => r.in_order)) : [];
  const uvisst = input.sections.uvisst ? linesOf(reviews.map((r) => r.unchecked)) : [];
  const { next } = input;
  const vidare =
    input.sections.vidare && next && a.length
      ? {
          text: [
            next.planned
              ? 'Tiltaka følgjer vi opp i ein tiltaksplan, med ansvar og frist for kvart av dei.'
              : '',
            next.meeting
              ? `Neste statusmøte er ${longDay(next.meeting)}.`
              : 'Vi går gjerne gjennom rapporten saman med dykk, så de kan velje kva som skal gjerast først.',
          ]
            .filter(Boolean)
            .join(' '),
          contact: VARDAHEI_CONTACT,
        }
      : null;
  return {
    title: `IT-status for ${input.client}`,
    meta: [input.client, monthOf(input.now)].join(' · '),
    samandrag,
    tal,
    ...(kontroll ? { kontroll } : {}),
    ...(input.sections.endring && input.since ? { endring: input.since } : {}),
    tiltak: tiltak.length ? tiltak : null,
    funn: groups.length ? groups : null,
    bra: input.sections.bra && bra.length ? bra.map(block) : null,
    ...(orden.length ? { orden } : {}),
    ...(uvisst.length ? { uvisst } : {}),
    ...(vidare ? { vidare } : {}),
    grunnlag,
    footer: ['Vardahei IT', `IT-status · ${input.client}`] as const,
    print: true,
    sprak: { ordsett, kunde },
  };
}
export type Sheet = ReturnType<typeof composeSheet>;
