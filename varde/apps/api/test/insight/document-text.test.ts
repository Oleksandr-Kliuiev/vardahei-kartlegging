import { PassThrough } from 'node:stream';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { it, expect, vi } from 'vitest';
import { extract, MAX_FILE, passages } from '../../src/modules/insight/document-text.js';
import { receive } from '../../src/modules/insight/documents.service.js';
import { mixedPdf, word, pdf } from './document-files.js';

it('uses Poppler on stdin and explains an image-only / unreadable PDF', async () => {
  expect(await extract(pdf())).toEqual({
    format: 'pdf',
    text: 'Kontroll av kopi',
    ocr_pages: [],
    empty_pages: [],
  });
  await expect(extract(pdf(''))).rejects.toThrow('Fann ikkje tekst');
  await expect(extract(Buffer.from('%PDF-1.5\n%%EOF'))).rejects.toBeInstanceOf(BadRequestException);
});
it('gives up an upload that has stopped, but not a slow one', async () => {
  vi.useFakeTimers();
  try {
    const slow = new PassThrough();
    const all = receive(slow);
    for (const part of ['a', 'b', 'c']) {
      slow.write(part);
      await vi.advanceTimersByTimeAsync(25_000);
    }
    slow.end('d');
    expect((await all).toString()).toBe('abcd');
    const stopped = new PassThrough();
    const outcome = expect(receive(stopped)).rejects.toMatchObject({ status: 408 });
    stopped.write('a');
    await vi.advanceTimersByTimeAsync(31_000);
    await outcome;
  } finally {
    vi.useRealTimers();
  }
});
it('uses Word paragraphs and rows with stable offsets in the exact displayed text', async () => {
  const { format, text } = await extract(await word());
  expect(format).toBe('docx');
  expect(passages(text).map((p) => text.slice(p.start, p.end))).toEqual([
    'Samandrag\nIntern prøve 🔐 & kontroll',
    'Sjekk kopi · Innan mai',
  ]);
});
it('refuses the wrong container, DTDs, damaged archives and excessive expansion', async () => {
  for (const file of [
    Buffer.from('word'),
    Buffer.from('PK\u0003\u0004'),
    await word('<!DOCTYPE root><root/>'),
    await word('<wrong/>'),
  ]) {
    await expect(extract(file)).rejects.toBeInstanceOf(BadRequestException);
  }
  await expect(extract(Buffer.alloc(MAX_FILE + 1))).rejects.toBeInstanceOf(
    PayloadTooLargeException,
  );
  const packed = await word('x'.repeat(10 * 1024 * 1024 + 1));
  expect(packed.length).toBeLessThan(MAX_FILE);
  await expect(extract(packed)).rejects.toBeInstanceOf(PayloadTooLargeException);
});

it('recognises only the raster page locally, preserves reading order and rejects excessive scans', async () => {
  const result = await extract(mixedPdf());
  expect(result.ocr_pages).toEqual([2]);
  expect(result.empty_pages).toEqual([]);
  expect(result.text).toMatch(/^Samandrag\s+Kontroll av kopi$/i);
  await expect(extract(mixedPdf(11))).rejects.toThrow('10 sider');
}, 20_000);

it('reads a scan with only the stamp of an app as text, and names the page it had no room for', async () => {
  const { ocr_pages, empty_pages, text } = await extract(mixedPdf(11, 'Skanna med app'));
  expect(ocr_pages).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(empty_pages).toEqual([12]);
  expect(text.match(/Kontroll av kopi/g)).toHaveLength(10);
}, 60_000);

it('reads a Word text box once and by itself, hard hyphens, and a main part with another name', async () => {
  const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const box = `<w:txbxContent>${p('Tekst i boks')}</w:txbxContent>`;
  const input = await word(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"><w:body><w:p><w:r><w:t>Før boksen</w:t></w:r><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${box}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox>${box}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r><w:r><w:t>: e</w:t><w:noBreakHyphen/><w:t>post</w:t></w:r></w:p>${p('Etter')}</w:body></w:document>`,
    'document2',
  );
  expect((await extract(input)).text).toBe('Tekst i boks\nFør boksen: e-post\nEtter');
});

it('keeps empty columns and multiline cells and ignores deleted text and table headers', async () => {
  const p = (text: string) => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
  const row = (...values: string[]) =>
    '<w:tr>' + values.map((value) => '<w:tc>' + value + '</w:tc>').join('') + '</w:tr>';
  const input = await word(
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      p('Tiltaksplan') +
      '<w:del>' +
      p('Gamalt') +
      '</w:del><w:tbl>' +
      row(p('Tiltak'), p('Ansvarleg'), p('Frist')) +
      row(p('Sjekk kopi') + p('Test lagring'), p(''), p('Mai')) +
      '</w:tbl></w:body></w:document>',
  );
  const { text } = await extract(input);
  expect(text).not.toContain('Gamalt');
  expect(passages(text).map((p) => text.slice(p.start, p.end))).toEqual([
    'Sjekk kopi / Test lagring · – · Mai',
  ]);
});
