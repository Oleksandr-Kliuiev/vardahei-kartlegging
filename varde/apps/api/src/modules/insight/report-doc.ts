// The state of an edited report (2.43), pure: what is kept beside the report, what the document is now that the
// sources may say something else, and what an edit of it means for the findings behind it.
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  canonical,
  type DocNode,
  drop,
  headings,
  itemOf,
  keyOf,
  merge,
  partOf,
  units,
  withKeys,
} from '@varde/schema/report-doc';
import { SECTIONS, type Section } from './report-input.js';

/** `doc`: as somebody has it, with what is not shown now too: a part that is switched off, a finding that is taken
 * out; it comes back as it was left. `base`: what the server wrote when it was saved, to see who changed what since.
 * `seen`: of each block that is somebody's own, a fingerprint of what the server would have written there when it
 * was: when that is another now, the numbers behind the words have changed. */
export interface State {
  format: 1;
  doc: DocNode;
  base: DocNode;
  seen: Record<string, string>;
  /** Fingerprints of what the server has written in a block before, the last ones: put back with «Angre», such a text
   * is still the server's, and follows the numbers. */
  old?: Record<string, string[]>;
}
export const stateOf = (json: Prisma.JsonValue | null): State | null =>
  (json as { format?: unknown } | null)?.format === 1 ? (json as unknown as State) : null;

export const hashOf = (doc: DocNode) =>
  createHash('sha256').update(canonical(doc)).digest('hex').slice(0, 32);
const hash = (n: DocNode) => createHash('sha256').update(canonical(n)).digest('hex').slice(0, 16);

const SECTION = new Set<string>(SECTIONS);
export const sectionOf = (n: DocNode): Section | null => {
  const part = partOf(keyOf(n) ?? '');
  return SECTION.has(part) ? (part as Section) : null;
};
/** A finding that is taken out of the report, or a section that is switched off, goes with what was written in it. */
export function without(doc: DocNode, items: ReadonlySet<string>, on: Record<Section, boolean>) {
  const keep = (n: DocNode) => {
    const item = itemOf(n);
    const section = sectionOf(n);
    return (!item || items.has(item)) && (!section || on[section]);
  };
  return { ...doc, content: (doc.content ?? []).filter(keep) };
}

/** A block that says again what the server once wrote there is nobody's own: it says what the server writes now. A
 * finding is not looked at, for what is written in it is the finding's. */
export function followed(doc: DocNode, state: State | null, base: DocNode): DocNode {
  if (!state) return doc;
  const [was, now] = [units(state.base), units(base)];
  const content = (doc.content ?? []).map((n) => {
    const key = keyOf(n);
    const written = key && !itemOf(n) ? now.get(key) : undefined;
    if (!written || canonical(written) === canonical(n)) return n;
    const mine = hash(n);
    const before = was.get(key!);
    return (before && hash(before) === mine) || state.old?.[key!]?.includes(mine) ? written : n;
  });
  return { ...doc, content };
}

export type Shown = (doc: DocNode) => DocNode;
/** `now` is what is left of `kept` to see and edit; with what is kept beside it put back in its place. */
export const whole = (shown: Shown, now: DocNode, kept: DocNode) =>
  merge(shown(kept), now, kept).doc;

/** The blocks that say something else than the server would, those of them whose source has moved on, and those that
 * somebody has taken away. */
export function ownOf(doc: DocNode, auto: DocNode, seen: Record<string, string> = {}) {
  const [written, here] = [units(auto), units(doc)];
  const own: string[] = [];
  const moved: string[] = [];
  const gone = [...written.keys()].filter((k) => !here.has(k));
  for (const [k, n] of here) {
    const a = written.get(k);
    if (!a || canonical(a) === canonical(n)) continue;
    own.push(k);
    if (seen[k] && seen[k] !== hash(a)) moved.push(k);
  }
  return { own, moved, gone };
}

export interface Placed {
  due?: string;
  area?: string;
  level?: string;
}
/** Where a finding is put says what it is: a measure moved in under another time, a finding under another area, is of
 * that time and that area. Put back with «Angre», both are as they were, its level too. By the keys of the headings. */
export function placed(before: DocNode, after: DocNode): Map<string, Placed> {
  const [was, is] = [before.content ?? [], after.content ?? []];
  const [wasIn, isIn] = [headings(was), headings(is)];
  const there = new Set(is.map(keyOf));
  const old = new Map(
    was.flatMap((n) => (itemOf(n) ? [[`${n.type}:${itemOf(n)}`, n] as const] : [])),
  );
  const out = new Map<string, Placed>();
  for (const n of is) {
    const [item, key] = [itemOf(n), keyOf(n)];
    const o = item ? old.get(`${n.type}:${item}`) : undefined;
    if (!item || !key || !o || (n.type !== 'rad' && n.type !== 'funn')) continue;
    const say = (p: Placed) => out.set(item, { ...out.get(item), ...p });
    const level = n.attrs?.nivaa;
    if (n.type === 'funn' && typeof level === 'string' && level !== o.attrs?.nivaa) say({ level });
    const [from, to] = [wasIn.get(keyOf(o)!) ?? null, isIn.get(key) ?? null];
    // A heading that was deleted moves nothing; one that is gone because the finding has its old key again does.
    if (!to || to === from || (from && !there.has(from) && key === keyOf(o))) continue;
    if (n.type === 'rad' && to.startsWith('tiltak/')) say({ due: to });
    if (n.type === 'funn' && to.startsWith('funn/')) say({ area: to });
  }
  return out;
}
/** The text is right as it is, whatever has changed behind it: said of these blocks, it is not said again. */
export function accepted(state: State, auto: DocNode, keys: readonly string[]): State {
  const written = units(auto);
  const seen = Object.fromEntries(
    keys.flatMap((k) => (written.has(k) ? [[k, hash(written.get(k)!)] as const] : [])),
  );
  return { ...state, seen: { ...state.seen, ...seen } };
}

/** The findings an edit takes out of the report: one whose text is deleted, with its measure in the table; one that
 * is left nowhere. Where the whole part is deleted, the part is switched off, and its findings are still chosen. */
export function takenOut(before: DocNode, after: DocNode): Set<string> {
  const parts = new Set((after.content ?? []).map(sectionOf));
  const text = (n: DocNode) => n.type === 'funn';
  const left = new Set((after.content ?? []).map(itemOf));
  const told = new Set((after.content ?? []).filter(text).map(itemOf));
  return new Set(
    (before.content ?? []).flatMap((n) => {
      const item = itemOf(n);
      const there = !item || (text(n) ? told : left).has(item);
      return there || !parts.has(sectionOf(n)) ? [] : [item];
    }),
  );
}

/** What to keep of `doc`; null when it says no more than the server writes by itself. `all`: the two of them with what
 * is not shown now. */
export function stateFor(
  doc: DocNode,
  auto: DocNode,
  kept: Pick<State, 'seen' | 'old' | 'base'> | null = null,
  was?: DocNode,
  all: Pick<State, 'doc' | 'base'> = { doc, base: auto },
) {
  if (canonical(all.doc) === canonical(all.base)) return null;
  const [then, written] = [was ? units(was) : null, units(auto)];
  const now = units(doc);
  const before = kept?.seen ?? {};
  const own = ownOf(doc, auto).own.map((k) => {
    const old = then?.get(k);
    const untouched = !!old && canonical(old) === canonical(now.get(k)!);
    return [k, (untouched && before[k]) || hash(written.get(k)!)] as const;
  });
  const away = [...units(all.doc).keys()].filter((k) => !now.has(k) && before[k]);
  const seen = Object.fromEntries([...own, ...away.map((k) => [k, before[k]!] as const)]);
  const base = units(all.base);
  const old: Record<string, string[]> = {};
  for (const [k, n] of units(kept?.base ?? auto)) {
    if (itemOf(n)) continue;
    const written = base.get(k);
    const last = written && canonical(written) !== canonical(n) ? [hash(n)] : [];
    const list = [...new Set([...last, ...(kept?.old?.[k] ?? [])])].slice(0, 8);
    if (list.length) old[k] = list;
  }
  return { format: 1, ...all, seen, ...(Object.keys(old).length ? { old } : {}) } satisfies State;
}

/** Without the findings that are deleted from the report, with their source or by hand; null when there is nothing of
 * them in it. */
export function forgotten(state: State, items: ReadonlySet<string>): State | null {
  const gone = (n: DocNode) => !!itemOf(n) && !items.has(itemOf(n)!);
  const all = [...(state.doc.content ?? []), ...(state.base.content ?? [])].filter(gone);
  if (!all.length) return null;
  const keys = new Set(all.map(keyOf));
  const clean = (d: DocNode) => ({ ...d, content: (d.content ?? []).filter((n) => !gone(n)) });
  return {
    ...state,
    doc: clean(state.doc),
    base: clean(state.base),
    seen: Object.fromEntries(Object.entries(state.seen).filter(([k]) => !keys.has(k))),
  };
}
/** Somebody has done something to a block of this finding on the sheet. */
export const touched = (state: State | null, item: string) =>
  !!state &&
  canonical({
    type: 'doc',
    content: (state.doc.content ?? []).filter((n) => itemOf(n) === item),
  }) !==
    canonical({
      type: 'doc',
      content: (state.base.content ?? []).filter((n) => itemOf(n) === item),
    });

/** Keys for what is new, and no finding of another report. */
export function owned(doc: DocNode, items: ReadonlySet<string>): DocNode {
  const content = (doc.content ?? []).map((n) => {
    const item = itemOf(n);
    if (!item || items.has(item)) return n;
    const attrs: Record<string, unknown> = { ...n.attrs };
    delete attrs.item;
    delete attrs.key;
    return { ...n, attrs };
  });
  return withKeys({ ...doc, content }, () => `e/${randomUUID().slice(0, 13)}`);
}

/** The comment of a finding as the server writes it, whatever stands there: «Skriv forslag» gives a new one. */
export function rewritten(state: State, items: ReadonlySet<string>, whole = false): State {
  if (whole) {
    // As it was written, in the place somebody has put it: then it follows what is written now.
    const auto = units(state.base);
    const back = (n: DocNode) => (items.has(itemOf(n) ?? '') ? (auto.get(keyOf(n)!) ?? n) : n);
    return { ...state, doc: { ...state.doc, content: (state.doc.content ?? []).map(back) } };
  }
  const written = units(state.base);
  const content = (state.doc.content ?? []).map((n) => {
    if (n.type !== 'funn' || !items.has(itemOf(n) ?? '')) return n;
    const words = written.get(keyOf(n)!)?.content?.find((c) => c.type === 'kom');
    if (!words) return n;
    const inside = n.content ?? [];
    return inside.some((c) => c.type === 'kom')
      ? { ...n, content: inside.map((c) => (c.type === 'kom' ? words : c)) }
      : { ...n, content: [...inside, words] };
  });
  return { ...state, doc: { ...state.doc, content } };
}

/** The document now: the one kept, with what the sources say since. */
export const nowOf = (state: Pick<State, 'doc' | 'base'>, auto: DocNode) =>
  merge(state.base, state.doc, auto).doc;
/** As the server writes them: `keys` are put back where they belong. */
export const reset = (state: Pick<State, 'doc' | 'base'>, auto: DocNode, keys: readonly string[]) =>
  merge(drop(state.base, keys), drop(state.doc, keys), auto).doc;

/** The day on the sheet is no change of what it says. */
export const news = (now: DocNode, saved: DocNode) =>
  hashOf(drop(now, ['ramme/meta'])) !== hashOf(drop(saved, ['ramme/meta']));
