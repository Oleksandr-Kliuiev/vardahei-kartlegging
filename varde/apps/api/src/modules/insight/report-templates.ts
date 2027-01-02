// The templates that come with Varde (2.46). Places and sources only, never a client: what a client has nothing of is
// left out when the template is used (packages/schema/src/report-mal.ts). Somebody who wants one of them another way
// makes a copy in the library and changes that.
import type { DocNode } from '@varde/schema/report-doc';
import type { Flett, MalSlag } from '@varde/schema/report-mal';
import type { GrafForm, GrafKjelde } from '@varde/schema/report-graf';

export interface StandardTemplate {
  key: string;
  kind: MalSlag;
  name: string;
  about: string;
  doc: DocNode;
}

const text = (t: string): DocNode[] => (t ? [{ type: 'text', text: t }] : []);
const h = (level: 1 | 2 | 3, t: string): DocNode => ({
  type: 'heading',
  attrs: { level },
  content: text(t),
});
const p = (t: string, stil?: 'liten' | 'stor'): DocNode => ({
  type: 'paragraph',
  ...(stil ? { attrs: { stil } } : {}),
  content: text(t),
});
const list = (...lines: string[]): DocNode => ({
  type: 'bulletList',
  content: lines.map((l) => ({ type: 'listItem', content: [p(l)] })),
});
const del = (kva: Flett, maks?: number): DocNode => ({
  type: 'flett',
  attrs: { kva, ...(maks ? { maks } : {}) },
});
const graf = (kjelde: GrafKjelde, form?: GrafForm): DocNode => ({
  type: 'graf',
  attrs: { kjelde, ...(form ? { form } : {}) },
});
/** Under a heading that says the same as its title. */
const utanTittel = (kjelde: GrafKjelde): DocNode => ({
  type: 'graf',
  attrs: { kjelde, tittel: '' },
});
const side = (...cols: DocNode[][]): DocNode => ({
  type: 'kolonnar',
  content: cols.map((content) => ({ type: 'kolonne', content })),
});
const ark = (...content: DocNode[]): DocNode => ({ type: 'doc', content });
type Slide = {
  oppsett?: 'tittel' | 'kapittel';
  bakgrunn?: 'lys' | 'blaa' | 'fjord';
  notat?: string;
};
const lys = (attrs: Slide, ...content: DocNode[]): DocNode => ({
  type: 'lysbilete',
  attrs: { ...attrs },
  content,
});

const opning = (title: string, under: string) =>
  lys({ oppsett: 'tittel', bakgrunn: 'fjord' }, h(1, title), p(under, 'stor'));
const slutt = lys(
  { oppsett: 'tittel', bakgrunn: 'fjord' },
  h(1, 'Takk for i dag'),
  p('{{kontakt}} · {{telefon}} · {{epost}}', 'stor'),
);
const kapittel = (title: string, under: string) =>
  lys({ oppsett: 'kapittel', bakgrunn: 'blaa' }, h(1, title), p(under, 'stor'));

export const STANDARD: readonly StandardTemplate[] = [
  {
    key: 'standard',
    kind: 'rapport',
    name: 'Standardrapport',
    about: 'Alle delane, utan grafar.',
    doc: ark(
      ...(
        [
          ...['hovud', 'samandrag', 'tal', 'tiltak', 'endring', 'funn'],
          ...['bra', 'uvisst', 'vidare', 'grunnlag', 'fot'],
        ] as Flett[]
      ).map((kva) => del(kva)),
    ),
  },
  {
    key: 'grafar',
    kind: 'rapport',
    name: 'Statusrapport med grafar',
    about: 'Heile rapporten, med bilete av funna, fristane og utviklinga.',
    doc: ark(
      del('hovud'),
      del('samandrag'),
      del('tal'),
      side([graf('niva')], [graf('frist')]),
      del('tiltak'),
      h(2, 'Kvar funna ligg'),
      utanTittel('omrade'),
      del('funn'),
      h(2, 'Utviklinga'),
      utanTittel('utvikling'),
      del('endring'),
      del('bra'),
      del('uvisst'),
      del('vidare'),
      del('grunnlag'),
      del('fot'),
    ),
  },
  {
    key: 'kort',
    kind: 'rapport',
    name: 'Kortrapport',
    about: 'For leiinga: status, dei viktigaste tala og tiltaka.',
    doc: ark(
      del('hovud'),
      del('samandrag'),
      side([graf('samla')], [graf('niva')]),
      del('tiltak'),
      del('vidare'),
      del('fot'),
    ),
  },
  {
    key: 'teknisk',
    kind: 'rapport',
    name: 'Teknisk rapport',
    about: 'Kva som er kontrollert, avvika område for område og tiltaka.',
    doc: ark(
      del('hovud'),
      del('samandrag'),
      graf('kontroll'),
      del('funn'),
      del('tiltak'),
      del('uvisst'),
      del('bra'),
      del('vidare'),
      del('grunnlag'),
      del('fot'),
    ),
  },
  {
    key: 'arsrapport',
    kind: 'rapport',
    name: 'Årsrapport med framside',
    about: 'Utviklinga gjennom året, svara frå dei tilsette og status i tiltaksplanen.',
    doc: ark(
      {
        type: 'framside',
        attrs: { bakgrunn: 'fjord' },
        content: [h(1, 'IT-året for {{kunde}}'), p('Årsrapport · {{månad}}', 'stor')],
      },
      del('samandrag'),
      del('tal'),
      graf('utvikling'),
      del('endring'),
      h(2, 'Slik svarte dei tilsette'),
      utanTittel('tema'),
      h(2, 'Arbeidet med tiltaka'),
      side([graf('plan')], [graf('frist')]),
      del('tiltak'),
      del('funn'),
      del('bra'),
      del('vidare'),
      del('grunnlag'),
      del('fot'),
    ),
  },
  {
    key: 'statusmote',
    kind: 'presentasjon',
    name: 'Statusmøte',
    about: 'Ein halvtime med kunden: status, det viktigaste først, tiltaka og vegen vidare.',
    doc: ark(
      opning('IT-status for {{kunde}}', 'Statusmøte · {{månad}}'),
      lys(
        {
          notat: 'Start med heilskapen. Spør om biletet stemmer med slik dei sjølve opplever det.',
        },
        h(2, 'Slik står det til'),
        del('tal'),
        del('samandrag'),
      ),
      lys({}, h(2, 'Funna samla'), side([graf('niva')], [graf('omrade')])),
      lys(
        { notat: 'Ta eitt funn om gongen. Kva betyr det for kvardagen deira?' },
        h(2, 'Det viktigaste først'),
        del('funn', 3),
      ),
      lys(
        { notat: 'Bli einige om kven som har ansvar, og når det skal vere gjort.' },
        h(2, 'Dette tilrår vi'),
        del('tiltak', 5),
      ),
      lys({ bakgrunn: 'lys' }, h(2, 'Dette fungerer bra'), del('bra', 5)),
      lys({}, h(2, 'Utviklinga'), utanTittel('utvikling')),
      lys(
        {},
        h(2, 'Vegen vidare'),
        del('vidare'),
        list(
          'Kva tiltak startar vi med?',
          'Kven har ansvaret hos dykk?',
          'Når møtest vi neste gong?',
        ),
      ),
      slutt,
    ),
  },
  {
    key: 'oppsummering',
    kind: 'presentasjon',
    name: 'Kort oppsummering',
    about: 'Fire lysbilete til eit styremøte eller eit leiarmøte.',
    doc: ark(
      opning('IT-status for {{kunde}}', 'Oppsummering · {{månad}}'),
      lys({}, h(2, 'Slik står det til'), del('tal'), del('samandrag')),
      lys({}, h(2, 'Tiltak vi tilrår'), del('tiltak', 5)),
      slutt,
    ),
  },
  {
    key: 'tilsette',
    kind: 'presentasjon',
    name: 'Resultat til dei tilsette',
    about: 'Takk for svara, kva dei sa, og kva som skjer no.',
    doc: ark(
      opning('Takk for at de svarte', 'Kartlegging hos {{kunde}} · {{månad}}'),
      lys(
        { notat: 'Ingen kan kjenne att enkeltsvar her. Sei det høgt.' },
        h(2, 'Dette fortalde de oss'),
        del('tal'),
        p('Svara er samla. Ingen kan sjå kva kvar enkelt har svart.', 'liten'),
      ),
      lys({}, h(2, 'Tema for tema'), utanTittel('tema')),
      lys({ bakgrunn: 'lys' }, h(2, 'Dette er de gode på'), del('bra', 5)),
      lys({}, h(2, 'Dette gjer vi no'), del('tiltak', 4)),
      lys(
        { oppsett: 'kapittel', bakgrunn: 'blaa' },
        h(1, 'Spørsmål?'),
        p('Lurer du på noko seinare: {{epost}}', 'stor'),
      ),
    ),
  },
  {
    key: 'gjennomgang',
    kind: 'presentasjon',
    name: 'Teknisk gjennomgang',
    about: 'Kva vi kontrollerte, avvika og det som står att å sjekke.',
    doc: ark(
      opning('Teknisk gjennomgang', '{{kunde}} · {{månad}}'),
      lys({}, h(2, 'Dette kontrollerte vi'), utanTittel('kontroll')),
      lys({}, h(2, 'Dette fann vi'), del('funn', 4)),
      lys({}, h(2, 'Funn per område'), utanTittel('omrade')),
      lys({}, h(2, 'Dette tilrår vi'), del('tiltak', 5)),
      lys({ bakgrunn: 'lys' }, h(2, 'Ikkje kontrollert enno'), del('uvisst', 6)),
      slutt,
    ),
  },
  {
    key: 'ar',
    kind: 'presentasjon',
    name: 'Årsgjennomgang',
    about: 'Året som gjekk, og planen for det neste.',
    doc: ark(
      opning('IT-året for {{kunde}}', 'Årsgjennomgang · {{månad}}'),
      kapittel('Året som gjekk', 'Kva har endra seg?'),
      lys({}, h(2, 'Utviklinga'), utanTittel('utvikling')),
      lys({}, h(2, 'Sidan førre rapport'), del('endring', 6)),
      lys({}, h(2, 'Arbeidet med tiltaka'), side([graf('plan')], [graf('frist')])),
      kapittel('Vegen vidare', 'Kva gjer vi no?'),
      lys({}, h(2, 'Dette tilrår vi'), del('tiltak', 5)),
      lys(
        {},
        h(2, 'Neste steg'),
        del('vidare'),
        list('Kva vil de ha ferdig først?', 'Kva må med i budsjettet?', 'Kven følgjer opp?'),
      ),
      slutt,
    ),
  },
  {
    key: 'tom',
    kind: 'presentasjon',
    name: 'Tom presentasjon',
    about: 'Framside og eitt lysbilete å starte med.',
    doc: ark(
      opning('Tittel', '{{kunde}} · {{månad}}'),
      lys({}, h(2, 'Overskrift'), { type: 'paragraph' }),
    ),
  },
];
