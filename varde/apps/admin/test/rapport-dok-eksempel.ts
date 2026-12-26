// A report as the server writes it, small: every kind of block, two findings of a review.
import type { DocNode } from '@varde/schema/report-doc';

export const tekst = (text: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const inni = (t: string | DocNode) =>
  t === '' ? {} : { content: [typeof t === 'string' ? tekst(t) : t] };
export const p = (key: string, t: string | DocNode, attrs: object = {}): DocNode => ({
  type: 'paragraph',
  attrs: { key, ...attrs },
  ...inni(t),
});
export const h = (key: string, level: number, t: string): DocNode => ({
  type: 'heading',
  attrs: { key, level },
  ...inni(t),
});
const del = (type: string, key: string, content: DocNode[], attrs: object = {}): DocNode => ({
  type,
  attrs: { key, ...attrs },
  content,
});
const rad = (item: string, action: string, title: string) =>
  del(
    'rad',
    `tiltak/no/${item}`,
    [
      del('radv', 'v', [p('a', tekst(action, 'bold')), p('t', title, { stil: 'liten' })]),
      del('radh', 'h', [p('o', 'Nettverk')]),
    ],
    { item },
  );
const funn = (item: string, title: string, comment: string) =>
  del(
    'funn',
    `funn/nett/${item}`,
    [
      p('t', tekst(title, 'bold')),
      p('k', 'Teknisk kartlegging · Må følgjast opp', { stil: 'kjelde' }),
      del('kom', 'c', [{ type: 'paragraph', ...inni(comment) }]),
    ],
    { item, nivaa: 'kritisk' },
  );
const celle = (type: string, t: string): DocNode => ({
  type,
  content: [{ type: 'paragraph', ...inni(t) }],
});

export function eksempel(over: { samandrag?: string; ekstra?: boolean } = {}): DocNode {
  return {
    type: 'doc',
    content: [
      { type: 'logo', attrs: { key: 'ramme/logo' } },
      h('ramme/tittel', 1, 'IT-status for Daco'),
      p('ramme/meta', 'Daco · Desember 2026', { stil: 'liten' }),
      h('samandrag/h', 2, 'Samandrag'),
      p('samandrag/1', over.samandrag ?? '2 punkt må følgjast opp.'),
      p('e/1', 'Mine ord.'),
      del('tal', 'tal/boksar', [
        del(
          'talboks',
          'punkt',
          [p('n', 'Punkt å følgje opp'), p('v', tekst('2', 'bold'), { stil: 'stor' })],
          {
            farge: 'graa',
          },
        ),
      ]),
      h('tiltak/h', 2, 'Prioriterte tiltak'),
      p('tiltak/no/h', tekst('Så snart som mogleg', 'bold'), { stil: 'gruppe' }),
      rad('i1', 'Del nettet.', 'Eitt flatt nett'),
      rad('i2', 'Test kopien.', 'Ingen testa kopi'),
      ...(over.ekstra ? [p('vidare/1', 'Vi går gjennom rapporten med dykk.')] : []),
      {
        type: 'table',
        attrs: { key: 'tal/kontroll' },
        content: [
          {
            type: 'tableRow',
            content: [celle('tableHeader', 'Område'), celle('tableHeader', 'Avvik')],
          },
          { type: 'tableRow', content: [celle('tableCell', 'Nett'), celle('tableCell', '2')] },
        ],
      },
      {
        type: 'bulletList',
        attrs: { key: 'bra/orden' },
        content: [{ type: 'listItem', content: [{ type: 'paragraph', ...inni('Brannmuren') }] }],
      },
      h('funn/h', 2, 'Funn og kommentarar'),
      h('funn/nett/h', 3, 'Nettverk'),
      funn('i1', 'Eitt flatt nett', 'Alt står i same nett.'),
      funn('i2', 'Ingen testa kopi', ''),
      del('fot', 'ramme/fot', [
        p('v', 'Vardahei IT', { stil: 'liten' }),
        p('h', 'IT-status · Daco', { stil: 'liten' }),
      ]),
    ],
  };
}
