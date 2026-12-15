// A page loads its own style files, so a class is only styled where its file comes along. The dialog of
// «Steng for svar» once stood without a style for anyone who opened the round straight from a link: it
// looked right only after a visit to «Samtalar». Every class a page can show must have its file there.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const SRC = resolve(import.meta.dirname, '../src');
const UI = resolve(import.meta.dirname, '../../../packages/ui/src');

/** Shown only on pages that have the file; the module is on others for something else. */
const ELSEWHERE: Record<string, string> = {
  'motion-choice.tsx .inn-hint': '«Vising» stands on «Innstillingar» only; the rest has the button',
  'samtale-tiltak-oversikt.tsx .sm-tiltak-tal':
    '«Tiltak som går igjen» is not on the conversation report',
  'samtale-tiltak-oversikt.tsx .sm-tiltak-tekst': 'the same',
  'samtale-tiltak-oversikt.tsx .sm-ordlag': 'the same',
};

interface Module {
  /** Modules this one shows something from, and all it imports. */
  shows: string[];
  imports: string[];
  css: string[];
  pages: string[];
  classes: Set<string>;
}

const file = (from: string, path: string) => {
  const base = resolve(dirname(from), path.replace(/\.js$/, ''));
  return [`${base}.tsx`, `${base}.ts`].find((f) => existsSync(f));
};
/** Words in class attributes: "a b", `a ${x ? 'b' : ''}` and {x ? 'a' : 'b'}. */
function classesIn(text: string) {
  const out = new Set<string>();
  for (const m of text.matchAll(/className=(?:"([^"]+)"|\{`([^`]+)`\}|\{([^}]+)\})/g)) {
    const words = m[1] ?? m[2] ?? [...m[3]!.matchAll(/'([^']*)'/g)].map((q) => q[1]).join(' ');
    for (const word of words.split(/[\s${}?:'"()]+/))
      if (/^[a-z][\w-]*$/i.test(word)) out.add(word);
  }
  return out;
}
const modules = new Map<string, Module>();
function read(path: string): Module {
  const known = modules.get(path);
  if (known) return known;
  const text = readFileSync(path, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const m: Module = { shows: [], imports: [], css: [], pages: [], classes: classesIn(text) };
  modules.set(path, m);
  for (const [, type, names = '', from] of text.matchAll(
    /^(?:import|export)\s+(type\s+)?([^;'"]*?)\s*from\s+'(\.[^']+)'/gm,
  )) {
    const to = type ? undefined : file(path, from!);
    if (!to) continue;
    m.imports.push(to);
    // A component starts with a capital letter; a query or a helper alone brings nothing to the screen.
    if (/(^|[\s{,])(?!type\s)[A-Z]\w*/.test(names.replace(/\btype\s+\w+/g, ''))) m.shows.push(to);
  }
  for (const [, from] of text.matchAll(/^import\s+'(\.[^']+\.css)'/gm)) m.css.push(basename(from!));
  for (const [, from] of text.matchAll(/import\('(\.[^']+)'\)/g)) m.pages.push(file(path, from!)!);
  for (const to of [...m.imports, ...m.pages]) read(to);
  return m;
}
function reach(start: string, by: 'shows' | 'imports', seen = new Set<string>()) {
  if (!seen.has(start)) {
    seen.add(start);
    for (const to of read(start)[by]) reach(to, by, seen);
  }
  return seen;
}
/** The first class of every selector: a rule that starts with another page's class never applies here. */
function styled(path: string) {
  const out = new Set<string>();
  const text = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, head] of text.matchAll(/([^{};]+)\{/g)) {
    if (head!.trim().startsWith('@')) continue;
    for (const selector of head!.split(/,(?![^(]*\))/)) {
      const first = /\.([a-z_][\w-]*)/i.exec(selector.replace(/"[^"]*"/g, ''))?.[1];
      if (first) out.add(first);
    }
  }
  return out;
}
const sheets = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.css'));

it('every page brings the style files of the classes it shows', () => {
  const main = join(SRC, 'main.tsx');
  read(main);
  const where = new Map<string, Set<string>>();
  for (const sheet of sheets(SRC))
    for (const name of styled(join(SRC, sheet)))
      where.set(name, (where.get(name) ?? new Set()).add(sheet));
  const shared = new Set(sheets(UI).flatMap((f) => [...styled(join(UI, f))]));
  const loaded = (start: string) => [...reach(start, 'imports')].flatMap((path) => read(path).css);

  const always = loaded(main);
  const pages = new Set([main, ...[...modules.values()].flatMap((m) => m.pages)]);
  expect(pages.size).toBeGreaterThan(12);
  const missing = new Set<string>();
  const excused = new Set<string>();
  for (const page of pages) {
    const here = new Set([...always, ...loaded(page)]);
    for (const path of reach(page, 'shows'))
      for (const name of read(path).classes) {
        const files = where.get(name);
        if (!files || shared.has(name) || [...files].some((f) => here.has(f))) continue;
        const key = `${basename(path)} .${name}`;
        if (key in ELSEWHERE) excused.add(key);
        else missing.add(`${key}: ${[...files].join(', ')} is not loaded by ${basename(page)}`);
      }
  }
  expect([...missing]).toEqual([]);
  // An exception nobody needs any more goes.
  expect(Object.keys(ELSEWHERE).filter((key) => !excused.has(key))).toEqual([]);
});
