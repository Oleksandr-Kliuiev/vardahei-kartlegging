// The slides of a presentation (2.47) as things to add, move, copy and delete, and how they are saved: in order, against
// what the server has, and put together with what another screen has made.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { DocNode } from '@varde/schema/report-doc';
import { ApiError } from '../src/api.js';
import { activateSession } from '../src/draft-session.js';
import {
  blokkI,
  endreLys,
  flyttBlokk,
  flyttLys,
  gaTil,
  kopierLys,
  LysBlokker,
  lysNo,
  nytt,
  settInn,
  slettBlokk,
  slettLys,
  TOMT_LYS,
} from '../src/presentasjon-blokk.js';
import { json, utvidingar } from '../src/rapport-skjema.js';
import { type Send, StudioLagring, type Versjon } from '../src/studio-lagring.js';

const p = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const slide = (key: string, ...content: DocNode[]): DocNode => ({
  type: 'lysbilete',
  attrs: { key },
  content,
});
const deck = (...slides: DocNode[]): DocNode => ({ type: 'doc', content: slides });
let editor: Editor;
const open = (doc: DocNode) => {
  editor = new Editor({
    extensions: [...utvidingar('', 'presentasjon'), LysBlokker],
    content: doc,
    injectCSS: false,
  });
  return editor;
};
const run = (tr: ReturnType<typeof flyttLys>) => tr && editor.view.dispatch(tr);
const said = () =>
  (json(editor.state.doc).content ?? []).map((s) =>
    (s.content ?? []).map((n) => n.content?.[0]?.text ?? n.type).join('|'),
  );
const keys = () => (json(editor.state.doc).content ?? []).map((s) => s.attrs!['key']);

describe('the slides', () => {
  beforeEach(
    () =>
      void open(deck(slide('a', p('Ein')), slide('b', p('To'), p('Meir')), slide('c', p('Tre')))),
  );
  afterEach(() => editor.destroy());

  it('come and go around the one that is worked on, each with a key of its own', () => {
    run(gaTil(editor.state, 1));
    expect(lysNo(editor.state).index).toBe(1);
    run(nytt(editor.state, TOMT_LYS, 1));
    expect([said(), lysNo(editor.state).index]).toEqual([
      ['Ein', 'To|Meir', 'heading|paragraph', 'Tre'],
      2,
    ]);
    run(kopierLys(editor.state, 1));
    expect(said()).toEqual(['Ein', 'To|Meir', 'To|Meir', 'heading|paragraph', 'Tre']);
    expect(new Set(keys()).size).toBe(5);
    expect(keys().slice(0, 2)).toEqual(['a', 'b']);
    run(slettLys(editor.state, 3));
    run(slettLys(editor.state, 2));
    expect(said()).toEqual(['Ein', 'To|Meir', 'Tre']);
    editor.commands.undo();
    expect(said()).toHaveLength(4);
  });
  it('keep their keys when they are moved, and the cursor goes along', () => {
    run(flyttLys(editor.state, 0, 2));
    expect([keys(), lysNo(editor.state).index]).toEqual([['b', 'c', 'a'], 2]);
    expect(flyttLys(editor.state, 2, 9)).toBeNull();
  });
  it('are never none: the last one is emptied', () => {
    for (let i = 0; i < 3; i++) run(slettLys(editor.state, 0));
    expect(said()).toEqual(['heading']);
  });
  it('have a layout, a ground and a note, and the text stays', () => {
    run(endreLys(editor.state, 1, { bakgrunn: 'fjord', notat: 'Sei dette' }));
    expect(json(editor.state.doc).content![1]).toMatchObject({
      attrs: { key: 'b', bakgrunn: 'fjord', notat: 'Sei dette' },
    });
    expect(said()[1]).toBe('To|Meir');
  });
  it('have blocks that are moved and deleted on their own slide only', () => {
    run(gaTil(editor.state, 1));
    expect(flyttBlokk(editor.state, -1)).toBeNull();
    run(flyttBlokk(editor.state, 1));
    expect([said()[1], blokkI(editor.state)!.index]).toEqual(['Meir|To', 1]);
    expect(flyttBlokk(editor.state, 1)).toBeNull();
    run(slettBlokk(editor.state));
    run(slettBlokk(editor.state));
    expect(said()).toEqual(['Ein', 'paragraph', 'Tre']);
    // In place of the paragraph nothing is written in; after one with words.
    const graf = () => editor.schema.nodes['graf']!.create({ rader: [['x', 1]] });
    run(settInn(editor.state, [graf()]));
    expect(said()[1]).toBe('graf');
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    run(gaTil(editor.state, 0));
    run(settInn(editor.state, [graf()]));
    expect(said()[0]).toBe('Ein|graf');
  });
  it('are selected one at a time by «select all»', () => {
    run(gaTil(editor.state, 1));
    editor.view.someProp('handleKeyDown', (f) =>
      f(editor.view, new KeyboardEvent('keydown', { key: 'a', ctrlKey: true })),
    );
    const { from, to } = editor.state.selection;
    expect(editor.state.doc.textBetween(from, to, '|')).toBe('To|Meir');
  });
});

describe('the saving', () => {
  const first: Versjon = {
    title: 'Møte',
    doc: deck(slide('a', p('Ein')), slide('b', p('To'))),
    stamp: 0,
  };
  const change = (doc: DocNode, at: number, text: string): DocNode => ({
    ...doc,
    content: doc.content!.map((s, i) => (i === at ? { ...s, content: [p(text)] } : s)),
  });
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    activateSession(`test-${Math.random()}`);
  });
  afterEach(() => vi.useRealTimers());
  const now = (body: unknown) => (body as { deck?: Versjon } | null)?.deck ?? null;

  it('sends what was changed once the keys rest, and only that', async () => {
    const sent: unknown[] = [];
    const store = new StudioLagring('x', first, (c, stamp) => {
      sent.push([c, stamp]);
      return Promise.resolve({ title: 'Nytt namn', doc: first.doc, stamp: 1 });
    });
    store.edit({ title: 'Nytt' });
    store.edit({ title: 'Nytt namn' });
    expect(store.state.kind).toBe('saving');
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual([[{ title: 'Nytt namn' }, 0]]);
    expect([store.state.kind, store.unsent]).toEqual(['saved', false]);
  });
  it('puts the slides of two screens together, and says when both wrote on one', async () => {
    const theirs = {
      ...first,
      doc: change(change(first.doc, 0, 'Deira'), 1, 'Deira to'),
      stamp: 5,
    };
    const send = vi
      .fn<Send>()
      .mockRejectedValueOnce(new ApiError(409, 'Endra', { deck: theirs }))
      .mockImplementation((c) => Promise.resolve({ ...theirs, ...c, stamp: 6 }));
    const store = new StudioLagring('y', first, send, now);
    const both = vi.fn();
    const shown = vi.fn();
    store.onConflict = both;
    store.attach(shown);
    store.edit({ doc: change(first.doc, 1, 'Mitt to') });
    await vi.advanceTimersByTimeAsync(1000);
    expect(send.mock.calls.map(([, stamp]) => stamp)).toEqual([0, 5]);
    const texts = store.local.doc.content!.map((s) => s.content![0]!.content![0]!.text);
    expect(texts).toEqual(['Deira', 'Mitt to']);
    expect(both).toHaveBeenCalledWith(1);
    expect(shown).toHaveBeenCalled();
    expect(store.unsent).toBe(false);
  });
  it('keeps the text in the tab while there is no connection, and sends it later', async () => {
    const send = vi.fn<Send>().mockRejectedValue(new ApiError(0, 'Utan nett'));
    const store = new StudioLagring('z', first, send, now);
    store.edit({ doc: change(first.doc, 0, 'Utan nett') });
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.state.kind).toBe('offline');
    store.dispose();
    // The page is read anew: the text is there, and goes when it can.
    const later = vi.fn<Send>((c) => Promise.resolve({ ...first, ...c, stamp: 1 }));
    const again = new StudioLagring('z', first, later, now);
    expect(again.unsent).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(later).toHaveBeenCalledTimes(1);
    expect(again.unsent).toBe(false);
    expect(new StudioLagring('z', first, later, now).unsent).toBe(false);
  });
  it('stops at what the server refuses, and tries again when asked', async () => {
    const send = vi
      .fn<Send>()
      .mockRejectedValueOnce(new ApiError(409, 'Det finst alt ein mal med dette namnet.'))
      .mockImplementation((c) => Promise.resolve({ ...first, ...c, stamp: 1 }));
    const store = new StudioLagring('w', first, send);
    store.edit({ title: 'Teke' });
    await vi.advanceTimersByTimeAsync(9000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.state).toEqual({
      kind: 'error',
      message: 'Det finst alt ein mal med dette namnet.',
    });
    expect(await store.flush()).toBe(true);
  });
});
