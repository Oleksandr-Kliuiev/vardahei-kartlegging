import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fjordMarkup } from '../src/fjord.js';

const read = (f: string) => readFileSync(resolve(import.meta.dirname, '../src', f), 'utf8');
const tokens = read('tokens.css');
const base = read('base.css');
const defs = (css: string) =>
  new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const block = (css: string, head: string) => {
  const start = css.indexOf(head);
  expect(start, head).toBeGreaterThan(-1);
  const open = css.indexOf('{', start + head.length - 1);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`unclosed ${head}`);
};

describe('tokens.css', () => {
  it('keeps the brand colours from the logo', () => {
    const all = defs(tokens);
    expect(all.get('--blaa-600')).toBe('#236e91');
    expect(all.get('--graa-800')).toBe('#3f3f42');
    expect(all.get('--graa-600')).toBe('#6b6e70');
  });

  it('dark theme by system setting and by data-theme define the same values', () => {
    const media = defs(block(tokens, ':root:not([data-theme="light"]) {'));
    const attr = defs(block(tokens, ':root[data-theme="dark"] {'));
    expect([...media.entries()]).toEqual([...attr.entries()]);
    expect(media.size).toBeGreaterThan(40);
  });

  it('every zone has a colour and a background in both themes', () => {
    const light = defs(block(tokens, ':root {'));
    const dark = defs(block(tokens, ':root[data-theme="dark"] {'));
    for (const z of ['gron', 'gul', 'oransje', 'raud']) {
      for (const k of [`--sone-${z}`, `--sone-${z}-bg`]) {
        expect(light.has(k), k).toBe(true);
        expect(dark.has(k), k).toBe(true);
      }
    }
  });

  it('springs have a fallback for browsers without linear()', () => {
    expect(tokens).toMatch(
      /@supports not \(transition-timing-function: linear\(0, 1\)\)[\s\S]*--ease-fjor[\s\S]*--ease-sprett/,
    );
  });

  it('reduced motion stops endless loops', () => {
    expect(tokens).toMatch(
      /prefers-reduced-motion: reduce[\s\S]*animation-iteration-count: 1 !important/,
    );
  });
});

describe('base.css', () => {
  it('uses only defined tokens', () => {
    const known = defs(tokens);
    const local = defs(base);
    const used = [...base.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!);
    expect(used.filter((v) => !known.has(v) && !local.has(v))).toEqual([]);
  });

  it('has a visible focus ring', () => {
    expect(base).toMatch(/:focus-visible\s*\{[^}]*outline: 2px solid var\(--focus\)/);
  });
});

describe('fonts.css', () => {
  const fonts = read('fonts.css');
  // Of two faces of one family the later one draws a sign both have: the open zero stands after the typeface.
  it.each([
    ['Atkinson Hyperlegible Next Variable', 'null-next'],
    ['Atkinson Hyperlegible Mono Variable', 'null-mono'],
  ])('«%s» has an open zero of its own, in a file the CSP lets in', (family, file) => {
    const face = fonts.split('@font-face').find((f) => f.includes(`${file}.woff2`))!;
    expect(face).toContain(`font-family: '${family}'`);
    expect(face).toContain('unicode-range: U+0030;');
    expect(face).toContain(`url('./fonts/${file}.woff2?no-inline')`);
    expect(fonts.indexOf(`${file}.woff2`)).toBeGreaterThan(fonts.lastIndexOf('@import'));
    const bytes = readFileSync(resolve(import.meta.dirname, '../src/fonts', `${file}.woff2`));
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');
  });
  it('a code that is read and typed keeps the slash, so 0 and O differ', () => {
    expect(defs(tokens).get('--font-kode')).toMatch(/^"Varde Kode"/);
    const face = fonts.split('@font-face').find((f) => f.includes("'Varde Kode'"))!;
    expect(face).toContain('atkinson-hyperlegible-mono-latin-wght-normal.woff2');
    expect(base).toContain(':where(code, pre) { font-family: var(--font-kode); }');
  });
});

describe('fjord.ts', () => {
  it('darkens the land colour by colour: Safari does not draw a CSS filter on a part of an SVG', () => {
    const picture = fjordMarkup();
    const land = picture.slice(
      picture.indexOf('<g class="art">'),
      picture.indexOf('<g class="birds"'),
    );
    expect(land.length).toBeGreaterThan(5000);
    expect(land).not.toMatch(/="#(?:[0-9a-f]{6}|fff)"/i);
    expect(land).toContain('color-mix(in srgb,#fffaf1 var(--lys),#000)');
    // References stay references, and the sky keeps its own colours.
    expect(picture).toContain('href="#pine"');
    expect(picture).toContain('url(#sea)');
    expect(picture).toContain('fill="#fffdf4"');
    const css = read('fjord.css');
    expect(css).not.toMatch(/filter\s*:/);
    expect(css.match(/--lys: 62%;/g)).toHaveLength(2);
  });
});

it("checkboxes and radios have one look, and forced colours keep the browser's own", () => {
  expect(base).toContain('@media not (forced-colors: active)');
  expect(base).toMatch(
    /:is\(input\[type="checkbox"\], input\[type="radio"\]\):checked \{ border-color: var\(--accent\); background: var\(--accent\); \}/,
  );
});
