// The firm the library shows its templates with (2.46). It does not exist, and nothing of it is saved anywhere.
import type { DocNode } from '@varde/schema/report-doc';
import { GRAF_ORD, type Grafar } from '@varde/schema/report-graf';
import type { Material } from '@varde/schema/report-mal';

const t = (text: string, bold = false): DocNode[] =>
  text ? [{ type: 'text', text, ...(bold ? { marks: [{ type: 'bold' }] } : {}) }] : [];
const p = (text: string, attrs: object = {}, bold = false): DocNode => ({
  type: 'paragraph',
  attrs: { ...attrs },
  content: t(text, bold),
});
const h = (key: string, level: number, text: string): DocNode => ({
  type: 'heading',
  attrs: { key, level },
  content: t(text),
});
const list = (key: string, ...lines: string[]): DocNode => ({
  type: 'bulletList',
  attrs: { key },
  content: lines.map((l) => ({ type: 'listItem', content: [p(l)] })),
});
const boks = (name: string, value: string, note = '', farge = 'graa'): DocNode => ({
  type: 'talboks',
  attrs: { farge },
  content: [
    p(name, { stil: 'liten' }),
    p(value, { stil: 'stor' }, true),
    ...(note ? [p(note, { stil: 'liten' })] : []),
  ],
});
const tal = (key?: string): DocNode => ({
  type: 'tal',
  attrs: { ...(key ? { key } : {}) },
  content: [
    boks('Samla vurdering i kartlegginga', 'Bør rettast', '71 av 100 poeng', 'gul'),
    boks('Svar frå tilsette', '24'),
    boks('Punkt å følgje opp', '5'),
  ],
});
const rad = (key: string, left: string, under: string, right: string): DocNode => ({
  type: 'rad',
  attrs: { ...(key ? { key } : {}) },
  content: [
    { type: 'radv', content: [p(left, {}, true), p(under, { stil: 'liten' })] },
    { type: 'radh', content: [p(right)] },
  ],
});
const funn = (key: string, nivaa: string, title: string, under: string, said: string): DocNode => ({
  type: 'funn',
  attrs: { ...(key ? { key } : {}), nivaa },
  content: [
    p(title, {}, true),
    ...(under ? [p(under, { stil: 'kjelde' })] : []),
    ...(said ? [{ type: 'kom', content: [p(said)] }] : []),
  ],
});

const TILTAK = [
  ['Slå på tofaktor for alle', 'Innlogging og tilgangar', 'Så snart som mogleg'],
  ['Skil gjestenettet frå kontornettet', 'Nettverk', 'Så snart som mogleg'],
  ['Test at kopien kan hentast tilbake', 'Backup og beredskap', 'Innan tre månader'],
  ['Hald eit kurs om falske e-postar', 'Vanar og opplæring', 'Innan tre månader'],
  ['Byt ut dei tre eldste PC-ane', 'PC-ar og einingar', 'Innan seks månader'],
] as const;
const FUNN = [
  [
    'kritisk',
    'Fire kontoar manglar tofaktor',
    'Innlogging og tilgangar',
    'Den som får tak i passordet, kjem rett inn i e-posten.',
  ],
  [
    'kritisk',
    'Gjestar og kassasystem er på same nett',
    'Nettverk',
    'Ein smitta telefon på gjestenettet kan nå kassa.',
  ],
  [
    'bor',
    'Ingen har testa kopien i år',
    'Backup og beredskap',
    'Kopien blir teken kvar natt. Ingen veit sikkert om han kan brukast.',
  ],
] as const;
const BRA = ['Alle PC-ar har kryptert disk', 'Oppdateringar går av seg sjølv', 'Brannmuren er ny'];
const SAMANDRAG =
  'Rapporten byggjer på svar frå 24 tilsette og ein teknisk gjennomgang. 2 punkt må følgjast opp, 3 bør rettast, og 3 er i orden.';
const VIDARE =
  'Tiltaka følgjer vi opp i ein tiltaksplan, med ansvar og frist for kvart av dei. Neste statusmøte er 14. april 2027.';
const LINJE = '4 av 7 punkt frå førre rapport er retta.';
const ENDRING = [
  ['Opplæring om falske e-postar', 'Juni 2026: 41 av 100 poeng', 'Betre · 68 av 100 poeng'],
  ['Passord', 'Juni 2026: 52 av 100 poeng', 'Betre · 74 av 100 poeng'],
] as const;
const UVISST = ['Alarmanlegget', 'Avtalen med leverandøren av kassasystemet'];

const base = { merknad: '', eining: '', maks: null };
const poeng = {
  ...{ merknad: GRAF_ORD.poeng, eining: '', maks: 100, serier: ['Poeng'] },
  fargar: ['blaa' as const],
};
const grafar: Grafar = {
  niva: {
    ...{ ...base, form: 'ring', tittel: GRAF_ORD.niva, serier: ['Funn'] },
    fargar: ['raud', 'gul', 'gron'],
    rader: [
      ['Må følgjast opp', 2],
      ['Bør rettast', 3],
      ['I orden', 3],
    ],
  },
  omrade: {
    ...{ ...base, form: 'stabla', tittel: GRAF_ORD.omrade },
    serier: ['Må følgjast opp', 'Bør rettast'],
    fargar: ['raud', 'gul'],
    rader: [
      ['Innlogging og tilgangar', 1, 0],
      ['Nettverk', 1, 0],
      ['PC-ar og einingar', 0, 1],
      ['Backup og beredskap', 0, 1],
      ['Vanar og opplæring', 0, 1],
    ],
  },
  frist: {
    ...{ ...base, form: 'kolonne', tittel: GRAF_ORD.frist, serier: ['Tiltak'] },
    fargar: ['blaa'],
    rader: [
      ['Så snart som mogleg', 2],
      ['Innan tre månader', 2],
      ['Innan seks månader', 1],
    ],
  },
  kontroll: {
    ...{ ...base, form: 'stabla', tittel: GRAF_ORD.kontroll },
    serier: ['I orden', 'Avvik', 'Ikkje kontrollert'],
    fargar: ['gron', 'raud', 'graa'],
    rader: [
      ['Innlogging og tilgangar', 4, 1, 0],
      ['Nettverk', 3, 2, 0],
      ['PC-ar og einingar', 4, 1, 0],
      ['Backup og beredskap', 2, 1, 1],
      ['Vanar og opplæring', 1, 1, 0],
    ],
  },
  tema: {
    ...{ ...poeng, form: 'soyle', tittel: GRAF_ORD.tema },
    rader: [
      ['Falske e-postar', 48],
      ['Deling av filer', 59],
      ['Kven seier eg frå til?', 66],
      ['Passord', 74],
      ['Skjermlås', 91],
    ],
  },
  utvikling: {
    ...{ ...poeng, form: 'linje', tittel: GRAF_ORD.utvikling },
    rader: [
      ['jan. 2026', 48],
      ['juni 2026', 58],
      ['nov. 2026', 71],
    ],
  },
  samla: {
    ...{ ...poeng, form: 'maalar', tittel: GRAF_ORD.samla },
    rader: [['nov. 2026', 71]],
  },
  plan: {
    ...{ ...base, form: 'ring', tittel: GRAF_ORD.plan, serier: ['Tiltak'] },
    fargar: ['gron', 'blaa', 'graa'],
    rader: [
      ['Gjennomført', 6],
      ['I arbeid', 3],
      ['Ikkje starta', 2],
    ],
  },
};

const gruppe = (key: string, text: string) => p(text, { key, stil: 'gruppe' }, true);
export const EKSEMPEL: Material = {
  ord: {
    ...{ kunde: 'Fjordbruk AS', månad: 'Januar 2027', dato: '12. januar 2027', år: '2027' },
    ...{ kontakt: 'Vardahei IT', telefon: '+47 930 94 567', epost: 'post@vardahei.no' },
  },
  grafar,
  rapport: {
    hovud: [
      { type: 'logo', attrs: { key: 'ramme/logo' } },
      h('ramme/tittel', 1, 'IT-status for Fjordbruk AS'),
      p('Fjordbruk AS · Januar 2027', { key: 'ramme/meta', stil: 'liten' }),
    ],
    samandrag: [h('samandrag/h', 2, 'Samandrag'), p(SAMANDRAG, { key: 'samandrag/1' })],
    tal: [tal('tal/boksar')],
    tiltak: [
      h('tiltak/h', 2, 'Prioriterte tiltak'),
      ...TILTAK.flatMap(([what, area, when], i) => [
        ...(i && TILTAK[i - 1]![2] === when ? [] : [gruppe(`tiltak/${i}/h`, when)]),
        rad(`tiltak/${i}/r`, what, FUNN[i]?.[1] ?? '', area),
      ]),
    ],
    endring: [
      h('endring/h', 2, 'Sidan førre rapport'),
      p(LINJE, { key: 'endring/1' }),
      ...ENDRING.map(([a, b, c], i) => rad(`endring/${i}/r`, a, b, c)),
    ],
    funn: [
      h('funn/h', 2, 'Funn og kommentarar'),
      ...FUNN.flatMap(([level, title, area, said], i) => [
        h(`funn/${i}/h`, 3, area),
        funn(`funn/${i}/f`, level, title, 'Teknisk kartlegging', said),
      ]),
    ],
    bra: [h('bra/h', 2, 'Dette fungerer bra'), list('bra/orden', ...BRA)],
    uvisst: [
      h('uvisst/h', 2, 'Ikkje kontrollert og opne spørsmål'),
      list('uvisst/liste', ...UVISST),
    ],
    vidare: [h('vidare/h', 2, 'Vegen vidare'), p(VIDARE, { key: 'vidare/1' })],
    grunnlag: [
      h('grunnlag/h', 2, 'Grunnlaget for rapporten'),
      p('Kartlegginga «Haust 2026» blant dei tilsette (24 svar) og ein teknisk gjennomgang.', {
        key: 'grunnlag/1',
      }),
    ],
    fot: [
      {
        type: 'fot',
        attrs: { key: 'ramme/fot' },
        content: [
          p('Vardahei IT', { stil: 'liten' }),
          p('IT-status · Fjordbruk AS', { stil: 'liten' }),
        ],
      },
    ],
  },
  presentasjon: {
    samandrag: [p(SAMANDRAG)],
    tal: [tal()],
    tiltak: TILTAK.map(([what, area, when]) => rad('', what, area, when)),
    funn: FUNN.map(([level, title, area, said]) => funn('', level, title, area, said)),
    bra: BRA.map((title) => funn('', 'ok', title, '', '')),
    endring: [p(LINJE), ...ENDRING.map(([a, b, c]) => rad('', a, b, c))],
    uvisst: UVISST.map((title) => funn('', '', title, '', '')),
    vidare: [p(VIDARE)],
    grunnlag: [p('Kartlegging blant dei tilsette og ein teknisk gjennomgang.')],
  },
};
