// A chart as a block of the editor (2.45). Everything about it is in its attributes, and they go along as one piece in a
// cut and a paste; what stands on the page is drawn from them anew each time (graf-teikn.ts). It is changed in a window
// of its own (graf-dialog.tsx): a chart has no text to put a cursor in.
import { mergeAttributes, Node } from '@tiptap/core';
import type { DOMOutputSpec } from '@tiptap/pm/model';
import {
  type Graf,
  type Grafar,
  fyllGraf,
  grafAv,
  grafTom,
  reinGraf,
} from '@varde/schema/report-graf';
import { teiknGraf } from './graf-teikn.js';
import './graf.css';

const TAL = [
  ...['form', 'kjelde', 'tittel', 'merknad', 'eining', 'maks', 'serier', 'fargar', 'rader'],
] as (keyof Graf)[];
export const GRAF_BREIDD = [50, 75, 100] as const;

const lesen = (el: HTMLElement): Record<string, unknown> => {
  try {
    return reinGraf(JSON.parse(el.getAttribute('data-graf') ?? '{}') as Record<string, unknown>);
  } catch {
    return {};
  }
};

export const GrafNode = Node.create<{ eksempel: Grafar | null }>({
  name: 'graf',
  // In a template a chart of the portal is shown with numbers of a firm that does not exist; they are never kept.
  addOptions: () => ({ eksempel: null }),
  group: 'block',
  atom: true,
  draggable: false,
  addAttributes: () => ({
    ...Object.fromEntries(
      TAL.map((name) => [
        name,
        { default: null, rendered: false, parseHTML: (el: HTMLElement) => lesen(el)[name] ?? null },
      ]),
    ),
    breidd: {
      default: 100,
      parseHTML: (el: HTMLElement) => {
        const v = Number(el.getAttribute('data-breidd'));
        return GRAF_BREIDD.find((b) => b === v) ?? 100;
      },
      renderHTML: (attrs: { breidd?: number | null }) => ({
        'data-breidd': String(attrs.breidd ?? 100),
      }),
    },
    just: {
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute('data-just'),
      renderHTML: (attrs: { just?: string | null }) =>
        attrs.just ? { 'data-just': attrs.just } : {},
    },
  }),
  parseHTML: () => [{ tag: 'figure[data-del="graf"]' }],
  renderHTML({ node, HTMLAttributes }) {
    const { eksempel } = this.options;
    const g = grafAv(eksempel ? fyllGraf(node.attrs, eksempel) : node.attrs);
    const frame = mergeAttributes(
      { 'data-del': 'graf', class: 'graf', 'data-graf': JSON.stringify(reinGraf(node.attrs)) },
      HTMLAttributes,
    );
    return [
      'figure',
      frame,
      ...(grafTom(g)
        ? ([
            ...(g.tittel ? [['p', { class: 'graf-tittel' }, g.tittel]] : []),
            [
              'p',
              { class: 'graf-tom' },
              g.kjelde
                ? 'Varde har ingen tal til denne grafen enno.'
                : 'Grafen har ingen tal enno.',
            ],
          ] as unknown as DOMOutputSpec[])
        : teiknGraf(g)),
    ] as unknown as DOMOutputSpec;
  },
});
