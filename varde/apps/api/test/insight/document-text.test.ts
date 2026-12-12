import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { it, expect } from 'vitest';
import { extract, MAX_FILE, passages } from '../../src/modules/insight/document-text.js';
import { mixedPdf } from './scanned-pdf.js';
import { word, pdf } from './document-files.js';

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
