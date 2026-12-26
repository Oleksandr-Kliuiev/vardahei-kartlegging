// The report in the editor (2.43), without a screen: the schema takes what the server writes and gives it back
// unchanged, blocks are moved with what belongs to them, a copy is no second finding, and what comes from the server
// is put in without moving the cursor.
import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import { history, undo, undoDepth } from '@tiptap/pm/history';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { canonical, type DocNode, keyOf, plain } from '@varde/schema/report-doc';
import {
  blokkVed,
  flytt,
  flyttSteg,
  kopier,
  medNoklar,
  setInn,
  slett,
  slettHeile,
} from '../src/rapport-blokk.js';
import { lapp } from '../src/rapport-lapp.js';
import { json, utvidingar } from '../src/rapport-skjema.js';
import { eksempel, h, p, tekst } from './rapport-dok-eksempel.js';

const schema = getSchema(utvidingar('k1'));
const state = (doc: DocNode) =>
  EditorState.create({ schema, doc: Node.fromJSON(schema, JSON.parse(JSON.stringify(doc))) });
const keys = (s: EditorState) => (json(s.doc).content ?? []).map(keyOf);
const at = (s: EditorState, key: string) => keys(s).indexOf(key);
const block = (s: EditorState, key: string) => blokkVed(s.doc, at(s, key))!;

describe('the schema', () => {
  it('holds every block the server writes, and gives it back as it was', () => {
    const s = state(eksempel());
    expect(() => s.doc.check()).not.toThrow();
    expect(canonical(json(s.doc))).toBe(canonical(eksempel()));
  });
});

describe('blocks', () => {
  it('takes a finding away when every word of it is marked, and an empty one with one more press', () => {
    const s = state(eksempel());
    const b = block(s, 'funn/nett/i1');
    const mark = (from: number, to: number) =>
      s.apply(s.tr.setSelection(TextSelection.create(s.doc, from, to)));
    const whole = mark(b.from + 2, b.to - 3);
    expect(keys(whole.apply(slettHeile(whole)!))).not.toContain('funn/nett/i1');
    // Only some of the words: that is for the editor.
    expect(slettHeile(mark(b.from + 4, b.to - 3))).toBeNull();
    const last = state(eksempel());
    const two = block(last, 'funn/nett/i2');
    const blank = last.apply(
      last.tr.delete(two.from + 2, two.from + 2 + 'Ingen testa kopi'.length),
    );
    expect(slettHeile(blank)).toBeNull();
  });
  it('moves a part with all that stands under its heading', () => {
    const s = state(eksempel());
    const down = s.apply(flyttSteg(s, block(s, 'samandrag/h'), 1)!);
    const order = keys(down);
    expect(order.indexOf('samandrag/1')).toBe(order.indexOf('samandrag/h') + 1);
    expect(order.indexOf('tiltak/no/i1')).toBeLessThan(order.indexOf('samandrag/h'));
    const up = down.apply(flyttSteg(down, block(down, 'samandrag/h'), -1)!);
    expect(keys(up)).toEqual(keys(s));
  });
  it('moves one finding by itself, never past the foot of the page', () => {
    const s = state(eksempel());
    const next = s.apply(flyttSteg(s, block(s, 'funn/nett/i1'), 1)!);
    expect(keys(next).slice(-3)).toEqual(['funn/nett/i2', 'funn/nett/i1', 'ramme/fot']);
    expect(flyttSteg(next, block(next, 'funn/nett/i1'), 1)).toBeNull();
    expect(flytt(s, block(s, 'funn/nett/i1'), at(s, 'funn/nett/i1'))).toBeNull();
  });
  it('copies a finding as text, with a key of its own', () => {
    const s = state(eksempel());
    const twice = s.apply(kopier(s, block(s, 'funn/nett/i1')));
    const out = twice.apply(medNoklar(twice)!);
    const list = json(out.doc).content!.filter((n) => n.type === 'funn');
    expect(list.map((n) => n.attrs!['item'])).toEqual(['i1', null, 'i2']);
    expect(new Set(keys(out)).size).toBe(out.doc.childCount);
    expect(medNoklar(out)).toBeNull();
  });
  it('deletes a part, and leaves a page to write on when it was the last', () => {
    const s = state(eksempel());
    const out = s.apply(slett(s, block(s, 'tiltak/h')));
    expect(keys(out).some((k) => k!.startsWith('tiltak/'))).toBe(false);
    const one = state({ type: 'doc', content: [p('a', 'Alt')] });
    expect(json(one.apply(slett(one, blokkVed(one.doc, 0)!)).doc).content).toHaveLength(1);
  });
  it('puts a new block in where it is asked for, before the foot', () => {
    const s = state(eksempel());
    const fresh = [schema.nodes['paragraph']!.create()];
    const end = s.apply(setInn(s, 99, fresh));
    expect(json(end.doc).content!.at(-1)!.type).toBe('fot');
    expect(end.selection.$from.parent.type.name).toBe('paragraph');
  });
});

describe('what comes from the server', () => {
  it('changes only what differs, and the cursor stays in the text it was in', () => {
    const s0 = state(eksempel());
    let pos = 0;
    s0.doc.descendants((n, at) => void (n.isText && n.text === 'Mine ord.' && (pos = at)));
    const s = s0.apply(s0.tr.setSelection(TextSelection.create(s0.doc, pos + 4)));
    const next = eksempel({ samandrag: '7 punkt må følgjast opp.', ekstra: true });
    const out = s.apply(lapp(s, Node.fromJSON(schema, next))!);
    expect(canonical(json(out.doc))).toBe(canonical(next));
    expect(out.selection.$from.parent.textContent).toBe('Mine ord.');
    expect(out.selection.$from.parentOffset).toBe(4);
    expect(lapp(out, Node.fromJSON(schema, next))).toBeNull();
  });
  it('finds its way whatever has moved', () => {
    const s = state(eksempel());
    const other: DocNode = { type: 'doc', content: [...eksempel().content!].reverse() };
    expect(canonical(json(s.apply(lapp(s, Node.fromJSON(schema, other))!).doc))).toBe(
      canonical(other),
    );
    const short: DocNode = {
      type: 'doc',
      content: [h('x', 2, 'Berre dette'), p('y', tekst('ei linje'))],
    };
    expect(plain(json(s.apply(lapp(s, Node.fromJSON(schema, short))!).doc))).toBe(
      'Berre dette\n\nei linje',
    );
  });
});

describe('«Angre»', () => {
  it('goes back over what the person asked the server for, and over nothing else', () => {
    const start = EditorState.create({
      schema,
      doc: Node.fromJSON(schema, JSON.parse(JSON.stringify(eksempel()))),
      plugins: [history()],
    });
    const next = Node.fromJSON(schema, eksempel({ samandrag: 'Den opphavlege.' }));
    const quiet = start.apply(lapp(start, next)!);
    expect(undoDepth(quiet)).toBe(0);
    const asked = start.apply(lapp(start, next, true)!);
    let back = asked;
    expect(undo(asked, (tr) => (back = asked.apply(tr)))).toBe(true);
    expect(canonical(json(back.doc))).toBe(canonical(eksempel()));
  });
});
