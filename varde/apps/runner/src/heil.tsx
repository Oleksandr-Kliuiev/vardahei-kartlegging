// Names and amounts that a line break must not split: «IT-hending», «jobb-e-post», «2 første», «200 000 kr».
// Only the way the line breaks changes; the text itself, read aloud, copied or tested, is untouched.
import type { ComponentChildren } from 'preact';

const PIECE = /\d(?:[\d\s.,–-]*\d)?\s\p{L}+|[\p{L}\d]+(?:-[\p{L}\d]+)+/gu;
/** Longer than this it may be wider than the line of a narrow phone, and must be free to break. */
const LONGEST = 22;

export function heil(text: string): ComponentChildren {
  const out: ComponentChildren[] = [];
  let from = 0;
  for (const m of text.matchAll(PIECE)) {
    if (m[0].length > LONGEST) continue;
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(<span class="heil">{m[0]}</span>);
    from = m.index + m[0].length;
  }
  if (!out.length) return text;
  if (from < text.length) out.push(text.slice(from));
  return out;
}
