// What a new slide can be, and what can be put on one (2.47).
import type { DocNode } from '@varde/schema/report-doc';
import type { Flett } from '@varde/schema/report-mal';
import type { IconName } from './icons.js';
import { TOMT_LYS } from './presentasjon-blokk.js';

const h = (level: number): DocNode => ({ type: 'heading', attrs: { level } });
const p = (stil?: string): DocNode => ({
  type: 'paragraph',
  ...(stil ? { attrs: { stil } } : {}),
});
const list: DocNode = {
  type: 'bulletList',
  content: [{ type: 'listItem', content: [p()] }],
};
const boks = (): DocNode => ({
  type: 'talboks',
  attrs: { farge: 'graa' },
  content: [p('liten'), p('stor')],
});
const to = (a: DocNode, b: DocNode): DocNode => ({
  type: 'kolonnar',
  content: [a, b].map((c) => ({ type: 'kolonne', content: [c] })),
});
const lys = (attrs: object, ...content: DocNode[]): DocNode => ({
  type: 'lysbilete',
  attrs: { ...attrs },
  content,
});

export type NyttLys = 'tekst' | 'kolonnar' | 'tal' | 'graf' | 'bilete' | 'kapittel' | 'tittel';
/** `graf` and `bilete`: the slide is made, and what stands on it is chosen next. */
export const NYE_LYS: readonly (readonly [NyttLys, string, IconName, () => DocNode])[] = [
  ['tekst', 'Overskrift og tekst', 't_text', () => TOMT_LYS],
  ['kolonnar', 'To kolonnar', 'kolonnar', () => lys({}, h(2), to(list, list))],
  [
    'tal',
    'Store tal',
    'tal',
    () => lys({}, h(2), { type: 'tal', content: [boks(), boks(), boks()] }, p()),
  ],
  ['graf', 'Graf', 'graf', () => TOMT_LYS],
  ['bilete', 'Bilete', 'bilete', () => TOMT_LYS],
  [
    'kapittel',
    'Kapittel',
    'overskrift',
    () => lys({ oppsett: 'kapittel', bakgrunn: 'blaa' }, h(1), p('stor')),
  ],
  [
    'tittel',
    'Framside',
    'framside',
    () => lys({ oppsett: 'tittel', bakgrunn: 'fjord' }, h(1), p('stor')),
  ],
];

export type LysSlag =
  'tekst' | 'under' | 'liste' | 'nummer' | 'tabell' | 'boks' | 'tal' | 'kolonnar';
const row = (type: string): DocNode => ({
  type: 'tableRow',
  content: [1, 2, 3].map(() => ({ type, content: [p()] })),
});
export const LYS_SLAG: readonly (readonly [LysSlag, string, IconName, () => DocNode])[] = [
  ['tekst', 'Avsnitt', 't_text', () => p()],
  ['under', 'Underoverskrift', 'overskrift', () => h(3)],
  ['liste', 'Punktliste', 'liste', () => list],
  ['nummer', 'Nummerert liste', 'nummer', () => ({ ...list, type: 'orderedList' })],
  ['kolonnar', 'To kolonnar', 'kolonnar', () => to(p(), p())],
  ['tal', 'Talboksar', 'tal', () => ({ type: 'tal', content: [boks(), boks()] })],
  ['boks', 'Tekstboks', 'boks', () => ({ type: 'boks', attrs: { farge: 'blaa' }, content: [p()] })],
  [
    'tabell',
    'Tabell',
    'tabell',
    () => ({ type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] }),
  ],
];

/** What can be taken from the report, and how many of them there is room for. */
export const FRA_RAPPORTEN: readonly (readonly [Flett, string, number])[] = [
  ['tal', 'Nøkkeltal', 0],
  ['samandrag', 'Samandrag', 0],
  ['funn', 'Dei viktigaste funna', 3],
  ['tiltak', 'Tiltaka', 5],
  ['bra', 'Det som fungerer bra', 5],
  ['endring', 'Endringar sidan sist', 6],
  ['uvisst', 'Ikkje kontrollert', 6],
  ['vidare', 'Vegen vidare', 0],
];
export const BAKGRUNN = [
  ['kvit', 'Kvit'],
  ['lys', 'Lys blå'],
  ['blaa', 'Mørk blå'],
  ['fjord', 'Fjord'],
] as const;
export const OPPSETT = [
  ['innhald', 'Innhald'],
  ['kapittel', 'Kapittel'],
  ['tittel', 'Framside'],
] as const;
