// Templates for reports and presentations (2.46): a document with places in it. A place (`flett`) stands for a part of the
// client's report, a chart names its source, and {{kunde}} is the name of the client. Filled with what the portal knows
// of a client (`Material`, made by the server) a template is an ordinary document, and the other way round: what is made
// for one client becomes a template with everything about that client taken out. Pure, and the same code fills the preview
// in the library and the document itself, so what is chosen is what comes.
import { canonical, type DocNode, keyOf, partOf } from './report-doc.js';
import {
  eigneOrd,
  fyllGraf,
  type Graf,
  type Grafar,
  grafAv,
  grafTom,
  reinGraf,
} from './report-graf.js';

export const MAL_SLAG = ['rapport', 'presentasjon'] as const;
export type MalSlag = (typeof MAL_SLAG)[number];

/** The parts of the report a template can ask for. «hovud» is the logo, the title and the month; «fot» the last line. */
export const FLETT = [
  'hovud',
  'samandrag',
  'tal',
  'endring',
  'tiltak',
  'funn',
  'bra',
  'uvisst',
  'vidare',
  'grunnlag',
  'fot',
] as const;
export type Flett = (typeof FLETT)[number];
export type Delar = Partial<Record<Flett, DocNode[]>>;

export interface Material {
  /** What {{kunde}} and the others stand for. */
  ord: Record<string, string>;
  grafar: Grafar;
  /** The parts as the report has them, and as they are said on a slide. */
  rapport: Delar;
  presentasjon: Delar;
}

const ORD = /\{\{\s*([a-zæøå]+)\s*\}\}/gi;
const medOrd = (t: string, ord: Record<string, string>) =>
  t.replace(ORD, (all, name: string) => ord[name.toLowerCase()] ?? all);

/** Every chart of the portal with the numbers of today. */
const erKjelde = (n: DocNode) => n.type === 'graf' && typeof n.attrs?.kjelde === 'string';
export const harKjelde = (n: DocNode): boolean => erKjelde(n) || (n.content ?? []).some(harKjelde);
export function medGrafar(n: DocNode, grafar: Grafar): DocNode {
  if (erKjelde(n)) return { ...n, attrs: fyllGraf(n.attrs!, grafar) };
  if (!n.content || !harKjelde(n)) return n;
  return { ...n, content: n.content.map((c) => medGrafar(c, grafar)) };
}

const utanNokkel = (attrs: Record<string, unknown> | undefined) =>
  Object.fromEntries(Object.entries(attrs ?? {}).filter(([k]) => k !== 'key' && k !== 'item'));
const node = (n: DocNode, attrs: Record<string, unknown>, content?: DocNode[]): DocNode => ({
  type: n.type,
  ...(n.marks ? { marks: n.marks } : {}),
  ...(Object.keys(attrs).length ? { attrs } : {}),
  ...(content?.length ? { content } : {}),
});

/** The key of a block on a slide that was taken from the report: it can be fetched again. */
const HENTA = 'm';
const hentaNokkel = (kva: Flett, i: number, maks: unknown) =>
  `${HENTA}/${kva}/${typeof maks === 'number' ? maks : 0}/${i}`;
function hentaAv(n: DocNode): { kva: Flett; maks: number; i: number } | null {
  const [m, kva, maks, i] = (keyOf(n) ?? '').split('/');
  if (m !== HENTA || !FLETT.includes(kva as Flett)) return null;
  return { kva: kva as Flett, maks: Number(maks) || 0, i: Number(i) || 0 };
}
function henta(delar: Delar, kva: Flett, maks: number): DocNode[] {
  const all = delar[kva] ?? [];
  return (maks ? all.slice(0, maks) : all).map((n, i) => ({
    ...n,
    attrs: { ...utanNokkel(n.attrs), key: hentaNokkel(kva, i, maks) },
  }));
}

/** A part of the report as blocks for a slide, each marked with where it is from. */
export const hentDel = (m: Material, kva: Flett, maks = 0) => henta(m.presentasjon, kva, maks);
/** A chart of the portal shows other numbers than the portal has now. */
export function gamleTal(n: DocNode, grafar: Grafar): boolean {
  if (!erKjelde(n)) return (n.content ?? []).some((c) => gamleTal(c, grafar));
  const now = fyllGraf(n.attrs!, grafar);
  return !grafTom(grafAv(now)) && canonical({ ...n, attrs: now }) !== canonical(n);
}

export interface Utfylt {
  doc: DocNode;
  /** What the template asks for and this client has nothing of: left out. */
  manglar: string[];
}

/** The template as a document of this client. What there is nothing to say of is left out, with the columns and the slide
 * that stood there for it alone. */
export function utfyll(mal: DocNode, slag: MalSlag, m: Material): Utfylt {
  const manglar = new Set<string>();
  const delar = m[slag];
  /** `null`: it was there for something this client does not have. */
  const fyll = (n: DocNode): DocNode[] | null => {
    if (n.type === 'text') return [{ ...n, text: medOrd(n.text ?? '', m.ord) || ' ' }];
    if (n.type === 'flett') {
      const kva = n.attrs?.kva as Flett;
      const maks = Number(n.attrs?.maks) || 0;
      // In the report a part keeps its keys: it goes on following the findings and the numbers.
      const blocks = slag === 'rapport' ? (delar[kva] ?? []) : henta(delar, kva, maks);
      if (blocks.length) return blocks;
      manglar.add(kva);
      return null;
    }
    if (n.type === 'graf') {
      const attrs = fyllGraf(utanNokkel(n.attrs), m.grafar);
      const g = grafAv(attrs);
      if (g.kjelde && grafTom(g)) {
        manglar.add(`graf:${g.kjelde}`);
        return null;
      }
      const words = { ...attrs, ...(g.tittel ? { tittel: medOrd(g.tittel, m.ord) } : {}) };
      return [node(n, words)];
    }
    if (!n.content) return [node(n, utanNokkel(n.attrs))];
    let asked = false;
    let came = false;
    const content = n.content.flatMap((c) => {
      const out = fyll(c);
      if (out === null) asked = true;
      else if (c.type === 'flett' || erKjelde(c) || (STAD.has(c.type) && spor(c))) came = true;
      return out ?? [];
    });
    const attrs = utanNokkel(n.attrs);
    if (typeof attrs.notat === 'string') attrs.notat = medOrd(attrs.notat, m.ord);
    // A place that was there for what did not come goes with it, whatever heading it had.
    if (STAD.has(n.type) && asked && !came) return null;
    if (n.type === 'kolonnar' && content.length < 2) return content[0]?.content ?? null;
    return [node(n, attrs, content)];
  };
  const list = mal.content ?? [];
  const out = list.map((n) => fyll(n) ?? []);
  const content = out.filter((_, i) => !tittelUtan(list, out, i)).flat();
  return { doc: { type: 'doc', content }, manglar: [...manglar] };
}
/** A heading of the template goes when nothing came of what it was written over: what stands until the next heading or
 * the next part, which has a heading of its own. */
function tittelUtan(list: readonly DocNode[], out: readonly DocNode[][], i: number): boolean {
  const n = list[i]!;
  if (n.type !== 'heading' || Number(n.attrs?.level ?? 2) === 1) return false;
  const next = list[i + 1];
  if (!next || next.type === 'heading' || next.type === 'sideskift') return false;
  const more = list.slice(i + 2).findIndex((x) => SLUTT.has(x.type));
  const end = next.type === 'flett' ? i + 2 : more < 0 ? list.length : i + 2 + more;
  return out.slice(i + 1, end).every((blocks) => !blocks.length);
}
const SLUTT = new Set(['heading', 'flett', 'sideskift']);
const STAD = new Set(['lysbilete', 'kolonne', 'kolonnar', 'boks']);
const spor = (n: DocNode): boolean =>
  n.type === 'flett' || erKjelde(n) || (n.content ?? []).some(spor);

/** The slides with what the portal and the report say today; the rest stays as somebody has made it. A block that was
 * taken from the report and has been deleted since stays away. */
export function friskOpp(doc: DocNode, m: Material): DocNode {
  const go = (n: DocNode): DocNode => {
    if (erKjelde(n)) {
      const attrs = fyllGraf(n.attrs!, m.grafar);
      return grafTom(grafAv(attrs)) ? n : { ...n, attrs };
    }
    if (!n.content) return n;
    const out: DocNode[] = [];
    for (let i = 0; i < n.content.length; i++) {
      const c = n.content[i]!;
      const from = hentaAv(c);
      if (!from) {
        out.push(go(c));
        continue;
      }
      let last = i;
      while (last + 1 < n.content.length) {
        const next = hentaAv(n.content[last + 1]!);
        if (next?.kva !== from.kva) break;
        last += 1;
      }
      const fresh = henta(m.presentasjon, from.kva, from.maks);
      out.push(...(fresh.length ? fresh : n.content.slice(i, last + 1)));
      i = last;
    }
    return { ...n, content: out };
  };
  return go(doc);
}

const ramme: Record<string, Flett> = {
  'ramme/logo': 'hovud',
  'ramme/tittel': 'hovud',
  'ramme/meta': 'hovud',
  'ramme/fot': 'fot',
};
/** The part of the report a block was written for by Varde. */
function delAv(n: DocNode, slag: MalSlag): { kva: Flett; maks: number } | null {
  const key = keyOf(n) ?? '';
  if (slag === 'presentasjon') return hentaAv(n);
  const kva = ramme[key] ?? partOf(key);
  return key.includes('/') && FLETT.includes(kva as Flett) ? { kva: kva as Flett, maks: 0 } : null;
}

/** The report part by part, as a template puts them in. */
export function delarAv(doc: DocNode): Delar {
  const out: Delar = {};
  for (const n of doc.content ?? []) {
    const del = delAv(n, 'rapport');
    if (del) (out[del.kva] ??= []).push(n);
  }
  return out;
}

/** A document of a client as a template. What Varde writes becomes a place for it, the numbers go from every chart, the
 * pictures go, and the name of the client becomes {{kunde}}. What somebody has written stands: that is the template. */
export function malAv(doc: DocNode, slag: MalSlag, ord: Record<string, string>): DocNode {
  const names = Object.entries(ord)
    .filter(([, said]) => said.trim().length > 1)
    .sort(([, a], [, b]) => b.length - a.length);
  const utan = (t: string) =>
    names.reduce((s, [name, said]) => s.split(said).join(`{{${name}}}`), t);
  const list = (content: readonly DocNode[], seen: Set<string>): DocNode[] =>
    content.flatMap((n): DocNode[] => {
      const del = delAv(n, slag);
      if (del) {
        // Once per document in a report, where a part is in one place; on slides once where it stands.
        if (seen.has(del.kva)) return [];
        seen.add(del.kva);
        return [
          { type: 'flett', attrs: { kva: del.kva, ...(del.maks ? { maks: del.maks } : {}) } },
        ];
      }
      if (n.type === 'bilete') return [];
      if (n.type === 'text') return [{ ...n, text: utan(n.text ?? '') }];
      const attrs = utanNokkel(n.attrs);
      if (n.type === 'graf') return [node(n, tomGraf(attrs, utan))];
      if (typeof attrs.notat === 'string') attrs.notat = utan(attrs.notat);
      if (!n.content) return [node(n, attrs)];
      const inside = list(n.content, slag === 'rapport' ? seen : new Set());
      // A column or a box that held a picture alone is still a place to write in.
      return [node(n, attrs, inside.length || !ROM.has(n.type) ? inside : [{ type: 'paragraph' }])];
    });
  return { type: 'doc', content: list(doc.content ?? [], new Set()) };
}
const ROM = new Set(['lysbilete', 'kolonne', 'boks', 'framside', 'radv', 'radh']);
function tomGraf(attrs: Record<string, unknown>, utan: (t: string) => string) {
  const g = grafAv(attrs);
  const { breidd, just } = attrs;
  const ramme = { ...(breidd ? { breidd } : {}), ...(just ? { just } : {}) };
  const said = Object.fromEntries(
    Object.entries(g.kjelde ? eigneOrd(attrs) : { tittel: g.tittel, merknad: g.merknad }).map(
      ([k, v]) => [k, utan(v)],
    ),
  );
  const rader = g.kjelde
    ? []
    : g.rader.map(([namn, ...t]): Graf['rader'][number] => [utan(namn), ...t.map(() => null)]);
  const serier = g.kjelde ? [] : g.serier;
  const bare = { form: g.form, kjelde: g.kjelde, eining: g.kjelde ? '' : g.eining };
  const maks = g.kjelde ? null : g.maks;
  const fargar = g.kjelde ? [] : g.fargar;
  return { ...ramme, ...reinGraf({ ...bare, maks, fargar, ...said, serier, rader }) };
}
