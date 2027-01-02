// The blocks of the report as things to move, copy and delete (2.43). A heading is moved with what stands under it,
// for that is what somebody means by «flytt delen»; everything else is moved by itself. Pure functions on the state
// of the editor: the buttons, the keys and the drag all use them.
import { Extension } from '@tiptap/core';
import { Fragment, type Node } from '@tiptap/pm/model';
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/** How far a block reaches when it is a heading: up to the next one as high. */
function depth(n: Node): number | null {
  if (n.type.name === 'heading') return Number(n.attrs['level']);
  if (n.type.name === 'paragraph' && n.attrs['stil'] === 'gruppe') return 4;
  return null;
}
export interface Blokk {
  /** The first and the last of the blocks, by their place in the report. */
  first: number;
  last: number;
  from: number;
  to: number;
  node: Node;
}
export function blokkVed(doc: Node, index: number): Blokk | null {
  if (index < 0 || index >= doc.childCount) return null;
  const node = doc.child(index);
  const level = depth(node);
  let last = index;
  // The title of the report is no part: everything stands under it.
  if (level !== null && level > 1)
    while (last + 1 < doc.childCount) {
      const next = doc.child(last + 1);
      const other = depth(next);
      if ((other !== null && other <= level) || next.type.name === 'fot') break;
      last += 1;
    }
  let from = 0;
  for (let i = 0; i < index; i++) from += doc.child(i).nodeSize;
  let to = from;
  for (let i = index; i <= last; i++) to += doc.child(i).nodeSize;
  return { first: index, last, from, to, node };
}
const NAMN: Record<string, string> = {
  funn: 'funnet',
  table: 'tabellen',
  bulletList: 'lista',
  orderedList: 'lista',
  boks: 'boksen',
  tal: 'talboksane',
  bilete: 'biletet',
  graf: 'grafen',
  kolonnar: 'kolonnane',
  framside: 'framsida',
  horizontalRule: 'streken',
  sideskift: 'sideskiftet',
  logo: 'logoen',
  fot: 'botnlinja',
};
/** What a person calls it, for «Flytt … opp» and «Slett …». */
export function namn({ node, first, last }: Blokk): string {
  if (last > first) return 'heile delen';
  if (node.type.name === 'rad') return node.attrs['item'] ? 'tiltaket' : 'linja';
  if (node.type.name === 'heading') return node.attrs['level'] === 1 ? 'tittelen' : 'overskrifta';
  return NAMN[node.type.name] ?? 'avsnittet';
}
/** A finding goes back among those that are not in the report; everything else is gone. */
export const slettOrd = (b: Blokk) =>
  b.node.type.name === 'funn' && b.node.attrs['item']
    ? 'Ta funnet ut av rapporten'
    : `Slett ${namn(b)}`;
/** The finding the cursor stands in: its text, or its measure. */
export function punktNo(state: EditorState): string | null {
  const node = state.doc.maybeChild(state.selection.$from.index(0));
  return (node?.attrs['item'] as string | null | undefined) ?? null;
}
/** The block the text cursor or the selection stands in. */
export const blokkNo = (state: EditorState) => blokkVed(state.doc, state.selection.$from.index(0));

/** Moves the blocks to stand before block `at` (the number of blocks: last). */
export function flytt(state: EditorState, b: Blokk, at: number): Transaction | null {
  if (at >= b.first && at <= b.last + 1) return null;
  const { doc, tr } = state;
  let pos = 0;
  for (let i = 0; i < at; i++) pos += doc.child(i).nodeSize;
  const content = doc.slice(b.from, b.to).content;
  // Where the cursor stood inside the block, it stands after the move.
  const inside = state.selection.from - b.from;
  if (pos > b.from) tr.insert(pos, content).delete(b.from, b.to);
  else tr.delete(b.from, b.to).insert(pos, content);
  const start = pos > b.from ? pos - (b.to - b.from) : pos;
  const here = Math.min(Math.max(start + inside, start), tr.doc.content.size);
  if (inside >= 0 && inside <= b.to - b.from)
    tr.setSelection(TextSelection.near(tr.doc.resolve(here), 1));
  return tr.scrollIntoView();
}
/** One step up or down: past the block, or the whole part, that stands there. */
export function flyttSteg(state: EditorState, b: Blokk, step: -1 | 1): Transaction | null {
  const { doc } = state;
  const level = depth(b.node);
  if (step === 1) {
    const next = blokkVed(doc, b.last + 1);
    if (!next || next.node.type.name === 'fot') return null;
    return flytt(state, b, (level !== null ? next.last : b.last + 1) + 1);
  }
  let at = b.first - 1;
  if (at < 0) return null;
  if (level !== null)
    while (at > 0) {
      const above = depth(doc.child(at));
      if (above !== null && above <= level) break;
      at -= 1;
    }
  return flytt(state, b, at);
}
export function slett(state: EditorState, b: Blokk): Transaction {
  const tr = state.tr.delete(b.from, b.to);
  // A report with nothing in it is still a page to write on.
  if (!tr.doc.childCount) tr.insert(0, state.schema.nodes['paragraph']!.create());
  return tr.setSelection(
    TextSelection.near(tr.doc.resolve(Math.min(b.from, tr.doc.content.size)), 1),
  );
}
/** With every word of a finding, a measure or a box marked, or the cursor in one that is empty, Backspace takes the block
 * itself: an empty finding with its mark left behind is nothing anybody asked for. */
export function slettHeile(state: EditorState): Transaction | null {
  const { from, to, empty } = state.selection;
  const hit: [number, string][] = [];
  state.doc.forEach((n, pos) => {
    if (!['funn', 'rad', 'boks', 'tal', 'kolonnar', 'framside'].includes(n.type.name)) return;
    let [a, z] = [-1, -1];
    n.descendants((c, at) => {
      if (!c.isText) return;
      if (a < 0) a = pos + 1 + at;
      z = pos + 1 + at + c.nodeSize;
    });
    const all = empty
      ? a < 0 && from > pos && from < pos + n.nodeSize
      : a >= 0 && from <= a && to >= z;
    if (all) hit.push([pos, String(n.attrs['key'])]);
  });
  if (!hit.length) return null;
  const { tr } = state;
  if (!empty) tr.deleteSelection();
  for (const [pos, key] of hit.reverse()) {
    const at = tr.mapping.map(pos, -1);
    const n = at < tr.doc.content.size ? tr.doc.nodeAt(at) : null;
    if (n && n.attrs['key'] === key) tr.delete(at, at + n.nodeSize);
  }
  if (!tr.doc.childCount) tr.insert(0, state.schema.nodes['paragraph']!.create());
  const near = Math.min(tr.mapping.map(from, -1), tr.doc.content.size);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(near), 1)).scrollIntoView();
}
export const kopier = (state: EditorState, b: Blokk) =>
  state.tr.insert(b.to, state.doc.slice(b.from, b.to).content).scrollIntoView();

/** Puts blocks in after block `index`, with the cursor in the first place to write. */
export function setInn(state: EditorState, index: number, nodes: Node[]): Transaction {
  const { doc } = state;
  // Never after the foot of the page.
  const last = doc.lastChild?.type.name === 'fot' ? doc.childCount - 1 : doc.childCount;
  let pos = 0;
  for (let i = 0; i < Math.min(index + 1, last); i++) pos += doc.child(i).nodeSize;
  const tr = state.tr.insert(pos, Fragment.fromArray(nodes));
  const atom = nodes[0]!.isAtom;
  return tr
    .setSelection(
      atom ? NodeSelection.create(tr.doc, pos) : TextSelection.near(tr.doc.resolve(pos + 1), 1),
    )
    .scrollIntoView();
}

const nyNokkel = () => `e/${crypto.randomUUID().slice(0, 13)}`;
/** Keeps every block apart from the others, as the server does (`withKeys`): what is new gets a key of its own, and
 * of two with the same the later one is the copy. */
export function medNoklar(state: EditorState): Transaction | null {
  const seen = new Set<string>();
  const items = new Set<string>();
  const { tr } = state;
  state.doc.forEach((n, pos) => {
    const { key, item } = n.attrs as { key?: string | null; item?: string | null };
    const twin = !!item && items.has(`${n.type.name}:${item}`);
    if (item) items.add(`${n.type.name}:${item}`);
    if (key && !seen.has(key) && !twin) return void seen.add(key);
    const own = nyNokkel();
    seen.add(own);
    tr.setNodeAttribute(pos, 'key', own);
    if (item && (twin || key)) tr.setNodeAttribute(pos, 'item', null);
  });
  return tr.docChanged ? tr : null;
}

const HINT: Record<string, string> = {
  kom: 'Skriv kva kunden bør vite om dette.',
  funn: 'Tittel',
  talboks: 'Kva talet gjeld',
  figcaption: 'Bilettekst',
};
/** Says what an empty place is for. It is drawn over the text, never in it, and is not printed. */
function hint(state: EditorState): DecorationSet {
  const out: Decoration[] = [];
  const at = state.selection.$from;
  state.doc.descendants((n, pos, parent, index) => {
    if (n.type.name === 'bilete' && !n.childCount)
      out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'er-tom' }));
    if (!n.isTextblock || n.childCount || n.type.name === 'bilete') return;
    const inside = parent?.type.name ?? 'doc';
    const alone =
      parent?.childCount === 1 || ((inside === 'funn' || inside === 'talboks') && index === 0);
    const here = at.parent === n && inside === 'doc';
    const figure = inside === 'talboks' && n.attrs['stil'] === 'stor' && '0';
    const text =
      figure || (alone && HINT[inside]) || (here && 'Skriv her, eller set inn noko med +');
    if (text)
      out.push(Decoration.node(pos, pos + n.nodeSize, { class: 'er-tom', 'data-hint': text }));
  });
  return DecorationSet.create(state.doc, out);
}

/** Whether the block the cursor is in is one somebody has gone to. After something is deleted it is not: the next press
 * on the bin must not take what happens to stand there now. */
const valKey = new PluginKey<boolean>('vald');
export const vald = (state: EditorState) => !!valKey.getState(state);
export const slepp = (tr: Transaction) => tr.setMeta(valKey, false);
const valt = new Plugin<boolean>({
  key: valKey,
  state: {
    init: () => false,
    apply: (tr, now) => {
      const said = tr.getMeta(valKey) as boolean | undefined;
      if (said !== undefined) return said;
      // What the server changes is no choice of anybody here.
      return now || ((tr.selectionSet || tr.docChanged) && !tr.getMeta('lapp'));
    },
  },
  props: {
    handleDOMEvents: Object.fromEntries(
      ['mousedown', 'touchstart', 'keydown'].map((name) => [
        name,
        (view: EditorView) => {
          if (!vald(view.state)) view.dispatch(view.state.tr.setMeta(valKey, true));
          return false;
        },
      ]),
    ),
    // The finding or the measure the tools are about, shown where it stands.
    decorations: (state) => {
      const at = state.selection.$from.index(0);
      const n = state.doc.maybeChild(at);
      if (!vald(state) || !n || !['funn', 'rad'].includes(n.type.name)) return null;
      let pos = 0;
      for (let i = 0; i < at; i++) pos += state.doc.child(i).nodeSize;
      return DecorationSet.create(state.doc, [
        Decoration.node(pos, pos + n.nodeSize, { class: 'er-her' }),
      ]);
    },
  },
});

/** Alt with an arrow moves the block, as in other editors. */
export const Blokker = Extension.create({
  name: 'blokker',
  // Before the editor's own Backspace, which only takes the words.
  priority: 1000,
  addKeyboardShortcuts() {
    const step = (n: -1 | 1) => () => {
      const b = blokkNo(this.editor.state);
      const tr = b && flyttSteg(this.editor.state, b, n);
      if (tr) this.editor.view.dispatch(tr);
      return true;
    };
    const whole = () => {
      const tr = slettHeile(this.editor.state);
      if (tr) this.editor.view.dispatch(tr);
      return !!tr;
    };
    return {
      'Alt-ArrowUp': step(-1),
      'Alt-ArrowDown': step(1),
      Backspace: whole,
      Delete: whole,
      'Mod-Backspace': whole,
      // From the title of a finding to what is said about it, not to a second title.
      Enter: () => {
        const { $from, empty } = this.editor.state.selection;
        const top = $from.depth > 1 ? $from.node(1) : null;
        if (!empty || top?.type.name !== 'funn' || $from.index(1) > 1) return false;
        let at = $from.before(1) + 1;
        for (let i = 0; i < top.childCount && top.child(i).type.name !== 'kom'; i++)
          at += top.child(i).nodeSize;
        const to = TextSelection.near(this.editor.state.doc.resolve(at + 1), 1);
        this.editor.view.dispatch(this.editor.state.tr.setSelection(to).scrollIntoView());
        return true;
      },
    };
  },
  addProseMirrorPlugins: () => [
    valt,
    new Plugin({
      key: new PluginKey('noklar'),
      appendTransaction: (trs, _, state) =>
        trs.some((tr) => tr.docChanged) ? medNoklar(state) : null,
    }),
    new Plugin({ key: new PluginKey('hint'), props: { decorations: hint } }),
  ],
});
