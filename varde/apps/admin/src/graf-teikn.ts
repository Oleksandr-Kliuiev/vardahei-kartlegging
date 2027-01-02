// A chart drawn as SVG (2.45), from the numbers in the document alone: the editor, the print, a kept version and a slide
// draw the same. Pure: it gives the spec the editor's schema writes to the page. Colours and letters are classes
// (graf.css), for a dark slide has other steps of the same colours, and the page allows no style attributes.
// Every chart is drawn twice, for a whole width and for a column: letters keep their size, and the page shows the one
// that fits. Marks are thin, values stand beside them, and no colour is alone in saying something.
import type { DOMOutputSpec } from '@tiptap/pm/model';
import {
  fargeAv,
  type Graf,
  type GrafFarge,
  grafTekst,
  medEining,
  talTekst,
} from '@varde/schema/report-graf';

type Attrs = Record<string, string | number>;
type El = readonly [string, Attrs, ...(El | string)[]];
const NS = 'http://www.w3.org/2000/svg';
const LABEL = 12.5;
const SMALL = 11;
/** Atkinson Hyperlegible, in shares of its size: wide enough that nothing runs into its neighbour. */
const wide = (t: string, size = LABEL) => t.length * size * 0.54;

const el = (tag: string, attrs: Attrs, ...inside: (El | string)[]): El => [tag, attrs, ...inside];
const r1 = (n: number) => Math.round(n * 10) / 10;
type Anchor = 'start' | 'middle' | 'end';
function text(
  x: number,
  y: number,
  t: string,
  cls = 'g-t',
  anchor: Anchor = 'start',
  size = LABEL,
) {
  return el(
    'text',
    { x: r1(x), y: r1(y), class: cls, 'text-anchor': anchor, 'font-size': size },
    t,
  );
}
/** As many lines as there is room for; the last one says that there was more. The whole name is in the chart's words. */
export function lines(t: string, width: number, most: number, size = LABEL): string[] {
  const max = Math.max(4, Math.floor(width / (size * 0.54)));
  const out: string[] = [];
  let now = '';
  // A word is cut only when it is clearly too long: the measure is a guess, and a letter alone on a line looks wrong.
  const cut = new RegExp(`.{1,${max}}`, 'gu');
  const words = t.split(/\s+/).flatMap((w) => (w.length > max * 1.15 ? (w.match(cut) ?? []) : [w]));
  for (const word of words) {
    if (now && now.length + word.length + 1 > max) {
      out.push(now);
      now = word;
    } else now = now ? `${now} ${word}` : word;
  }
  if (now) out.push(now);
  if (out.length <= most) return out;
  const last = out[most - 1]!;
  return [...out.slice(0, most - 1), `${last.slice(0, max - 1).replace(/[\s,.;:]+$/, '')}…`];
}
const stack = (x: number, y: number, list: string[], anchor: Anchor = 'start', step = 14.5) =>
  list.map((t, i) => text(x, y + i * step, t, 'g-t', anchor));

const fill = (f: GrafFarge) => `g-${f}`;
/** A bar that grows from its baseline: square there, round at the end of it. */
function bar(x: number, y: number, w: number, h: number, cls: string, up = false) {
  const r = Math.min(4, (up ? h : w) / 2, (up ? w : h) / 2);
  const d = up
    ? `M${r1(x)} ${r1(y + h)}V${r1(y + r)}q0 ${-r} ${r} ${-r}H${r1(x + w - r)}q${r} 0 ${r} ${r}V${r1(y + h)}Z`
    : `M${r1(x)} ${r1(y)}H${r1(x + w - r)}q${r} 0 ${r} ${r}V${r1(y + h - r)}q0 ${r} ${-r} ${r}H${r1(x)}Z`;
  return el('path', { d, class: `${up ? 'g-opp' : 'g-bort'} ${cls}` });
}
/** The top of an axis that follows the numbers: a round one a little over the largest. */
export function topp(largest: number): number {
  if (largest <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(largest));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((m) => m * step).find((n) => n >= largest)!;
}
const largest = (g: Graf) => Math.max(0, ...g.rader.flatMap(([, ...t]) => t.map((n) => n ?? 0)));

interface Drawn {
  height: number;
  marks: El[];
}
/** The names of the series, a mark of the colour before each. */
function legend(g: Graf, width: number, x0 = 0): Drawn {
  const marks: El[] = [];
  let [x, y] = [x0, 9];
  g.serier.forEach((name, i) => {
    const w = 15 + wide(name) + 18;
    if (x > x0 && x + w - 18 > width) [x, y] = [x0, y + 19];
    marks.push(
      el('rect', { x, y: y - 9, width: 10, height: 10, rx: 2.5, class: fill(fargeAv(g, 0, i)) }),
    );
    marks.push(text(x + 15, y, name));
    x += w;
  });
  return { height: y + 13, marks };
}

/** Rows with a name to the left — over the bar in a column — and the bars after it. */
function rows(
  g: Graf,
  W: number,
  narrow: boolean,
  high: number,
  draw: (r: number, x: number, y: number, w: number) => El[],
  room: number,
) {
  const names = g.rader.map(([namn]) => namn);
  const named = names.some(Boolean);
  const left =
    !named || narrow ? 0 : Math.min(W * 0.4, Math.max(...names.map((n) => wide(n))) + 14);
  const marks: El[] = [];
  let y = 0;
  g.rader.forEach(([namn], i) => {
    const said = named ? lines(namn, narrow ? W - 4 : left - 14, 2) : [];
    if (narrow && named) {
      marks.push(...stack(0, y + 11, said));
      y += said.length * 14.5 + 3;
      marks.push(...draw(i, 0, y, W - room));
      y += high + 13;
      return;
    }
    const tall = Math.max(high, said.length * 14.5);
    marks.push(...stack(0, y + (tall - said.length * 14.5) / 2 + 11, said));
    marks.push(...draw(i, left, y + (tall - high) / 2, W - left - room));
    y += tall + 11;
  });
  return { height: y - 9, marks, left };
}

function soyle(g: Graf, W: number, narrow: boolean): Drawn {
  const many = g.serier.length;
  const thick = many > 1 ? 11 : 16;
  const top = g.maks ?? topp(largest(g));
  const room = Math.max(...g.rader.flatMap(([, ...t]) => t.map((n) => wide(medEining(g, n))))) + 12;
  const key = many > 1 ? legend(g, W) : { height: 0, marks: [] };
  const body = rows(
    g,
    W,
    narrow,
    many * thick + (many - 1) * 2,
    (i, x, y, w) =>
      g.serier.concat(many ? [] : ['']).flatMap((_, s) => {
        const n = g.rader[i]![s + 1] as number | null | undefined;
        const at = y + s * (thick + 2);
        const long = (Math.max(0, n ?? 0) / top) * w;
        return [
          // On a scale with an end, how much is left of it.
          ...(g.maks
            ? [el('rect', { x, y: at, width: r1(w), height: thick, rx: 4, class: 'g-spor' })]
            : []),
          ...(long > 0
            ? [bar(x, at, Math.max(3, Math.min(long, w)), thick, fill(fargeAv(g, i, s)))]
            : []),
          text(
            x + (g.maks ? w : Math.max(0, Math.min(long, w))) + 8,
            at + thick / 2 + 4.3,
            medEining(g, n ?? null),
            'g-v',
          ),
        ];
      }),
    room,
  );
  return { height: key.height + body.height, marks: [...key.marks, down(body.marks, key.height)] };
}
const down = (marks: El[], y: number, x = 0) =>
  el('g', { transform: `translate(${r1(x)} ${r1(y)})` }, ...marks);

const MORK: readonly GrafFarge[] = ['gul', 'graa'];
function stabla(g: Graf, W: number, narrow: boolean): Drawn {
  const sums = g.rader.map(([, ...t]) => t.reduce<number>((a, n) => a + Math.max(0, n ?? 0), 0));
  const top = Math.max(...sums, g.maks ?? 0) || 1;
  const key = legend(g, W);
  const H = 20;
  const body = rows(
    g,
    W,
    narrow,
    H,
    (i, x, y, w) => {
      const there = g.serier.flatMap((_, s) => {
        const n = (g.rader[i]![s + 1] as number | null) ?? 0;
        return n > 0 ? [{ s, n }] : [];
      });
      const out: El[] = there.length ? [] : [text(x, y + 14.5, talTekst(0), 'g-s')];
      let at = x;
      there.forEach(({ s, n }, k) => {
        const long = Math.max(4, (n / top) * w - 2);
        const farge = fargeAv(g, i, s);
        out.push(
          k === there.length - 1
            ? bar(at, y, long, H, fill(farge))
            : el('rect', {
                x: r1(at),
                y: r1(y),
                width: r1(long),
                height: H,
                class: `g-bort ${fill(farge)}`,
              }),
        );
        const said = medEining(g, n);
        if (wide(said) + 8 <= long)
          out.push(
            text(
              at + long / 2,
              y + 14.5,
              said,
              MORK.includes(farge) ? 'g-i g-mork' : 'g-i',
              'middle',
            ),
          );
        at += long + 2;
      });
      return out;
    },
    2,
  );
  return {
    height: key.height + body.height + 2,
    marks: [...key.marks, down(body.marks, key.height + 2)],
  };
}

function kolonne(g: Graf, W: number, narrow: boolean): Drawn {
  const many = Math.max(1, g.serier.length);
  const key = many > 1 ? legend(g, W) : { height: 0, marks: [] };
  const plot = narrow ? 130 : 150;
  const slot = W / g.rader.length;
  const thick = Math.min(28, (slot * 0.72 - (many - 1) * 2) / many);
  const top = g.maks ?? topp(largest(g));
  // All of the numbers have their unit, or none of them: then it stands in the title or under it.
  const fits = g.rader.every(([, ...t]) =>
    t.every((n) => wide(medEining(g, n)) <= (many > 1 ? thick + 6 : slot - 4)),
  );
  const marks: El[] = [el('path', { d: `M0 ${plot + 18.5}H${W}`, class: 'g-akse' })];
  let tall = 0;
  g.rader.forEach(([namn, ...t], i) => {
    const mid = slot * (i + 0.5);
    const from = mid - (many * thick + (many - 1) * 2) / 2;
    t.forEach((n, s) => {
      const high = Math.min(plot, (Math.max(0, n ?? 0) / top) * plot);
      const x = from + s * (thick + 2);
      if (high > 0)
        marks.push(
          bar(
            x,
            plot + 18 - Math.max(3, high),
            thick,
            Math.max(3, high),
            fill(fargeAv(g, i, s)),
            true,
          ),
        );
      const said = fits ? medEining(g, n) : talTekst(n);
      if (wide(said) <= Math.max(thick + 2, many > 1 ? 0 : slot - 4))
        marks.push(
          text(x + thick / 2, plot + 12 - Math.max(high ? 3 : 0, high), said, 'g-v', 'middle'),
        );
    });
    const said = lines(namn, slot - 8, 3);
    tall = Math.max(tall, said.length);
    marks.push(...stack(mid, plot + 35, said, 'middle'));
  });
  const height = key.height + plot + 24 + tall * 14.5;
  return { height, marks: [...key.marks, down(marks, key.height)] };
}

function linje(g: Graf, W: number, narrow: boolean): Drawn {
  const many = g.serier.length;
  const key = many > 1 ? legend(g, W) : { height: 0, marks: [] };
  const plot = narrow ? 130 : 160;
  const top = g.maks ?? topp(largest(g));
  const left = wide(talTekst(top), SMALL) + 10;
  const right = 22;
  const y = (n: number) => 20 + plot - (Math.min(Math.max(0, n), top) / top) * plot;
  const step = (W - left - right * 2) / Math.max(1, g.rader.length - 1);
  const x = (i: number) => (g.rader.length === 1 ? (W + left) / 2 : left + right + i * step);
  const marks: El[] = [0, 0.5, 1].flatMap((part) => [
    el('path', { d: `M${r1(left)} ${r1(y(top * part))}H${W}`, class: part ? 'g-rute' : 'g-akse' }),
    text(
      left - 8,
      y(top * part) + 4,
      talTekst(Math.round(top * part * 10) / 10),
      'g-s',
      'end',
      SMALL,
    ),
  ]);
  // Every point has its number where there is room for it; else the first, the last, and the two that stand out.
  const all = many === 1 && step >= 52;
  // Two lines that end close to each other: the lower one has its number under it.
  const ends = Array.from({ length: Math.max(1, many) }, (_, s) => {
    const r = g.rader.findLast((row) => typeof row[s + 1] === 'number');
    return r ? y(r[s + 1] as number) : null;
  });
  const under = (s: number) =>
    ends.some(
      (e, i) =>
        i !== s && e !== null && e <= ends[s]! && ends[s]! - e < 30 && (e < ends[s]! || i < s),
    );
  for (let s = 0; s < Math.max(1, many); s++) {
    const at = g.rader.flatMap((r, i) => {
      const n = r[s + 1] as number | null | undefined;
      return n === null || n === undefined ? [] : [{ i, n }];
    });
    if (!at.length) continue;
    const cls = fargeAv(g, 0, s);
    const path = at.map((p, k) => `${k ? 'L' : 'M'}${r1(x(p.i))} ${r1(y(p.n))}`).join('');
    if (many === 1 && at.length > 1)
      marks.push(
        el('path', { d: `${path}V${r1(y(0))}H${r1(x(at[0]!.i))}Z`, class: `g-flate g-${cls}` }),
      );
    marks.push(el('path', { d: path, class: `g-line g-l-${cls}`, pathLength: 1 }));
    const values = at.map((p) => p.n);
    const told = new Set([
      0,
      at.length - 1,
      values.indexOf(Math.max(...values)),
      values.indexOf(Math.min(...values)),
    ]);
    at.forEach((p, k) => {
      marks.push(
        el('circle', { cx: r1(x(p.i)), cy: r1(y(p.n)), r: 4.5, class: `g-punkt g-${cls}` }),
      );
      if (all || (many === 1 && told.has(k)) || (many > 1 && k === at.length - 1))
        marks.push(
          text(
            x(p.i),
            y(p.n) + (many > 1 && under(s) ? 20 : -11),
            medEining(g, p.n),
            'g-v',
            'middle',
          ),
        );
    });
  }
  const skip = Math.max(1, Math.ceil(46 / step));
  let tall = 1;
  g.rader.forEach(([namn], i) => {
    if (i % skip && i !== g.rader.length - 1) return;
    const said = lines(namn, Math.max(46, step * skip - 6), 2, SMALL);
    tall = Math.max(tall, said.length);
    said.forEach((t, k) => marks.push(text(x(i), plot + 38 + k * 13, t, 'g-s', 'middle', SMALL)));
  });
  return {
    height: key.height + plot + 32 + tall * 13,
    marks: [...key.marks, down(marks, key.height)],
  };
}

/** A part of a ring from one angle to another, in turns from the top. */
function arc(cx: number, cy: number, outer: number, inner: number, from: number, to: number) {
  const at = (r: number, t: number) => {
    const a = (t - 0.25) * 2 * Math.PI;
    return `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
  };
  const far = to - from > 0.5 ? 1 : 0;
  return `M${at(outer, from)}A${outer} ${outer} 0 ${far} 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 ${far} 0 ${at(inner, from)}Z`;
}
function ring(g: Graf, W: number, narrow: boolean): Drawn {
  const parts = g.rader.map(([namn, n], i) => ({ namn, n: Math.max(0, n ?? 0), i }));
  const sum = parts.reduce((a, p) => a + p.n, 0) || 1;
  const R = narrow ? 68 : 84;
  const inner = R * 0.64;
  const listX = narrow ? 0 : R * 2 + 44;
  const listW = narrow ? W : Math.min(300, W - listX);
  const width = narrow ? W : listX + listW;
  const [cx, cy] = [narrow ? W / 2 : (W - width) / 2 + R, R + 2];
  const marks: El[] = [];
  const there = parts.filter((p) => p.n > 0);
  let turn = 0;
  for (const p of there) {
    const share = p.n / sum;
    // Two units of the paper between two parts, and a part that is there is always seen.
    const gap = there.length > 1 ? Math.min(1.4 / (2 * Math.PI * R), share / 4) : 0;
    const d =
      there.length === 1
        ? `${arc(cx, cy, R, inner, 0, 0.5)}${arc(cx, cy, R, inner, 0.5, 1)}`
        : arc(cx, cy, R, inner, turn + gap, turn + share - gap);
    marks.push(el('path', { d, class: `g-del ${fill(fargeAv(g, p.i))}` }));
    turn += share;
  }
  const total = medEining(g, Math.round(sum * 100) / 100);
  const under = g.serier[0] ?? '';
  marks.push(text(cx, cy + (under ? 5 : 9), total, 'g-stor', 'middle', narrow ? 24 : 30));
  if (under)
    marks.push(text(cx, cy + 22, lines(under, inner * 1.6, 1)[0] ?? '', 'g-s', 'middle', SMALL));
  const tall = parts.map((p) => lines(p.namn, listW - 78, 2));
  const listH = tall.reduce((a, t) => a + t.length * 14.5 + 11, 0);
  let y = narrow ? R * 2 + 20 : Math.max(2, cy - listH / 2 + 4);
  const x0 = narrow ? 0 : (W - width) / 2 + listX;
  parts.forEach((p, k) => {
    marks.push(
      el('rect', {
        x: r1(x0),
        y: r1(y + 1),
        width: 10,
        height: 10,
        rx: 2.5,
        class: fill(fargeAv(g, p.i)),
      }),
    );
    marks.push(...stack(x0 + 18, y + 10.5, tall[k]!));
    marks.push(text(x0 + listW, y + 10.5, medEining(g, p.n), 'g-v', 'end'));
    y += tall[k]!.length * 14.5 + 11;
  });
  return { height: Math.max(cy + R + 2, y - 6), marks };
}

function maalar(g: Graf, W: number, narrow: boolean): Drawn {
  const [namn = '', n = null] = g.rader[0] ?? [];
  const top = g.maks ?? topp(largest(g));
  const R = narrow ? 104 : 118;
  const inner = R - 20;
  const [cx, cy] = [W / 2, R + 2];
  const share = Math.min(1, Math.max(0, n ?? 0) / top) / 2;
  const marks: El[] = [el('path', { d: arc(cx, cy, R, inner, 0.75, 1.25), class: 'g-spor' })];
  if (share > 0)
    marks.push(
      el('path', {
        d: arc(cx, cy, R, inner, 0.75, 0.75 + Math.max(0.004, share)),
        class: `g-del ${fill(fargeAv(g, 0))}`,
      }),
    );
  marks.push(text(cx, cy - 18, medEining(g, n), 'g-stor', 'middle', 40));
  marks.push(text(cx, cy + 2, `av ${medEining(g, top)}`, 'g-s', 'middle', LABEL));
  if (namn) marks.push(text(cx, cy + 22, lines(namn, R * 2, 1)[0]!, 'g-t', 'middle'));
  return { height: cy + (namn ? 30 : 10), marks };
}

const DRAW = { soyle, kolonne, stabla, linje, ring, maalar };
export const BREI = 680;
export const SMAL = 330;
function svg(g: Graf, W: number, cls: string): El {
  const { height, marks } = DRAW[g.form](g, W, W === SMAL);
  const H = Math.ceil(height);
  return el(
    `${NS} svg`,
    {
      viewBox: `0 0 ${W} ${H}`,
      class: cls,
      role: 'img',
      'aria-label': grafTekst({ ...g }).replace(/\n/g, '. '),
    },
    ...marks,
  );
}
/** What stands in the figure: its title, the line under it, and the drawing for each width. */
export function teiknGraf(g: Graf): DOMOutputSpec[] {
  return [
    ...(g.tittel ? [['p', { class: 'graf-tittel' }, g.tittel]] : []),
    ...(g.merknad ? [['p', { class: 'graf-merknad' }, g.merknad]] : []),
    svg(g, BREI, 'graf-brei'),
    svg(g, SMAL, 'graf-smal'),
  ] as unknown as DOMOutputSpec[];
}
