// The picture on the server's own pages is the fjord of @varde/ui, copied into a module: the API image does not
// carry that package. This test fails when the two differ; `UPDATE_FJORD=1` writes the copy anew.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const COPY = resolve(__dirname, '../src/home/fjord.ts');
const ORIGINAL = resolve(__dirname, '../../../packages/ui/src/fjord.ts');

it('src/home/fjord.ts holds the fjord of @varde/ui', async () => {
  const { fjordMarkup } = (await import(ORIGINAL)) as { fjordMarkup: () => string };
  const markup = fjordMarkup();
  expect(markup).not.toMatch(/[`\\]|\$\{/);
  const text = `// The fjord of @varde/ui (packages/ui/src/fjord.ts) as text. Written by test/home-fjord.test.ts; do not edit.
export const FJORD_SVG = \`${markup}\`;
`;
  if (process.env.UPDATE_FJORD) writeFileSync(COPY, text);
  expect(readFileSync(COPY, 'utf8')).toBe(text);
});
