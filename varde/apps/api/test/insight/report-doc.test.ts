// What the editor's document needs from the server without a database (2.43): keys that hold, pictures that tell nothing.
import { describe, expect, it, vi } from 'vitest';
import { units } from '@varde/schema/report-doc';
import { docOf } from '../../src/modules/insight/report-doc-compose.js';
import { stateFor, whole } from '../../src/modules/insight/report-doc.js';
import { tells } from '../../src/modules/insight/report-images.service.js';
import type { Sheet } from '../../src/modules/insight/report-sheet.js';
import { whole as read } from '../../src/modules/insight/report-store.js';

const point = (title: string) => ({ title, became: 'att', word: '', turn: null, now: null });
const sheet = {
  title: 'IT-status',
  meta: 'Desember 2026',
  samandrag: null,
  tal: null,
  tiltak: null,
  endring: {
    line: 'To punkt står att.',
    rows: [],
    points: [point('Nytt punkt'), point('Nytt punkt'), point('Nytt punkt')],
    note: null,
  },
  funn: null,
  bra: null,
  uvisst: null,
  vidare: null,
  grunnlag: null,
  footer: ['Vardahei IT', 'IT-status'],
  sprak: { ordsett: 'handling', kunde: 'poeng' },
} as unknown as Sheet;

describe('the document the server writes', () => {
  it('has a key of its own for each of two points with the same title, the same every time', () => {
    const doc = docOf(sheet);
    const keys = doc.content!.map((n) => n.attrs?.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...units(docOf(sheet)).keys()]).toEqual(keys);
    expect(keys.filter((k) => /^endring\/1\/(?!h$)/.test(String(k)))).toHaveLength(3);
  });
  it('is not kept when nothing in it, shown or hidden, is somebody’s own', () => {
    const auto = docOf(sheet);
    const shown = (d: typeof auto) => ({
      ...d,
      content: d.content!.filter((n) => !String(n.attrs?.key).startsWith('endring/')),
    });
    const all = { doc: whole(shown, shown(auto), auto), base: whole(shown, shown(auto), auto) };
    expect(all.doc).toEqual(auto);
    expect(stateFor(shown(auto), shown(auto), null, undefined, all)).toBeNull();
  });
});

describe('a picture that tells where it was taken', () => {
  const chunk = (name: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    return Buffer.concat([Buffer.from(name), size, data, Buffer.alloc(data.length % 2)]);
  };
  const webp = (...chunks: Buffer[]) => {
    const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    return Buffer.concat([Buffer.from('RIFF'), size, body]);
  };
  it('is known by its blocks, and by nothing that only looks like one', () => {
    expect(tells(webp(chunk('VP8L', Buffer.from('EXIF inside the picture'))))).toBe(false);
    expect(tells(webp(chunk('VP8L', Buffer.from('abc')), chunk('EXIF', Buffer.from('II*'))))).toBe(
      true,
    );
    expect(tells(webp(chunk('VP8L', Buffer.from('ab')), chunk('XMP ', Buffer.from('<x/>'))))).toBe(
      true,
    );
    const jpeg = (s: string) =>
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from(s, 'latin1')]);
    expect(tells(jpeg('Exif\0\0'))).toBe(true);
    expect(tells(jpeg('http://ns.adobe.com/xap/1.0/'))).toBe(true);
    expect(tells(jpeg('JFIF'))).toBe(false);
    // A broken size does not keep it reading for ever.
    expect(tells(Buffer.concat([webp(), Buffer.from('EXI')]))).toBe(false);
  });
});

describe('reading while somebody deletes', () => {
  it('reads again what was torn, and nothing else', async () => {
    const torn = new Error('Inconsistent query result: Field highlight is required');
    let n = 0;
    expect(await read(() => (n++ ? Promise.resolve('ok') : Promise.reject(torn)))).toBe('ok');
    const other = vi.fn(() => Promise.reject(new Error('connection lost')));
    await expect(read(other)).rejects.toThrow('connection lost');
    expect(other).toHaveBeenCalledOnce();
    const always = vi.fn(() => Promise.reject(torn));
    await expect(read(always)).rejects.toThrow('Inconsistent');
    expect(always).toHaveBeenCalledTimes(3);
  });
});
