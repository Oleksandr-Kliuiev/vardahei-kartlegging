// The merge of the client's report (2.43): what a person changed stands, the rest follows the sources.
import { describe, expect, it } from 'vitest';
import {
  canonical,
  type DocNode,
  drop,
  itemOf,
  keyOf,
  merge,
  plain,
  withKeys,
} from '../src/report-doc.js';

const t = (text: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (key: string, text: string, attrs: object = {}): DocNode => ({
  type: 'paragraph',
  attrs: { key, ...attrs },
  ...(text ? { content: [t(text)] } : {}),
});
const funn = (key: string, item: string, title: string, comment: string): DocNode => ({
  type: 'funn',
  attrs: { key, item },
  content: [
    p('t', title),
    p('k', 'Kjelde'),
    { type: 'kom', attrs: { key: 'c' }, content: [p('', comment)] },
  ],
});
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content });
const keys = (d: DocNode) => (d.content ?? []).map(keyOf);
const said = (d: DocNode) => (d.content ?? []).map(plain);

describe('merge', () => {
  const base = doc(p('a', 'A'), p('b', 'B'), p('c', 'C'));
  it('follows the source where nobody has written', () => {
    const now = doc(p('a', 'A2'), p('b', 'B'), p('ny', 'Ny'), p('c', 'C'));
    expect(merge(base, base, now).doc).toEqual(now);
    const mine = doc(p('a', 'A'), p('b', 'min'), p('c', 'C'));
    expect(said(merge(base, mine, now).doc)).toEqual(['A2', 'min', 'Ny', 'C']);
  });
  it('keeps what is deleted, deleted; and what is my own where I put it', () => {
    const mine = doc(p('c', 'C'), p('x', 'Eige'), p('a', 'A'));
    const now = doc(p('a', 'A2'), p('b', 'B2'), p('c', 'C2'), p('d', 'D'));
    // Moved here, so the order here stands; what is new comes after what it stands after there.
    expect(said(merge(base, mine, now).doc)).toEqual(['C2', 'D', 'Eige', 'A2']);
  });
  it('takes a block away with its source only when nobody has written in it', () => {
    const mine = doc(p('a', 'A'), p('b', 'min'), p('c', 'C'));
    expect(said(merge(base, mine, doc(p('a', 'A'))).doc)).toEqual(['A', 'min']);
  });
  it('says which blocks both have changed, and mine stands', () => {
    const r = merge(
      base,
      doc(p('a', 'min'), p('b', 'B'), p('c', 'C')),
      doc(p('a', 'din'), p('b', 'B2'), p('c', 'C')),
    );
    expect(said(r.doc)).toEqual(['min', 'B2', 'C']);
    expect(r.conflicts).toEqual(['a']);
  });
  it('a finding stands where somebody has put it, when its source has come to agree', () => {
    const g = (key: string) => p(`tiltak/${key}/h`, key);
    const rad = (key: string, item: string) => ({
      type: 'rad',
      attrs: { key: `tiltak/${key}/${item}`, item },
      content: [p('a', item)],
    });
    const was = doc(g('no'), rad('no', '1'), rad('no', '2'), g('tre'), rad('tre', '3'));
    // Moved in between the two others under another time; the source says the same time now, but last of the three.
    const mine = doc(g('no'), rad('no', '1'), rad('tre', '3'), rad('no', '2'), g('tre'));
    const now = doc(g('no'), rad('no', '1'), rad('no', '2'), rad('no', '3'));
    expect((merge(was, mine, now).doc.content ?? []).map((n) => n.attrs?.key)).toEqual([
      'tiltak/no/h',
      'tiltak/no/1',
      'tiltak/no/3',
      'tiltak/no/2',
    ]);
    // Moved by the source alone, it stands after what the source has it after, whatever else has been moved here.
    const other = doc(g('no'), rad('no', '2'), rad('no', '1'), g('tre'), rad('tre', '3'));
    expect((merge(was, other, now).doc.content ?? []).map((n) => itemOf(n))).toEqual([
      null,
      '2',
      '3',
      '1',
    ]);
  });
  it('says it of the whole finding when it is the comment in it both have changed', () => {
    const with_ = (t: string) => doc(funn('funn/nett/1', '1', 'Tittel', t));
    const r = merge(with_('Kommentar'), with_('min'), with_('din'));
    expect(said(r.doc).join()).toContain('min');
    expect(r.conflicts).toEqual(['funn/nett/1']);
  });
  it('merges inside a finding: my comment, their title', () => {
    const was = doc(funn('funn/nett/1', '1', 'Tittel', 'Kommentar'));
    const mine = doc(funn('funn/nett/1', '1', 'Tittel', 'Min kommentar'));
    const now = doc(funn('funn/nett/1', '1', 'Ny tittel', 'Kommentar'));
    const r = merge(was, mine, now);
    expect(said(r.doc)).toEqual(['Ny tittel\n\nKjelde\n\nMin kommentar']);
    expect(r.conflicts).toEqual([]);
  });
  it('moves a finding with what is written in it when its source puts it in another group', () => {
    const was = doc(p('h1', 'Nett'), funn('funn/nett/1', '1', 'T', 'K'), p('h2', 'Folk'));
    const mine = doc(p('h2', 'Folk'), p('h1', 'Nett'), funn('funn/nett/1', '1', 'T', 'Min'));
    const now = doc(p('h2', 'Folk'), funn('funn/folk/1', '1', 'T', 'K'));
    const r = merge(was, mine, now);
    expect(keys(r.doc)).toEqual(['h2', 'funn/folk/1']);
    expect(said(r.doc)[1]).toContain('Min');
  });
  it('is the same again when nothing is new', () => {
    const mine = doc(p('c', 'C'), p('x', 'Eige'), p('a', 'min'));
    const once = merge(base, mine, base).doc;
    expect(canonical(merge(base, once, base).doc)).toBe(canonical(mine));
  });
  it('puts a dropped block back where it belongs', () => {
    const mine = doc(p('a', 'A'), p('c', 'min'));
    const r = merge(drop(base, ['b', 'c']), drop(mine, ['b', 'c']), base);
    expect(said(r.doc)).toEqual(['A', 'B', 'C']);
  });
});

it('a copy gets a key of its own, and a copy of a finding is text', () => {
  let n = 0;
  const one = funn('funn/nett/1', '1', 'T', 'K');
  const out = withKeys(doc(one, one, { type: 'paragraph', content: [t('fri')] }), () => `e${++n}`);
  expect(keys(out)).toEqual(['funn/nett/1', 'e1', 'e2']);
  expect(out.content![1]!.attrs).not.toHaveProperty('item');
  expect(withKeys(out, () => 'z')).toBe(out);
});

it('reads as text, and what an editor fills in is no difference', () => {
  const list: DocNode = {
    type: 'bulletList',
    content: ['ein', 'to'].map((x) => ({ type: 'listItem', content: [p('', x)] })),
  };
  expect(plain({ type: 'kom', content: [p('', 'Først'), list] })).toBe('Først\n\n- ein\n- to');
  expect(canonical({ type: 'p', attrs: { b: null, a: 1 } })).toBe(
    canonical({ type: 'p', attrs: { a: 1 }, content: [] }),
  );
  expect(canonical(p('a', 'x'))).not.toBe(canonical({ ...p('a', 'x'), content: [t('x', 'bold')] }));
});
