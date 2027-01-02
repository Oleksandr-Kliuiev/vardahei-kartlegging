// What the report is made of (2.43), as the editor knows it: the blocks the server writes (report-doc-compose.ts in
// the API) and those a person puts in. The same schema draws the sheet that is edited, the one that is printed and
// a version that is kept, so all three look alike. No style attributes: the page allows none, and the styles are in
// rapport-dokument.css. A presentation (2.47) is the same blocks on slides, and a template (2.46) has places among them.
import { Extension, Mark, mergeAttributes, Node, type AnyExtension } from '@tiptap/core';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import type { DOMOutputSpec } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import type { Grafar } from '@varde/schema/report-graf';
import { FLETT, type Flett } from '@varde/schema/report-mal';
import type { DocNode } from '@varde/schema/report-doc';
import { GrafNode } from './graf-node.js';
import logo from './logo.png';

export const FARGAR = [
  ['graa', 'Grå'],
  ['blaa', 'Blå'],
  ['gron', 'Grøn'],
  ['gul', 'Gul'],
  ['oransje', 'Oransje'],
  ['raud', 'Raud'],
  ['lyng', 'Lyng'],
] as const;
export type Farge = (typeof FARGAR)[number][0];

/** An attribute that is written as `data-…`, so it survives a cut and a paste inside the report. */
const data = (name: string, fallback: string | number | null = null, number = false) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return v === null ? fallback : number ? Number(v) || fallback : v;
  },
  renderHTML: (attrs: Record<string, unknown>) => {
    const v = attrs[name];
    return typeof v === 'string' || typeof v === 'number' ? { [`data-${name}`]: String(v) } : {};
  },
});

const block = (
  name: string,
  rule: {
    content?: string;
    css: string;
    group?: string;
    attrs?: Record<string, ReturnType<typeof data>>;
    atom?: boolean;
    inside?: boolean;
  },
) =>
  Node.create({
    name,
    group: rule.group ?? 'block',
    ...(rule.content ? { content: rule.content } : {}),
    atom: rule.atom ?? false,
    isolating: !rule.atom,
    defining: !rule.atom,
    selectable: !rule.inside,
    addAttributes: () => rule.attrs ?? {},
    parseHTML: () => [{ tag: `div[data-del="${name}"]` }],
    renderHTML: ({ HTMLAttributes }) => {
      const attrs = mergeAttributes({ 'data-del': name, class: rule.css }, HTMLAttributes);
      return rule.atom ? ['div', attrs] : ['div', attrs, 0];
    },
  });

const FLYT = '(paragraph | bulletList | orderedList | table | bilete | horizontalRule)';
const STILAR = ['liten', 'stor', 'gruppe', 'kjelde'] as const;
export type Stil = (typeof STILAR)[number];

const Avsnitt = Node.create({
  name: 'paragraph',
  priority: 1000,
  group: 'block',
  content: 'inline*',
  addAttributes: () => ({
    stil: {
      default: null,
      parseHTML: (el: HTMLElement) => STILAR.find((s) => el.classList.contains(`d-${s}`)) ?? null,
      renderHTML: (attrs: { stil?: string | null }) =>
        attrs.stil ? { class: `d-${attrs.stil}` } : {},
    },
    just: data('just'),
  }),
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: ({ HTMLAttributes }) => ['p', HTMLAttributes, 0],
});

/** Level 1 is the title of the report. The page has the h1, so the sheet starts at h2. */
const Overskrift = Node.create({
  name: 'heading',
  group: 'block',
  content: 'inline*',
  defining: true,
  addAttributes: () => ({
    level: { default: 2, rendered: false },
    just: data('just'),
  }),
  parseHTML: () => [
    { tag: 'h1', attrs: { level: 2 } },
    { tag: 'h2[data-tittel]', attrs: { level: 1 } },
    { tag: 'h2', attrs: { level: 2 } },
    { tag: 'h3[data-del]', attrs: { level: 2 } },
    { tag: 'h3', attrs: { level: 3 } },
    { tag: 'h4', attrs: { level: 3 } },
  ],
  renderHTML: ({ node, HTMLAttributes }) => {
    const level = Number(node.attrs['level']);
    const mark = level === 1 ? { 'data-tittel': '' } : level === 2 ? { 'data-del': '' } : {};
    return [`h${level + 1}`, mergeAttributes(mark, HTMLAttributes), 0];
  },
});

const Logo = Node.create({
  name: 'logo',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'div[data-del="logo"]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes({ 'data-del': 'logo', class: 'd-logo' }, HTMLAttributes),
    ['img', { src: logo, alt: 'Vardahei IT', width: '100', height: '20', draggable: 'false' }],
  ],
});

/** Where the pictures of this client's report are read. */
export const bileteUrl = (client: string, id = '') =>
  `/api/admin/clients/${client}/report/images/${id}`;
const Bilete = Node.create<{ client: string }>({
  name: 'bilete',
  group: 'block',
  content: 'inline*',
  isolating: true,
  addOptions: () => ({ client: '' }),
  addAttributes: () => ({
    bilete: data('bilete'),
    alt: data('alt'),
    breidd: data('breidd', 100, true),
    just: data('just'),
  }),
  parseHTML: () => [{ tag: 'figure[data-bilete]', contentElement: 'figcaption' }],
  renderHTML({ node, HTMLAttributes }) {
    const { bilete, alt, breidd } = node.attrs as Record<string, string | number | null>;
    const img = {
      src: bileteUrl(this.options.client, String(bilete)),
      alt: alt ?? '',
      width: `${breidd ?? 100}%`,
      draggable: 'false',
    };
    return [
      'figure',
      mergeAttributes({ class: 'd-bilete' }, HTMLAttributes),
      ['img', img],
      ['figcaption', 0],
    ];
  },
});

const farga = (name: 'farge' | 'marker', tag: string) =>
  Mark.create({
    name,
    addAttributes: () => ({ farge: data('farge') }),
    parseHTML: () => [{ tag: `${tag}[data-farge]` }],
    renderHTML: ({ HTMLAttributes }) => [
      tag,
      mergeAttributes({ class: `d-${name}` }, HTMLAttributes),
      0,
    ],
  });

export const LENKJE = /^(https?:\/\/|mailto:|tel:)[^\s<>"]+$/i;
const Lenkje = Mark.create({
  name: 'lenkje',
  inclusive: false,
  addAttributes: () => ({ href: { default: null } }),
  parseHTML: () => [
    {
      tag: 'a[href]',
      getAttrs: (el) => (LENKJE.test(el.getAttribute('href') ?? '') ? null : false),
    },
  ],
  renderHTML: ({ HTMLAttributes }) => [
    'a',
    mergeAttributes(HTMLAttributes, { rel: 'noopener noreferrer', target: '_blank' }),
    0,
  ],
});

/** What a block is about. It is never copied by a new line: what comes after a block is somebody's own. */
const Nokkel = Extension.create<{ meir: string[] }>({
  name: 'nokkel',
  addOptions: () => ({ meir: [] }),
  addGlobalAttributes() {
    return [
      {
        types: [
          ...this.options.meir,
          ...['paragraph', 'heading', 'bulletList', 'orderedList', 'horizontalRule', 'table'],
          ...['logo', 'tal', 'talboks', 'rad', 'radv', 'radh', 'funn', 'kom', 'boks', 'bilete'],
          ...['sideskift', 'fot', 'graf', 'kolonnar', 'framside'],
        ],
        attributes: { key: { ...data('key'), keepOnSplit: false } },
      },
    ];
  },
});

/** Drawn columns are shares of the page: a table somebody has pulled wide still fits the paper. */
const Tabell = Table.extend({
  renderHTML({ node, HTMLAttributes }) {
    const widths: (number | null)[] = [];
    node.firstChild?.forEach((cell) => {
      const { colspan, colwidth } = cell.attrs as { colspan: number; colwidth: number[] | null };
      for (let i = 0; i < colspan; i++) widths.push(colwidth?.[i] ?? null);
    });
    const total = widths.reduce<number>((n, w) => n + (w ?? 0), 0);
    const share = widths.every((w) => w) ? (w: number | null) => `${(100 * w!) / total}%` : null;
    return [
      'table',
      mergeAttributes({ class: 'd-tabell' }, HTMLAttributes),
      [
        'colgroup',
        {},
        ...widths.map((w) => ['col', share ? { width: share(w) } : w ? { width: String(w) } : {}]),
      ],
      ['tbody', 0],
    ] as DOMOutputSpec;
  },
});

/** One slide. What is said about it to whoever holds the presentation goes along and is never drawn. */
const Lysbilete = Node.create({
  name: 'lysbilete',
  group: 'lysbilete',
  content: 'block+',
  isolating: true,
  defining: true,
  selectable: false,
  addAttributes: () => ({
    oppsett: data('oppsett', 'innhald'),
    bakgrunn: data('bakgrunn', 'kvit'),
    tett: {
      default: null,
      parseHTML: (el: HTMLElement) => (el.hasAttribute('data-tett') ? true : null),
      renderHTML: (attrs: { tett?: boolean | null }) => (attrs.tett ? { 'data-tett': '' } : {}),
    },
    notat: { default: null, rendered: false },
  }),
  parseHTML: () => [{ tag: 'section[data-del="lysbilete"]', contentElement: '.ls-flate' }],
  renderHTML: ({ HTMLAttributes }) => [
    'section',
    mergeAttributes({ 'data-del': 'lysbilete', class: 'ls' }, HTMLAttributes),
    ['div', { class: 'ls-flate' }, 0],
  ],
});

export const FLETT_NAMN: Record<Flett, readonly [name: string, about: string]> = {
  hovud: ['Logo og tittel', 'Logoen, tittelen på rapporten og månaden.'],
  samandrag: ['Samandrag', 'Det viktigaste i nokre setningar.'],
  tal: ['Nøkkeltal', 'Samla vurdering, svar og tal på funn.'],
  endring: ['Sidan førre rapport', 'Kva som er retta, og kva som står att.'],
  tiltak: ['Prioriterte tiltak', 'Det vi tilrår, sortert etter når.'],
  funn: ['Funn og kommentarar', 'Dei alvorlegaste først.'],
  bra: ['Dette fungerer bra', 'Det som er i orden.'],
  uvisst: ['Ikkje kontrollert', 'Det som står att å sjekke.'],
  vidare: ['Vegen vidare', 'Neste steg og kontakt.'],
  grunnlag: ['Grunnlaget for rapporten', 'Kva rapporten byggjer på.'],
  fot: ['Botnlinja', 'Siste linja i rapporten.'],
};
/** A place in a template: what stands here comes from the client's report. */
const FlettNode = Node.create({
  name: 'flett',
  group: 'block',
  atom: true,
  addAttributes: () => ({ kva: data('kva', 'samandrag'), maks: data('maks', null, true) }),
  parseHTML: () => [{ tag: 'div[data-del="flett"]' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const { kva, maks } = node.attrs as { kva: Flett; maks: number | null };
    const [name, about] = FLETT_NAMN[FLETT.includes(kva) ? kva : 'samandrag'];
    return [
      'div',
      mergeAttributes({ 'data-del': 'flett', class: 'd-flett' }, HTMLAttributes),
      ['b', {}, name],
      ['span', {}, maks ? `${about} Høgst ${maks}.` : about],
    ];
  },
});

const FIGUR = '(paragraph | bulletList | orderedList)+';
const SPALTE = `(heading | ${FLYT.slice(1, -1)} | graf | boks | tal | rad | funn`;
export type Ark = 'rapport' | 'presentasjon';
/** `mal`: a template, with places among the blocks, and the numbers its charts are shown with. */
export const utvidingar = (
  client: string,
  ark: Ark = 'rapport',
  mal: Grafar | null = null,
): AnyExtension[] => [
  ...(ark === 'presentasjon'
    ? [Node.create({ name: 'doc', topNode: true, content: 'lysbilete+' }), Lysbilete]
    : []),
  ...(mal ? [FlettNode] : []),
  GrafNode.configure({ eksempel: mal }),
  block('kolonnar', { content: 'kolonne{2,3}', css: 'd-kolonnar' }),
  block('kolonne', {
    content: `${SPALTE}${mal ? ' | flett' : ''})+`,
    css: 'd-kolonne',
    group: '',
    inside: true,
  }),
  block('framside', {
    content: '(heading | paragraph)+',
    css: 'd-framside',
    attrs: { bakgrunn: data('bakgrunn', 'fjord') },
  }),
  StarterKit.configure({
    ...(ark === 'presentasjon' ? { document: false } : {}),
    blockquote: false,
    code: false,
    codeBlock: false,
    heading: false,
    link: false,
    paragraph: false,
    trailingNode: false,
    dropcursor: { width: 3, color: false, class: 'd-slepp' },
  }),
  Avsnitt,
  Overskrift,
  Logo,
  Bilete.configure({ client }),
  block('tal', { content: 'talboks+', css: 'a-boksar' }),
  block('talboks', {
    content: 'paragraph+',
    css: 'a-boks',
    group: '',
    inside: true,
    attrs: { farge: data('farge', 'graa') },
  }),
  block('rad', { content: 'radv radh', css: 'a-rad', attrs: { item: data('item') } }),
  block('radv', { content: FIGUR, css: 'a-radv', group: '', inside: true }),
  block('radh', { content: FIGUR, css: 'a-radh', group: '', inside: true }),
  block('funn', {
    content: `(${FLYT} | kom)+`,
    css: 'a-funn',
    attrs: { item: data('item'), nivaa: data('nivaa') },
  }),
  block('kom', { content: `${FLYT}+`, css: 'a-kom', group: '', inside: true }),
  block('boks', { content: `${FLYT}+`, css: 'd-boks', attrs: { farge: data('farge', 'blaa') } }),
  block('fot', { content: 'paragraph+', css: 'a-fot' }),
  block('sideskift', { css: 'd-sideskift', atom: true }),
  Tabell.configure({ resizable: true, cellMinWidth: 48 }),
  TableRow,
  TableHeader.extend({ content: FIGUR }),
  TableCell.extend({ content: FIGUR }),
  farga('farge', 'span'),
  farga('marker', 'mark'),
  Lenkje,
  Nokkel.configure({ meir: ark === 'presentasjon' ? ['lysbilete'] : [] }),
];

/** What the editor gives: a document in the shape the server keeps. */
export const json = (doc: { toJSON: () => unknown }) => doc.toJSON() as DocNode;
