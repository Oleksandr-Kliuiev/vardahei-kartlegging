import type { Highlight } from './innsikt-models.js';

export interface Excerpt {
  start: number;
  end: number;
}

export type Marked = Excerpt & { id: string; hasComment: boolean };
export const locationOf = (part: Excerpt) => part.start + ':' + part.end;

// Offsets belong to this exact file. Do not search by quote: identical paragraphs can occur twice.
export function markedPassages(text: string, document: string, highlights: readonly Highlight[]) {
  const saved: Marked[] = [];
  for (const h of highlights) {
    if (h.kind !== 'document' || h.ref.document !== document) continue;
    const { start, end } = h.ref;
    if (
      typeof start !== 'number' ||
      !Number.isInteger(start) ||
      start < 0 ||
      typeof end !== 'number' ||
      !Number.isInteger(end) ||
      end <= start ||
      end > text.length
    )
      continue;
    saved.push({ start, end, id: h.id, hasComment: !!h.has_comment });
  }
  return saved.sort((a, b) => a.start - b.start || a.end - b.end);
}

// Keep the original UTF-16 offsets even for case folds and PDF line breaks.
// A single letter in a long document must not allocate millions of results.
export function searchPassages(text: string, query: string) {
  const hits: Excerpt[] = [];
  const term = query.trim();
  if (term) {
    const words = term.split(/\s+/u).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(words.join('\\s+'), 'giu');
    for (const match of text.matchAll(pattern)) {
      if (hits.length === 500) return { hits, more: true };
      hits.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  return { hits, more: false };
}
