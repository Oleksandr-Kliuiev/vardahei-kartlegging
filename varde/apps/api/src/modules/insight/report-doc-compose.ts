// The client's report as a document (2.43): what `composeSheet` says, written as the blocks a person edits. Each
// block has a key that says what it is about, so the next composition finds it again (packages/schema/report-doc).
// Inside a finding and a measure the parts have keys of their own: a comment somebody has written stays when the
// source changes the title over it.
import { createHash } from 'node:crypto';
import { type DocMark, type DocNode, plain } from '@varde/schema/report-doc';
import { ZONE_LEVEL } from './insight-input.js';
import type { Sheet, SheetBlock } from './report-sheet.js';

type Attrs = Record<string, unknown>;
const text = (value: string, ...marks: (string | DocMark)[]): DocNode[] =>
  value
    ? [
        {
          type: 'text',
          text: value,
          ...(marks.length
            ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) }
            : {}),
        },
      ]
    : [];
const node = (type: string, attrs: Attrs, content?: DocNode[]): DocNode => ({
  type,
  attrs,
  ...(content?.length ? { content } : {}),
});
const p = (key: string | null, content: DocNode[], attrs: Attrs = {}) =>
  node('paragraph', { ...(key ? { key } : {}), ...attrs }, content);
const h = (key: string, level: 1 | 2 | 3, title: string) =>
  node('heading', { key, level }, text(title));
const gruppe = (key: string, title: string) => p(key, text(title, 'bold'), { stil: 'gruppe' });
const farge = (name: string): DocMark => ({ type: 'farge', attrs: { farge: name } });
const DOT = '\u00a0· ';

/** A line break stays one, an empty line starts a new paragraph. */
export function paragraphs(value: string, attrs: Attrs = {}): DocNode[] {
  return value
    .trim()
    .split(/\n\s*\n/)
    .filter((part) => part.trim())
    .map((part) =>
      p(
        null,
        part
          .split('\n')
          .flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...text(line)]),
        attrs,
      ),
    );
}
const list = (key: string, lines: readonly string[]) =>
  node(
    'bulletList',
    { key },
    lines.map((l) => ({ type: 'listItem', content: [p(null, text(l))] })),
  );

/** Two columns: what is said to the left, with what it is about under it, and a word or a figure to the right. */
const rad = (key: string, left: DocNode[], right: DocNode[], attrs: Attrs = {}) =>
  node('rad', { key, ...attrs }, [
    node('radv', { key: 'v' }, left),
    node('radh', { key: 'h' }, right.length ? right : [p('o', [])]),
  ]);

const bare = (t: string) =>
  t
    .trim()
    .replace(/[.\s]+$/, '')
    .toLowerCase();
/** Under a finding: the comment; the advice when that is all the comment says; nothing yet, for somebody to write. */
function comment(b: SheetBlock, action: string | undefined): DocNode[] {
  const said = b.comment ?? '';
  if (!said.trim()) return [p(null, [])];
  if (action && bare(said) === bare(action))
    return [p(null, [...text('Vi tilrår:', 'bold'), ...text(` ${said.trim()}`)])];
  return paragraphs(said);
}
const funn = (key: string, b: SheetBlock, action?: string) =>
  node('funn', { key, item: b.item, nivaa: b.level }, [
    p('t', text(b.title, 'bold')),
    p('k', text(b.source), { stil: 'kjelde' }),
    node('kom', { key: 'c' }, comment(b, action)),
  ]);

const FARGE = { ok: 'gron', bor: 'gul', kritisk: 'raud' } as const;
/** «Farge» keeps the four colours of the zones; the other sets have three levels. */
const zone = (sheet: Sheet) => {
  const z = sheet.tal?.zone;
  if (z == null) return 'graa';
  if (sheet.sprak.ordsett === 'farge') return ['gron', 'gul', 'oransje', 'raud'][z] ?? 'graa';
  return FARGE[ZONE_LEVEL[z] ?? 'bor'];
};
const boks = (key: string, name: string, figure: string, notes: string[] = [], color = 'graa') =>
  node('talboks', { key, farge: color }, [
    p('n', text(name), { stil: 'liten' }),
    p('v', text(figure, 'bold'), { stil: 'stor' }),
    ...notes.map((note, i) => p(`m${i}`, text(note), { stil: 'liten' })),
  ]);
const SCALE = 'Poenga går frå 0 til 100. Høgare er betre: 100 betyr at alle svara er i orden.';

export function figures(sheet: Sheet): DocNode[] {
  const { tal } = sheet;
  if (!tal) return [];
  const notes = [
    tal.zone_note ?? '',
    tal.zone_before ? `Førre gong: ${tal.zone_before.text}` : '',
  ].filter(Boolean);
  const boxes = [
    ...(tal.zone !== null ? [boks('zone', tal.zone_label, tal.zone_word, notes, zone(sheet))] : []),
    ...(tal.respondents !== null
      ? [boks('svar', 'Svar frå tilsette', String(tal.respondents))]
      : []),
    boks('punkt', 'Punkt å følgje opp', String(tal.follow)),
  ];
  return [
    node('tal', { key: 'tal/boksar' }, boxes),
    ...(tal.zone_note && sheet.sprak.kunde === 'poeng'
      ? [p('tal/skala', text(SCALE), { stil: 'liten' })]
      : []),
  ];
}

const cell = (type: 'tableHeader' | 'tableCell', value: string): DocNode => ({
  type,
  content: [p(null, text(value))],
});
function controlled(sheet: Sheet): DocNode[] {
  if (!sheet.kontroll) return [];
  const head = ['Område', 'I orden', 'Avvik', 'Ikkje kontrollert'];
  const rows = sheet.kontroll.map((k) => [k.area, k.ok, k.avvik, k.ukjent].map(String));
  return [
    h('tal/kontroll/h', 2, 'Dette kontrollerte vi'),
    node('table', { key: 'tal/kontroll' }, [
      { type: 'tableRow', content: head.map((c) => cell('tableHeader', c)) },
      ...rows.map((r) => ({ type: 'tableRow', content: r.map((c) => cell('tableCell', c)) })),
    ]),
  ];
}

function measures(sheet: Sheet, titles: ReadonlyMap<string, string>): DocNode[] {
  if (!sheet.tiltak) return [];
  const dues = [...new Set(sheet.tiltak.map((t) => t.due))];
  return [
    h('tiltak/h', 2, 'Prioriterte tiltak'),
    ...dues.flatMap((due) => [
      gruppe(dueHeading(due), due),
      ...sheet
        .tiltak!.filter((t) => t.due === due)
        .map((t) =>
          rad(
            `tiltak/${slug(due)}/${t.item}`,
            [
              p('a', text(t.action, 'bold')),
              p('t', text(titles.get(t.item) ?? ''), { stil: 'liten' }),
            ],
            [p('o', text(t.area))],
            { item: t.item },
          ),
        ),
    ]),
  ];
}
/** The heading of the measures with this time, and of the findings of this area. */
export const dueHeading = (words: string) => `tiltak/${slug(words)}/h`;
export const areaHeading = (area: string) => `funn/${slug(area)}/h`;
const slug = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 8);

const TURN = { betre: 'gron', svakare: 'raud', likt: null } as const;
const word = (value: string, turn: keyof typeof TURN) =>
  TURN[turn] ? text(value, 'bold', farge(TURN[turn])) : text(value, 'bold');
const BECAME: readonly [string, readonly string[]][] = [
  ['Betre eller retta', ['retta', 'betre']],
  ['Står att', ['att']],
  ['Ikkje sikkert', ['uvisst']],
  ['Ikkje målt på nytt', ['ukjent']],
];
export function since(sheet: Sheet): DocNode[] {
  const e = sheet.endring;
  if (!e) return [];
  const where = [...new Set(e.points.flatMap((q) => (q.where ? [q.where] : [])))];
  const about = [
    where.length ? `Tala for no er frå ${where.map((w) => `«${w}»`).join(' og ')}.` : '',
    e.note ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    h('endring/h', 2, 'Sidan førre rapport'),
    p('endring/1', text(e.line)),
    ...(e.rows.length ? [gruppe('endring/maalt/h', 'Målt på nytt')] : []),
    ...e.rows.map((r) =>
      rad(
        `endring/maalt/${r.key}`,
        [p('a', text(r.what)), p('t', text(`${r.before_when}: ${r.before}`), { stil: 'liten' })],
        [
          p('o', [...word(r.word, r.turn), ...text(`${DOT}${r.now}`)]),
          p('n', text(r.now_when), { stil: 'liten' }),
        ],
      ),
    ),
    ...BECAME.flatMap(([title, states], i) => {
      const points = e.points.filter((q) => states.includes(q.became));
      if (!points.length) return [];
      return [
        gruppe(`endring/${i}/h`, `${title} (${points.length})`),
        ...points.map((q) => {
          const said =
            q.became === 'retta' || q.turn
              ? word(q.word, q.turn === 'svakare' ? 'svakare' : 'betre')
              : [];
          const now = q.now ? text(said.length ? `${DOT}${q.now}` : q.now) : [];
          return rad(
            `endring/${i}/${slug(q.title)}`,
            [p('a', text(q.title))],
            [p('o', [...said, ...now])],
          );
        }),
      ];
    }),
    ...(about ? [p('endring/merknad', text(about), { stil: 'liten' })] : []),
  ];
}

/** The document the server would write for this sheet now. */
export function docOf(sheet: Sheet): DocNode {
  const actions = new Map((sheet.tiltak ?? []).map((t) => [t.item, t.action]));
  const titles = new Map(
    (sheet.funn ?? []).flatMap((g) => g.blocks.map((b) => [b.item, b.title] as const)),
  );
  const { vidare } = sheet;
  return {
    type: 'doc',
    content: distinct([
      node('logo', { key: 'ramme/logo' }),
      h('ramme/tittel', 1, sheet.title),
      p('ramme/meta', text(sheet.meta), { stil: 'liten' }),
      ...(sheet.samandrag !== null
        ? [h('samandrag/h', 2, 'Samandrag'), p('samandrag/1', text(sheet.samandrag))]
        : []),
      ...figures(sheet),
      ...measures(sheet, titles),
      ...since(sheet),
      ...controlled(sheet),
      ...(sheet.funn
        ? [
            h('funn/h', 2, 'Funn og kommentarar'),
            ...sheet.funn.flatMap((g) => [
              h(areaHeading(g.area), 3, g.title),
              ...g.blocks.map((b) =>
                funn(`funn/${slug(g.area)}/${b.item}`, b, actions.get(b.item)),
              ),
            ]),
          ]
        : []),
      ...(sheet.bra || sheet.orden
        ? [
            h('bra/h', 2, 'Dette fungerer bra'),
            ...(sheet.bra ?? []).map((b) => funn(`bra/${b.item}`, b)),
            ...(sheet.orden ? [list('bra/orden', sheet.orden)] : []),
          ]
        : []),
      ...(sheet.uvisst
        ? [
            h('uvisst/h', 2, 'Ikkje kontrollert og opne spørsmål'),
            list('uvisst/liste', sheet.uvisst),
          ]
        : []),
      ...(vidare
        ? [
            h('vidare/h', 2, 'Vegen vidare'),
            p('vidare/1', text(vidare.text)),
            p('vidare/kontakt', [
              ...text(vidare.contact.name, 'bold'),
              ...text(`${DOT}${vidare.contact.phone}${DOT}${vidare.contact.email}`),
            ]),
          ]
        : []),
      ...(sheet.grunnlag !== null
        ? [h('grunnlag/h', 2, 'Grunnlaget for rapporten'), p('grunnlag/1', text(sheet.grunnlag))]
        : []),
      node('fot', { key: 'ramme/fot' }, [
        p('v', text(sheet.footer[0]), { stil: 'liten' }),
        p('h', text(sheet.footer[1]), { stil: 'liten' }),
      ]),
    ]),
  };
}
/** Two points of the last report may have the same title: each has a key of its own, the same one every time. */
function distinct(blocks: DocNode[]): DocNode[] {
  const seen = new Map<string, number>();
  return blocks.map((n) => {
    const key = String(n.attrs?.key);
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    return nth === 1 ? n : { ...n, attrs: { ...n.attrs, key: `${key}~${nth}` } };
  });
}

/** What the document says of a finding: null for a part that is not there. Its title stands over the comment and
 * under the measure, so there are two of them. */
export interface Said {
  title: string | null;
  under: string | null;
  comment: string | null;
  action: string | null;
}
const inner = (n: DocNode | undefined, key: string) =>
  n?.content?.find((c) => c.attrs?.key === key);
/** Every finding of the report the document speaks of, in the order it does: the measures first. */
export function saidOf(doc: DocNode): Map<string, Said> {
  const out = new Map<string, Said>();
  for (const type of ['rad', 'funn'])
    for (const n of doc.content ?? []) {
      const item = n.attrs?.item;
      if (n.type !== type || typeof item !== 'string') continue;
      const said = out.get(item) ?? { title: null, under: null, comment: null, action: null };
      const of = (part: DocNode | undefined) => (part ? plain(part) : null);
      if (type === 'rad') {
        said.action = of(inner(inner(n, 'v'), 'a'));
        said.under = of(inner(inner(n, 'v'), 't'));
      } else {
        said.title = of(inner(n, 't'));
        said.comment = of(inner(n, 'c'));
      }
      out.set(item, said);
    }
  return out;
}
