// The client's report as a document (2.43): a list of blocks somebody edits freely on the sheet, as JSON of the
// editor (ProseMirror). The server writes the document from the findings and the numbers; what a person changes is
// theirs from then on, and the rest goes on following the sources. That is a merge of three: what the server wrote
// last (`base`), what stands here (`mine`) and what the server would write now (`theirs`), block by block, by the
// block's key. The server and the editor use the same merge, so this file has no dependencies.
import { grafTekst } from './report-graf.js';

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export const keyOf = (n: DocNode): string | null =>
  typeof n.attrs?.key === 'string' && n.attrs.key ? n.attrs.key : null;
export const itemOf = (n: DocNode): string | null =>
  typeof n.attrs?.item === 'string' && n.attrs.item ? n.attrs.item : null;
/** «tiltak» of «tiltak/no/<item>»: which part of the report the server wrote a block for. */
export const partOf = (key: string): string => key.split('/')[0]!;

/** What the editor fills in by itself is no difference. */
const DEFAULTS: Record<string, unknown> = { colspan: 1, rowspan: 1, start: 1 };
function sparse(attrs: Record<string, unknown> | undefined) {
  const kept = Object.entries(attrs ?? {}).filter(
    ([k, v]) => v !== null && v !== undefined && v !== '' && DEFAULTS[k] !== v,
  );
  return kept.sort(([a], [b]) => (a < b ? -1 : 1));
}
/** The same document gives the same string, whatever order a database or an editor keeps its fields in. */
export function canonical(n: DocNode): string {
  return JSON.stringify([
    n.type,
    sparse(n.attrs),
    n.text ?? null,
    (n.marks ?? []).map((m) => [m.type, sparse(m.attrs)]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1)),
    (n.content ?? []).map(canonical),
  ]);
}
const same = (a: DocNode, b: DocNode) => a === b || canonical(a) === canonical(b);

/** The text of a block as it is read: paragraphs apart, lines under each other, list items with a dash. */
export function plain(n: DocNode | undefined): string {
  if (!n) return '';
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hardBreak') return '\n';
  if (n.type === 'graf') return grafTekst(n.attrs);
  const inside = n.content ?? [];
  if (inside.length && inside.every((c) => c.type === 'text' || c.type === 'hardBreak'))
    return inside.map(plain).join('');
  if (n.type === 'bulletList' || n.type === 'orderedList')
    return inside
      .map((li, i) => `${n.type === 'orderedList' ? `${i + 1}.` : '-'} ${plain(li)}`)
      .join('\n');
  if (n.type === 'tableRow') return inside.map(plain).join(' · ');
  if (n.type === 'table') return inside.map(plain).join('\n');
  return inside
    .map(plain)
    .filter((t) => t.trim())
    .join('\n\n');
}

export function* walk(n: DocNode): Generator<DocNode> {
  yield n;
  for (const c of n.content ?? []) yield* walk(c);
}
export function find(doc: DocNode, key: string): DocNode | undefined {
  for (const n of walk(doc)) if (keyOf(n) === key) return n;
  return undefined;
}
/** The blocks of the document with a key of their own, the outermost of each. */
export const units = (doc: DocNode): Map<string, DocNode> =>
  new Map((doc.content ?? []).flatMap((n) => (keyOf(n) ? [[keyOf(n)!, n] as const] : [])));

/** Every block of the document has a key, and no two the same: a copy, or what somebody wrote, gets one of its
 * own. A copy of a finding is no second finding: it is text. */
export function withKeys(doc: DocNode, fresh: () => string): DocNode {
  const seen = new Set<string>();
  const items = new Set<string>();
  let changed = false;
  const content = (doc.content ?? []).map((n) => {
    const key = keyOf(n);
    const item = itemOf(n);
    const twin = !!item && items.has(`${n.type}:${item}`);
    if (item) items.add(`${n.type}:${item}`);
    if (key && !seen.has(key) && !twin) {
      seen.add(key);
      return n;
    }
    changed = true;
    let own = fresh();
    while (seen.has(own)) own = fresh();
    seen.add(own);
    const attrs: Record<string, unknown> = { ...n.attrs, key: own };
    if (twin || (key && item)) delete attrs.item;
    return { ...n, attrs };
  });
  return changed ? { ...doc, content } : doc;
}

export interface Merged {
  doc: DocNode;
  /** Blocks of the document both sides changed: mine stands. */
  conflicts: string[];
}
type Keyed = Map<string, DocNode>;
const byKey = (list: readonly DocNode[]): Keyed =>
  new Map(list.flatMap((n) => (keyOf(n) ? [[keyOf(n)!, n] as const] : [])));
const allKeyed = (list: readonly DocNode[] | undefined): list is DocNode[] =>
  !!list?.length && list.every((n) => keyOf(n));

function mergeAttrs(b: DocNode, n: DocNode, t: DocNode) {
  const out: Record<string, unknown> = { ...n.attrs };
  for (const k of new Set([...Object.keys(b.attrs ?? {}), ...Object.keys(t.attrs ?? {})])) {
    const [was, mine, theirs] = [b.attrs?.[k] ?? null, n.attrs?.[k] ?? null, t.attrs?.[k] ?? null];
    if (JSON.stringify(mine) === JSON.stringify(was)) out[k] = theirs;
  }
  return out;
}

function mergeNode(b: DocNode, n: DocNode, t: DocNode, conflicts: string[]): DocNode {
  if (same(n, b)) return t;
  if (same(t, b) || same(n, t)) return n;
  if (n.type === t.type && n.type === b.type) {
    if (allKeyed(b.content) && allKeyed(n.content) && allKeyed(t.content)) {
      // Said of the whole block: a part of it is found by nobody outside.
      const inner: string[] = [];
      const content = mergeList(b.content, n.content, t.content, inner);
      if (inner.length) conflicts.push(keyOf(n) ?? n.type);
      return { ...n, attrs: mergeAttrs(b, n, t), content };
    }
    // Only what stands around the text was changed on one of the sides.
    const inside = (x: DocNode) => canonical({ type: x.type, content: x.content ?? [] });
    if (inside(b) === inside(t)) return { ...n, attrs: mergeAttrs(b, n, t) };
    if (inside(b) === inside(n)) return { ...t, attrs: mergeAttrs(b, n, t) };
  }
  conflicts.push(keyOf(n) ?? n.type);
  return n;
}

const order = (list: readonly DocNode[], known: ReadonlySet<string>) =>
  list.map(keyOf).filter((k): k is string => !!k && known.has(k));

/** Under which heading each block stands, by the heading's key: those the server writes end in «/h». */
export function headings(list: readonly DocNode[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  let now: string | null = null;
  for (const n of list) {
    const k = keyOf(n);
    if (!k) continue;
    if (k.endsWith('/h')) now = k;
    else out.set(k, now);
  }
  return out;
}
function mergeList(
  base: readonly DocNode[],
  mine: readonly DocNode[],
  theirs: readonly DocNode[],
  conflicts: string[],
): DocNode[] {
  const [b, m, t] = [byKey(base), byKey(mine), byKey(theirs)];
  // A finding that is moved to another group by its source has another key there: it is the same block, with what
  // somebody wrote in it, and stands where the source puts it.
  const moved = new Set<string>();
  const renamed = new Map<string, string>();
  const twin = (n: DocNode) => (itemOf(n) ? `${n.type}:${itemOf(n)}` : null);
  const gone = new Map<string, string>();
  for (const [k, n] of b) if (!t.has(k) && twin(n)) gone.set(twin(n)!, k);
  for (const [k, n] of t) {
    const from = !b.has(k) && !m.has(k) && twin(n) ? gone.get(twin(n)!) : undefined;
    if (!from) continue;
    const [was, now] = [b.get(from)!, m.get(from)];
    b.delete(from);
    b.set(k, { ...was, attrs: { ...was.attrs, key: k } });
    moved.add(k);
    renamed.set(from, k);
    if (!now) continue;
    m.delete(from);
    m.set(k, { ...now, attrs: { ...now.attrs, key: k } });
  }
  const called = (list: readonly DocNode[]) =>
    list.map((n) => {
      const k = renamed.get(keyOf(n) ?? '');
      return k ? { ...n, attrs: { ...n.attrs, key: k } } : n;
    });
  const [origin, here] = [called(base), called(mine)];
  // Unless it is somebody here who has put it there: then it stands where they put it.
  const [mineIn, theirsIn] = [headings(here), headings(theirs)];
  for (const k of [...moved]) if (mineIn.get(k) === theirsIn.get(k)) moved.delete(k);
  const out = new Map<string, DocNode>();
  for (const [k, n] of m) {
    const [was, now] = [b.get(k), t.get(k)];
    if (was && now) out.set(k, mergeNode(was, n, now, conflicts));
    // Taken away by the source: what nobody has touched goes with it.
    else if (now || !was || !same(n, was)) out.set(k, n);
  }
  for (const [k, n] of t) if (!m.has(k) && !b.has(k)) out.set(k, n);

  // Whoever moved the blocks decides the order; the rest is put in after what it stood after.
  const common = new Set([...m.keys()].filter((k) => b.has(k) && t.has(k) && !moved.has(k)));
  const still = order(here, common).join('\n') === order(origin, common).join('\n');
  const [first, second] = still ? [theirs, here] : [here, theirs];
  const seq = order(first, new Set(out.keys())).filter((k) => still || !moved.has(k));
  const placed = new Set(seq);
  const rest = order(second, new Set(out.keys()));
  rest.forEach((k, i) => {
    if (placed.has(k)) return;
    placed.add(k);
    const after = rest.slice(0, i).findLast((p) => seq.includes(p));
    if (after) return void seq.splice(seq.indexOf(after) + 1, 0, k);
    const before = rest.slice(i + 1).find((p) => seq.includes(p));
    if (before) seq.splice(seq.indexOf(before), 0, k);
    else seq.push(k);
  });
  return seq.map((k) => out.get(k)!);
}

/** Every block of the three has a key (`withKeys`). */
export function merge(base: DocNode, mine: DocNode, theirs: DocNode): Merged {
  if (same(base, mine)) return { doc: theirs, conflicts: [] };
  if (same(base, theirs) || same(mine, theirs)) return { doc: mine, conflicts: [] };
  const conflicts: string[] = [];
  const content = mergeList(
    base.content ?? [],
    mine.content ?? [],
    theirs.content ?? [],
    conflicts,
  );
  return { doc: { ...mine, content }, conflicts };
}

/** `keys` as the server wrote them: gone from both, so the next merge puts them in where they belong. A key ending
 * in «/» is every block under it. */
export function drop(doc: DocNode, keys: readonly string[]): DocNode {
  const hit = (k: string | null) =>
    !!k && keys.some((x) => k === x || (x.endsWith('/') && k.startsWith(x)));
  return { ...doc, content: (doc.content ?? []).filter((n) => !hit(keyOf(n))) };
}
