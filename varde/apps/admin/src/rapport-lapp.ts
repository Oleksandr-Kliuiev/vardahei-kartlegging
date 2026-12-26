// Puts another version of the report into the editor without taking the cursor from whoever is writing (2.43): only
// the blocks that differ are changed, in place. It is a step for «Angre» only when it is what the person has just asked
// for: a finding taken out, a text had again.
import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

const name = (n: Node) => (n.attrs['key'] as string | null) ?? null;
const same = (a: Node, b: Node) => a.eq(b);
const pair = (a: Node, b: Node) =>
  same(a, b) || (!!name(a) && name(a) === name(b) && a.type === b.type);

/** Which children of the two stand for each other: the longest row of pairs that keeps the order. */
function match(a: readonly Node[], b: readonly Node[]): [number, number][] {
  const w = b.length + 1;
  const best = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i * w + j] = pair(a[i]!, b[j]!)
        ? 1 + best[(i + 1) * w + j + 1]!
        : Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (pair(a[i]!, b[j]!)) out.push([i++, j++]);
    else if (best[(i + 1) * w + j]! >= best[i * w + j + 1]!) i++;
    else j++;
  }
  return out;
}
const children = (n: Node) => {
  const list: Node[] = [];
  n.forEach((c) => list.push(c));
  return list;
};

/** Changes the inside of `a`, which starts at `start`, to that of `b`; from the end, so no place before it moves. */
function inside(tr: Transaction, a: Node, b: Node, start: number) {
  if (a.isTextblock || !a.childCount || !b.childCount) {
    const from = a.content.findDiffStart(b.content);
    if (from === null) return;
    const end = a.content.findDiffEnd(b.content)!;
    // The same letter at both ends of a change is counted once.
    const over = Math.max(0, from - Math.min(end.a, end.b));
    tr.replace(start + from, start + end.a + over, b.slice(from, end.b + over));
    return;
  }
  const [was, now] = [children(a), children(b)];
  const at: number[] = [];
  was.reduce((pos, n, i) => ((at[i] = pos), pos + n.nodeSize), start);
  const end = start + a.content.size;
  const pairs: [number, number][] = [[-1, -1], ...match(was, now)];
  let [i, j] = [was.length, now.length];
  for (const [pi, pj] of pairs.reverse()) {
    const [from, to] = [at[pi + 1] ?? end, at[i] ?? end];
    const fresh = now.slice(pj + 1, j);
    if (from !== to || fresh.length) tr.replaceWith(from, to, fresh);
    [i, j] = [pi, pj];
    const [x, y] = [was[pi], now[pj]];
    if (!x || !y || same(x, y)) continue;
    inside(tr, x, y, at[pi]! + 1);
    if (!x.sameMarkup(y)) tr.setNodeMarkup(at[pi]!, undefined, y.attrs);
  }
}

export function lapp(state: EditorState, next: Node, step = false): Transaction | null {
  if (state.doc.eq(next)) return null;
  let { tr } = state;
  try {
    inside(tr, state.doc, next, 0);
    if (!tr.doc.eq(next)) throw new Error('other');
  } catch {
    tr = state.tr.replaceWith(0, state.doc.content.size, next.content);
  }
  tr.setMeta('lapp', true);
  return step ? closeHistory(tr) : tr.setMeta('addToHistory', false);
}
