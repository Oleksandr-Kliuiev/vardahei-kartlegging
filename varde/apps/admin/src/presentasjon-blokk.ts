// The slides of a presentation as things to add, move, copy and delete, and the blocks on one of them (2.47). Pure
// functions on the state of the editor, as rapport-blokk.ts has them for the report; the strip of slides, the tools and
// the keys all use them. One slide is seen at a time: the one the cursor stands in.
import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node } from '@tiptap/pm/model';
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { DocNode } from '@varde/schema/report-doc';
import { medNoklar } from './rapport-blokk.js';

export interface Lys {
  index: number;
  pos: number;
  node: Node;
}
export function lysVed(doc: Node, index: number): Lys {
  const at = Math.min(Math.max(index, 0), doc.childCount - 1);
  let pos = 0;
  for (let i = 0; i < at; i++) pos += doc.child(i).nodeSize;
  return { index: at, pos, node: doc.child(at) };
}
export const lysNo = (state: EditorState) => lysVed(state.doc, state.selection.$from.index(0));

/** A step of its own for «Angre»: two slides deleted one after the other come back one at a time. */
const steg = (state: EditorState) => closeHistory(state.tr);

/** The cursor in the first place to write on a slide; on one with a chart alone, the chart. */
function inn(tr: Transaction, index: number): Transaction {
  const { pos, node } = lysVed(tr.doc, index);
  const first = Selection.findFrom(tr.doc.resolve(pos + 1), 1, true);
  if (first && first.from < pos + node.nodeSize) return tr.setSelection(first);
  return tr.setSelection(
    node.firstChild?.isAtom
      ? NodeSelection.create(tr.doc, pos + 1)
      : TextSelection.near(tr.doc.resolve(pos + 1), 1),
  );
}
export const gaTil = (state: EditorState, index: number) =>
  inn(state.tr, index).setMeta('addToHistory', false);

export function nytt(state: EditorState, slide: DocNode, after: number): Transaction {
  const node = state.schema.nodeFromJSON(slide);
  const here = lysVed(state.doc, after);
  return inn(steg(state).insert(here.pos + here.node.nodeSize, node), here.index + 1);
}
export function kopierLys(state: EditorState, index: number): Transaction {
  const { pos, node } = lysVed(state.doc, index);
  // The copy gets a key of its own (`medNoklar`).
  return inn(steg(state).insert(pos + node.nodeSize, node), index + 1);
}
export function slettLys(state: EditorState, index: number): Transaction {
  const { pos, node } = lysVed(state.doc, index);
  const { lysbilete, heading } = state.schema.nodes;
  // A presentation has a slide, also when the last one is deleted.
  if (state.doc.childCount === 1)
    return inn(
      steg(state).replaceWith(
        0,
        node.nodeSize,
        lysbilete!.create(null, heading!.create({ level: 2 })),
      ),
      0,
    );
  const tr = steg(state).delete(pos, pos + node.nodeSize);
  return inn(tr, Math.min(index, tr.doc.childCount - 1));
}
/** Slide `from` to stand as number `to` of those there are then. */
export function flyttLys(state: EditorState, from: number, to: number): Transaction | null {
  const at = Math.min(Math.max(to, 0), state.doc.childCount - 1);
  if (at === from) return null;
  const list: Node[] = [];
  state.doc.forEach((n) => list.push(n));
  const [moved] = list.splice(from, 1);
  list.splice(at, 0, moved!);
  return inn(steg(state).replaceWith(0, state.doc.content.size, Fragment.fromArray(list)), at);
}
export function endreLys(state: EditorState, index: number, attrs: object): Transaction {
  const { pos, node } = lysVed(state.doc, index);
  return state.tr.setNodeMarkup(pos, null, { ...node.attrs, ...attrs });
}

/** The block of the slide the cursor is in. */
export function blokkI(state: EditorState): Lys | null {
  const { $from } = state.selection;
  const { pos, node } = lysNo(state);
  if (!node.childCount) return null;
  const index = Math.min($from.depth ? $from.index(1) : 0, node.childCount - 1);
  let at = pos + 1;
  for (let i = 0; i < index; i++) at += node.child(i).nodeSize;
  return { index, pos: at, node: node.child(index) };
}
export function flyttBlokk(state: EditorState, step: -1 | 1): Transaction | null {
  const b = blokkI(state);
  const slide = lysNo(state).node;
  if (!b || b.index + step < 0 || b.index + step >= slide.childCount) return null;
  const other = slide.child(b.index + step);
  const inside = state.selection.from - b.pos;
  const to = step === 1 ? b.pos + other.nodeSize : b.pos - other.nodeSize;
  const tr = steg(state)
    .delete(b.pos, b.pos + b.node.nodeSize)
    .insert(to, b.node);
  return b.node.isAtom
    ? tr.setSelection(NodeSelection.create(tr.doc, to))
    : tr.setSelection(TextSelection.near(tr.doc.resolve(to + inside), 1));
}
export function slettBlokk(state: EditorState): Transaction | null {
  const b = blokkI(state);
  if (!b) return null;
  const slide = lysNo(state);
  const paragraph = state.schema.nodes['paragraph']!;
  // An empty slide is still one to write on.
  if (slide.node.childCount === 1)
    return inn(
      steg(state).replaceWith(b.pos, b.pos + b.node.nodeSize, paragraph.create()),
      slide.index,
    );
  const tr = steg(state).delete(b.pos, b.pos + b.node.nodeSize);
  const near = Math.min(b.pos, slide.pos + tr.doc.child(slide.index).nodeSize - 2);
  return tr.setSelection(Selection.near(tr.doc.resolve(near), b.index ? -1 : 1));
}
/** After the block the cursor is in; in place of one nothing is written in. */
export function settInn(state: EditorState, nodes: Node[]): Transaction {
  const b = blokkI(state);
  const blank = b?.node.type.name === 'paragraph' && !b.node.childCount;
  const at = !b ? lysNo(state).pos + 1 : blank ? b.pos : b.pos + b.node.nodeSize;
  const tr = blank
    ? steg(state).replaceWith(b.pos, b.pos + b.node.nodeSize, nodes)
    : steg(state).insert(at, nodes);
  return tr.setSelection(
    nodes[0]!.isAtom
      ? NodeSelection.create(tr.doc, at)
      : TextSelection.near(tr.doc.resolve(at + 1), 1),
  );
}
/** Backspace where nothing is written takes the block itself: a dot or a box with no words is nothing. */
function tomBlokk(state: EditorState): Transaction | null {
  const b = blokkI(state);
  if (!b || !state.selection.empty || b.node.isAtom || b.node.type.name === 'table') return null;
  return ['funn', 'rad', 'boks', 'tal', 'kolonnar'].includes(b.node.type.name) &&
    !b.node.textContent &&
    !hasDrawing(b.node)
    ? slettBlokk(state)
    : null;
}
function hasDrawing(n: Node) {
  let found = false;
  n.descendants((c) => void (found ||= c.type.name === 'graf' || c.type.name === 'bilete'));
  return found;
}

const HINT: Record<string, string> = {
  kom: 'Forklar kort',
  funn: 'Tittel',
  talboks: 'Kva talet gjeld',
};
function pynt(state: EditorState): DecorationSet {
  const here = lysNo(state);
  const out: Decoration[] = [];
  state.doc.forEach((n, pos, i) =>
    out.push(
      Decoration.node(pos, pos + n.nodeSize, {
        // The number at the foot of the slide (lysbilete.css).
        style: `--nr: "${i + 1}"`,
        ...(i === here.index ? { class: 'er-no' } : {}),
      }),
    ),
  );
  here.node.descendants((n, at, parent, index) => {
    const pos = here.pos + 1 + at;
    if (n.type.name === 'bilete' && !n.childCount)
      out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'er-tom' }));
    if (!n.isTextblock || n.childCount || n.type.name === 'bilete') return;
    const inside = parent?.type.name ?? '';
    const text =
      inside === 'talboks' && n.attrs['stil'] === 'stor'
        ? '0'
        : n.type.name === 'heading'
          ? 'Overskrift'
          : HINT[inside] && index === 0
            ? HINT[inside]
            : 'Skriv her, eller set inn noko';
    out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'er-tom', 'data-hint': text }));
  });
  return DecorationSet.create(state.doc, out);
}

/** What a new slide can be, for the keys and the menu alike. */
export const TOMT_LYS: DocNode = {
  type: 'lysbilete',
  content: [{ type: 'heading', attrs: { level: 2 } }, { type: 'paragraph' }],
};

export const LysBlokker = Extension.create({
  name: 'lysblokker',
  priority: 1000,
  addKeyboardShortcuts() {
    const run = (make: (s: EditorState) => Transaction | null) => () => {
      const tr = make(this.editor.state);
      if (tr) this.editor.view.dispatch(tr);
      return !!tr;
    };
    return {
      'Alt-ArrowUp': run((s) => flyttBlokk(s, -1)),
      'Alt-ArrowDown': run((s) => flyttBlokk(s, 1)),
      PageDown: () => run((s) => gaTil(s, lysNo(s).index + 1))(),
      PageUp: () => run((s) => gaTil(s, lysNo(s).index - 1))(),
      'Mod-Enter': run((s) => nytt(s, TOMT_LYS, lysNo(s).index)),
      Backspace: run(tomBlokk),
      // All of this slide, never of them all.
      'Mod-a': run((s) => {
        const { pos, node } = lysNo(s);
        const [a, z] = [s.doc.resolve(pos + 1), s.doc.resolve(pos + node.nodeSize - 1)];
        return s.tr.setSelection(TextSelection.between(a, z));
      }),
    };
  },
  addProseMirrorPlugins: () => [
    new Plugin({
      key: new PluginKey('lysnoklar'),
      appendTransaction: (trs, _, state) =>
        trs.some((tr) => tr.docChanged) ? medNoklar(state) : null,
    }),
    new Plugin({ key: new PluginKey('lyspynt'), props: { decorations: pynt } }),
  ],
});
