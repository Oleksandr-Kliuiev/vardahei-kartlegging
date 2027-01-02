// What the report says, said on a slide (2.47): the same findings, measures and numbers, each as one block that is read
// from the back of a room — a title and a sentence, not the whole comment. Pure, from the sheet with every part on and
// the document as somebody has written it. The words a template has for the client are here too.
import { type DocNode, keyOf, plain } from '@varde/schema/report-doc';
import type { Delar } from '@varde/schema/report-mal';
import { LEVELS } from './insight-input.js';
import { figures, since } from './report-doc-compose.js';
import type { Sheet } from './report-sheet.js';
import { longDay } from './report-since.js';
import { VARDAHEI_CONTACT } from '../reports/contact.js';
import { osloDay } from '../reports/report-parts.js';

const text = (value: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (value: string, stil: string | null = null, ...marks: string[]): DocNode => ({
  type: 'paragraph',
  ...(stil ? { attrs: { stil } } : {}),
  ...(value ? { content: [text(value, ...marks)] } : {}),
});

const SAID = 170;
/** The first sentences that have room; of one that is too long, as many words as have. */
export function short(value: string, most = SAID): string {
  const t = value.replace(/\s+/g, ' ').trim();
  if (t.length <= most) return t;
  let out = '';
  for (const s of t.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? []) {
    if ((out + s).trim().length > most) break;
    out += s;
  }
  if (out.trim()) return out.trim();
  return `${t
    .slice(0, most)
    .replace(/\s+\S*$/, '')
    .replace(/[,;:–-]+$/, '')} …`;
}
const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** The keys of the report are its own: a block on a slide is a copy. */
function bare(n: DocNode): DocNode {
  const attrs = Object.fromEntries(
    Object.entries(n.attrs ?? {}).filter(([k]) => k !== 'key' && k !== 'item'),
  );
  return {
    type: n.type,
    ...(n.text === undefined ? {} : { text: n.text }),
    ...(n.marks ? { marks: n.marks } : {}),
    ...(Object.keys(attrs).length ? { attrs } : {}),
    ...(n.content ? { content: n.content.map(bare) } : {}),
  };
}

export function slideParts(sheet: Sheet, doc: DocNode): Delar {
  const written = (key: string) =>
    (doc.content ?? []).filter((n) => keyOf(n)?.startsWith(key) && n.type !== 'heading');
  const found = (sheet.funn ?? [])
    .flatMap((g) => g.blocks.map((b) => ({ ...b, area: g.title })))
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const finding = (title: string, level: string, under: string, said: string | null): DocNode => ({
    type: 'funn',
    attrs: { nivaa: level },
    content: [
      p(title, null, 'bold'),
      ...(under ? [p(under, 'kjelde')] : []),
      ...(said?.trim() ? [{ type: 'kom', content: [p(short(said))] }] : []),
    ],
  });
  const samandrag = written('samandrag/')
    .map(bare)
    .filter((n) => plain(n).trim());
  const changes = since(sheet).filter((n) => n.type === 'rad');
  const out: Delar = {
    samandrag,
    tal: figures(sheet).slice(0, 1).map(bare),
    endring: [
      ...(sheet.endring?.line ? [p(sheet.endring.line)] : []),
      ...changes.slice(0, 7).map(bare),
    ],
    tiltak: (sheet.tiltak ?? []).map((t) => ({
      type: 'rad',
      content: [
        { type: 'radv', content: [p(t.action, null, 'bold'), p(t.area, 'liten')] },
        { type: 'radh', content: [p(t.due)] },
      ],
    })),
    funn: found.map((b) => finding(b.title, b.level, b.area, b.comment)),
    bra: [
      ...(sheet.bra ?? []).map((b) => finding(b.title, 'ok', '', b.comment)),
      ...(sheet.orden ?? []).map((line) => finding(line, 'ok', '', null)),
    ],
    uvisst: (sheet.uvisst ?? []).map((line) => finding(line, '', '', null)),
    vidare: [
      ...written('vidare/1')
        .map(bare)
        .filter((n) => plain(n).trim()),
    ],
    grunnlag: written('grunnlag/').map(bare),
  };
  return Object.fromEntries(Object.entries(out).filter(([, blocks]) => blocks.length));
}

const MONTH = new Intl.DateTimeFormat('nn-NO', {
  timeZone: 'Europe/Oslo',
  month: 'long',
  year: 'numeric',
});
/** What a template writes as {{kunde}}, {{månad}} and the others. */
export const wordsOf = (client: string, now: Date): Record<string, string> => ({
  kunde: client,
  månad: capital(MONTH.format(now)),
  dato: longDay(osloDay(now)),
  år: osloDay(now).slice(0, 4),
  kontakt: VARDAHEI_CONTACT.name,
  telefon: VARDAHEI_CONTACT.phone,
  epost: VARDAHEI_CONTACT.email,
});
