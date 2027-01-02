// What a document of the report may hold (2.43): the blocks and the marks of the editor and their few attributes,
// each with the values it knows. Everything else is left out, so what is kept and printed is only what the editor
// can draw: no address but a web page, a letter or a phone, no picture but those of this report.
import { BadRequestException } from '@nestjs/common';
import type { DocMark, DocNode } from '@varde/schema/report-doc';
import { reinGraf } from '@varde/schema/report-graf';
import { FLETT } from '@varde/schema/report-mal';

const LIMIT = { nodes: 8000, depth: 14, text: 300_000 };
const KEY = /^[\w./:-]{1,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HREF = /^(https?:\/\/|mailto:|tel:)[^\s<>"]{1,2000}$/i;
const COLORS = ['graa', 'blaa', 'gron', 'gul', 'oransje', 'raud', 'lyng'];

type Check = (v: unknown) => unknown;
const one =
  (...values: unknown[]): Check =>
  (v) =>
    values.includes(v) ? v : undefined;
const like =
  (re: RegExp): Check =>
  (v) =>
    typeof v === 'string' && re.test(v) ? v : undefined;
const whole =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
const words =
  (max: number): Check =>
  (v) =>
    typeof v === 'string' && v ? noControl(v).slice(0, max) : undefined;
const widths: Check = (v) =>
  Array.isArray(v) && v.length <= 12 && v.every((w) => whole(20, 2000)(w) !== undefined)
    ? v
    : undefined;
/** A character no keyboard makes and no database keeps. */
const noControl = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const key = like(KEY);
const item = like(UUID);
const farge = one(...COLORS);
const just = one('midt', 'hogre');
const NODES: Record<string, Record<string, Check>> = {
  paragraph: { key, just, stil: one('liten', 'stor', 'gruppe', 'kjelde') },
  heading: { key, just, level: one(1, 2, 3) },
  bulletList: { key },
  orderedList: { key, start: whole(0, 9999) },
  listItem: {},
  hardBreak: {},
  horizontalRule: { key },
  sideskift: { key },
  logo: { key },
  boks: { key, farge },
  tal: { key },
  talboks: { key, farge },
  rad: { key, item },
  radv: { key },
  radh: { key },
  funn: { key, item, nivaa: one('kritisk', 'bor', 'ok') },
  kom: { key },
  bilete: { key, just, bilete: item, alt: words(500), breidd: whole(10, 100) },
  fot: { key },
  // 2.45: a chart (its numbers are read by report-graf.ts), columns side by side, and a front page.
  graf: { key, just, breidd: one(50, 75, 100) },
  kolonnar: { key },
  kolonne: {},
  framside: { key, bakgrunn: one('fjord', 'blaa', 'kvit') },
  table: { key },
  tableRow: {},
  tableHeader: { colspan: whole(1, 12), rowspan: whole(1, 200), colwidth: widths, farge },
  tableCell: { colspan: whole(1, 12), rowspan: whole(1, 200), colwidth: widths, farge },
};
/** A slide, at the top of a presentation and nowhere else (2.47); and the places of a template (2.46). */
const SLIDE: Record<string, Check> = {
  key,
  oppsett: one('tittel', 'kapittel', 'innhald'),
  bakgrunn: one('kvit', 'lys', 'blaa', 'fjord'),
  tett: one(true),
  notat: words(4000),
};
const PLACE: Record<string, Check> = { kva: one(...FLETT), maks: whole(1, 12) };
const SLIDES = 80;
const MARKS: Record<string, Record<string, Check>> = {
  bold: {},
  italic: {},
  underline: {},
  strike: {},
  lenkje: { href: like(HREF) },
  farge: { farge },
  marker: { farge },
};

const bad = () => new BadRequestException('Dokumentet kan ikkje lagrast slik det er.');
const big = () =>
  new BadRequestException('Rapporten er for lang til å lagrast. Del han opp, eller ta ut noko.');
const known = (checks: Record<string, Check>, attrs: unknown) => {
  const given = (attrs && typeof attrs === 'object' ? attrs : {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(checks).flatMap(([k, check]) => {
      const v = Object.hasOwn(given, k) ? check(given[k]) : undefined;
      return v === undefined ? [] : [[k, v]];
    }),
  );
};

/** `mal`: a template, with places for what the report says. `slides`: a presentation. */
export function cleanDoc(
  input: unknown,
  { mal = false, slides = false }: { mal?: boolean; slides?: boolean } = {},
): DocNode {
  let nodes = 0;
  let length = 0;
  const marks = (list: unknown): DocMark[] =>
    (Array.isArray(list) ? list : []).flatMap((m: unknown) => {
      const { type, attrs } = (m ?? {}) as Record<string, unknown>;
      const checks =
        typeof type === 'string' && Object.hasOwn(MARKS, type) ? MARKS[type] : undefined;
      if (!checks) return [];
      const kept = known(checks, attrs);
      // A link to nowhere and a colour without a name are no marks.
      if (Object.keys(checks).length !== Object.keys(kept).length) return [];
      return [{ type: type as string, ...(Object.keys(kept).length ? { attrs: kept } : {}) }];
    });
  const clean = (raw: unknown, depth: number): DocNode => {
    nodes += 1;
    if (nodes > LIMIT.nodes || depth > LIMIT.depth) throw big();
    const n = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || !n.text) throw bad();
      const value = noControl(n.text);
      length += value.length;
      if (length > LIMIT.text) throw big();
      const kept = marks(n.marks);
      return { type: 'text', text: value || ' ', ...(kept.length ? { marks: kept } : {}) };
    }
    const block =
      typeof n.type === 'string' && Object.hasOwn(NODES, n.type) ? NODES[n.type] : undefined;
    const top = slides && depth === 1;
    const checks = top ? SLIDE : n.type === 'flett' && mal ? PLACE : block;
    if (!checks || (top && n.type !== 'lysbilete')) throw bad();
    const attrs = known(checks, n.attrs);
    if (n.type === 'bilete' && !attrs.bilete) throw bad();
    if (n.type === 'graf')
      Object.assign(attrs, reinGraf((n.attrs ?? {}) as Record<string, unknown>));
    const content = Array.isArray(n.content) ? n.content.map((c) => clean(c, depth + 1)) : [];
    return {
      type: n.type as string,
      ...(Object.keys(attrs).length ? { attrs } : {}),
      ...(content.length ? { content } : {}),
    };
  };
  const doc = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (doc.type !== 'doc' || !Array.isArray(doc.content)) throw bad();
  if (slides && (!doc.content.length || doc.content.length > SLIDES)) throw bad();
  return { type: 'doc', content: doc.content.map((c) => clean(c, 1)) };
}

/** The pictures the document shows. */
export function picturesOf(doc: DocNode): string[] {
  return [
    ...new Set(
      (doc.content ?? []).flatMap(function of(n: DocNode): string[] {
        return n.type === 'bilete' ? [String(n.attrs?.bilete)] : (n.content ?? []).flatMap(of);
      }),
    ),
  ];
}
