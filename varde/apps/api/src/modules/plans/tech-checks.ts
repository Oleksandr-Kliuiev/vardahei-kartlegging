// The control points of a technical review (2.30). Every review has its own list: the reviews differ from
// client to client and from one time to the next, and nobody knows today what has to be looked at next year.
// A list is text people write — «# Gruppe», then one point per line — taken from a list of Vardahei's own,
// from an earlier review of the client, from the suggestion below, or from nothing. An answer
// belongs to the words it was given to: a point that is moved keeps it, one that is reworded only when a human
// says so. Between reviews a point is the same when its id or its words are.
// A point without an answer is «ikkje kontrollert»: no list says that something is in order because it was
// not mentioned.
import { randomUUID } from 'node:crypto';

export const CHECK_STATES = ['ok', 'avvik', 'ikkje_aktuelt'] as const;
export type CheckState = (typeof CHECK_STATES)[number];
export interface Line {
  group: string;
  text: string;
}
export interface Point extends Line {
  id: string;
  state: CheckState | null;
}
export const MAX_POINTS = 400;
export const MAX_LINE = 300;
/** A point before the first «#». */
const NO_GROUP = 'Kontrollpunkt';

/** Where one may start; not a rule. Copied into a list of one's own, it is changed there. */
export const SUGGESTED = `# Innlogging og tilgangar
Alle brukarar i Microsoft 365 har tofaktor (MFA)
Administratorkontoar er skilde frå vanlege brukarkontoar og har MFA
Alle har personleg konto, og kontoane til folk som har slutta, er stengde
Passord ligg i ein passordhaldar, ikkje i filer eller på lappar
Fjerntilgang er kjend, avgrensa og sikra med MFA

# Nettverk
Gjestenettet er skilt frå nettet til verksemda
Betaling, byggsystem og smarte einingar ligg i eigne nett, skilde frå PC-ane
Brannmuren er oppdatert, og berre naudsynte portar er opne mot internett
Berre dei som treng det, når administrasjonen av nettverksutstyret
Alle einingar i nettet er kjende

# PC-ar og einingar
Alle PC-ar og tenarar har eit operativsystem som får tryggleiksoppdateringar
Oppdateringar blir installerte automatisk, og nokon følgjer med på det
Alle PC-ar og tenarar har antivirus og overvaking mot angrep
Diskane på PC-ane er krypterte
PC-ane er styrte sentralt

# Backup og beredskap
Viktige data blir kopierte automatisk, og kopien er skild frå resten av nettet
E-post og filer i Microsoft 365 har eigen sikkerheitskopi
Gjenoppretting er testa det siste året
Det finst ein skriftleg plan for dataangrep og driftsstans

# Vanar og opplæring
Dei tilsette har fått opplæring i phishing det siste året
Alle veit kven dei melder frå til når dei mistenkjer eit angrep

# Programvare og lisensar
E-postdomenet er verna med SPF, DKIM og DMARC
Programma har gyldige lisensar og støtte frå leverandøren
Det finst oversikt over leverandørane og kva dei har tilgang til`;

/** The same words, whatever the case, the spaces and the punctuation. */
const same = (t: string) =>
  t
    .toLocaleLowerCase('nb')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A point in its group: «Døra er låst» in the main building is not the one in the annex. */
const place = (l: Line) => `${same(l.group)}|${same(l.text)}`;

/** A mark pasted along with a point: a bullet, a box, «1)», or «1.» before a capital — «1. etasje» is words. */
const MARK = /^(?:[-*•☐□▢]\s+|\d+\)\s+|\d+\.\s+(?=\p{Lu}))/u;
/** The points of a text; the same point twice in one group is one. */
export function parseList(text: string): Line[] {
  const out: Line[] = [];
  const seen = new Set<string>();
  let group = NO_GROUP;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const title = /^#+\s*(.*)$/.exec(line);
    if (title) {
      group = title[1]!.trim() || NO_GROUP;
      continue;
    }
    const point = { group, text: line.replace(MARK, '').trim() };
    if (!same(point.text) || seen.has(place(point))) continue;
    seen.add(place(point));
    out.push(point);
  }
  return out;
}

/** The text of a list, as `parseList` reads it back: groups in the order they first appear. */
export function listText(points: readonly Line[]): string {
  const groups = [...new Set(points.map((p) => p.group))];
  return groups
    .map((g) =>
      [
        ...(g === NO_GROUP && groups.length === 1 ? [] : [`# ${g}`]),
        ...points.filter((p) => p.group === g).map((p) => p.text),
      ].join('\n'),
    )
    .join('\n\n');
}

/** How much two sentences have in common: shared words over all words. */
function likeness(a: string, b: string) {
  const x = new Set(same(a).split(' '));
  const y = new Set(same(b).split(' '));
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared);
}

/** An answered point that is gone, and a new one much like it: perhaps the same, reworded. */
export interface Reworded {
  id: string;
  text: string;
  was: string;
  state: CheckState;
}
/** The points of an edited text. One whose words are unchanged keeps its id and its answer, also in another
 * group. Any other is new and unanswered: «Backup er testa» and «Backup er kryptert» are as alike as a
 * sentence and its correction, so no answer is ever moved by likeness. What looks reworded is told, and a
 * human says whether the answer still holds. */
export function mergeList(
  now: readonly Point[],
  lines: readonly Line[],
): { points: Point[]; reworded: Reworded[] } {
  const left = new Map(now.map((p) => [p.id, p]));
  const out: (Point | null)[] = lines.map(() => null);
  for (const alike of [
    (p: Point, l: Line) => place(p) === place(l),
    (p: Point, l: Line) => same(p.text) === same(l.text),
  ])
    for (const [i, l] of lines.entries()) {
      if (out[i]) continue;
      const kept = [...left.values()].find((p) => alike(p, l));
      if (!kept) continue;
      left.delete(kept.id);
      out[i] = { ...kept, ...l };
    }
  const points = out.map((p, i) => p ?? { id: randomUUID(), ...lines[i]!, state: null });
  const fresh = points.filter((_, i) => !out[i]);
  const pairs = [...left.values()]
    .flatMap((old) =>
      old.state === null ? [] : fresh.map((p) => ({ old, p, score: likeness(old.text, p.text) })),
    )
    .filter((x) => x.score >= 0.4)
    .sort((a, b) => b.score - a.score);
  const reworded: Reworded[] = [];
  const used = new Set<string>();
  for (const { old, p } of pairs) {
    if (used.has(old.id) || used.has(p.id)) continue;
    used.add(old.id).add(p.id);
    reworded.push({ id: p.id, text: p.text, was: old.text, state: old.state! });
  }
  return { points, reworded };
}

/** The stored points, without what is no point. */
export function readPoints(value: unknown): Point[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v: unknown) => {
    const p = (v ?? {}) as Partial<Record<keyof Point, unknown>>;
    if (typeof p.id !== 'string' || typeof p.text !== 'string') return [];
    return [
      {
        id: p.id,
        group: typeof p.group === 'string' ? p.group : NO_GROUP,
        text: p.text,
        state: (CHECK_STATES as readonly unknown[]).includes(p.state)
          ? (p.state as CheckState)
          : null,
      },
    ];
  });
}

export interface CheckCount {
  ok: number;
  avvik: number;
  /** Not looked at: neither in order nor a deviation, and never counted as one of them. */
  ukjent: number;
  /** The points that apply to the client. */
  total: number;
}
export function countPoints(points: readonly Pick<Point, 'state'>[]): CheckCount {
  const n = (s: CheckState | null) => points.filter((p) => p.state === s).length;
  return {
    ok: n('ok'),
    avvik: n('avvik'),
    ukjent: n(null),
    total: points.length - n('ikkje_aktuelt'),
  };
}
export function byGroup(points: readonly Point[]): ({ group: string } & CheckCount)[] {
  return [...new Set(points.map((p) => p.group))].flatMap((group) => {
    const c = countPoints(points.filter((p) => p.group === group));
    return c.total ? [{ group, ...c }] : [];
  });
}

/** Every point over several reviews, oldest first: its first and its last answer. The same point is the one
 * with the same id, else in the same group with the same words, else with the same words — and two points of
 * one review are never the same. */
function follow(reviews: readonly (readonly Point[])[]) {
  const known = new Map<string, number>();
  const all: { point: Point; answers: CheckState[]; latest: number }[] = [];
  for (const [i, review] of reviews.entries()) {
    const taken = new Set<number>();
    for (const p of review) {
      const names = [`id:${p.id}`, `place:${place(p)}`, `text:${same(p.text)}`];
      const at =
        names.map((n) => known.get(n)).find((x) => x !== undefined && !taken.has(x)) ?? all.length;
      taken.add(at);
      for (const n of names) known.set(n, at);
      const entry = (all[at] ??= { point: p, answers: [], latest: i });
      entry.point = p;
      entry.latest = i;
      if (p.state) entry.answers.push(p.state);
    }
  }
  return all;
}

/** What is known now: each point as it was seen last. One nobody has ever answered counts as not checked
 * while it stands in the latest review; one that was taken off the lists unanswered is forgotten. */
export function lastSeen(reviews: readonly (readonly Point[])[]): Point[] {
  return follow(reviews).flatMap(({ point, answers, latest }) => {
    const state = answers.at(-1) ?? null;
    return state === null && latest !== reviews.length - 1 ? [] : [{ ...point, state }];
  });
}

/** Of the points answered more than once — whatever lists they stood in — how many were in order the first
 * time, and how many the last. Only these can be compared: a longer list is no worse client. */
export function change(reviews: readonly (readonly Point[])[]) {
  const twice = follow(reviews)
    .map((e) => e.answers.filter((a) => a !== 'ikkje_aktuelt'))
    .filter((a) => a.length > 1);
  return {
    count: twice.length,
    before: twice.filter((a) => a[0] === 'ok').length,
    now: twice.filter((a) => a.at(-1) === 'ok').length,
  };
}

export interface Turned {
  fixed: Line[];
  lost: Line[];
}
/** The same points by name: those that were a deviation the first time and are in order now, and those that went
 * the other way. */
export function turned(reviews: readonly (readonly Point[])[]): Turned {
  const out: Turned = { fixed: [], lost: [] };
  for (const { point, answers } of follow(reviews)) {
    const said = answers.filter((a) => a !== 'ikkje_aktuelt');
    const first = said[0],
      last = said.at(-1);
    if (!first || !last || first === last) continue;
    out[last === 'ok' ? 'fixed' : 'lost'].push({ group: point.group, text: point.text });
  }
  return out;
}
