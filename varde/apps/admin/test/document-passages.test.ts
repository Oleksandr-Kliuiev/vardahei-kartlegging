import { describe, expect, it } from 'vitest';
import { markedPassages, searchPassages } from '../src/document-passages.js';
import type { Highlight } from '../src/innsikt-models.js';

describe('document passages', () => {
  it('returns offsets in the original text with Norwegian letters, supplementary characters and PDF line breaks', () => {
    const text = 'İ 🧭 Første\n   ÅR · første år';
    const { hits } = searchPassages(text, ' FØRSTE år ');
    expect(hits.map((r) => text.slice(r.start, r.end))).toEqual(['Første\n   ÅR', 'første år']);
  });
  it('treats punctuation as text and bounds memory for common terms', () => {
    const term = '[a]+? \\ (1.2) $';
    expect(searchPassages(term, term).hits).toEqual([{ start: 0, end: term.length }]);
    expect(searchPassages('abc', '   ').hits).toEqual([]);
    expect(searchPassages('a'.repeat(500), 'a').more).toBe(false);
    const common = searchPassages('a'.repeat(2000000), 'a');
    expect(common.more).toBe(true);
    expect(common.hits).toHaveLength(500);
  });
  it('resolves highlights by file and exact offsets and leaves repeated quotes distinct', () => {
    const row = (id: string, document: string, start: number, end: number): Highlight => ({
      kind: 'document',
      id,
      ref: { document, start, end },
      origin: 'dok',
      level: 'bor',
      created_by: 'test',
      created_at: '',
      title: null,
      source: '',
      has_comment: id === 'b',
    });
    expect(
      markedPassages('one one', 'file', [
        row('b', 'file', 4, 7),
        row('a', 'file', 0, 3),
        row('c', 'other', 0, 3),
        row('d', 'file', -1, 2),
        row('e', 'file', 7, 8),
        row('f', 'file', 2, 2),
      ]),
    ).toEqual([
      { id: 'a', start: 0, end: 3, hasComment: false },
      { id: 'b', start: 4, end: 7, hasComment: true },
    ]);
  });
});
