import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { it, expect } from 'vitest';
import { extract, MAX_FILE, passages } from '../../src/modules/insight/document-text.js';
import { word, pdf } from './document-files.js';

it('uses Poppler on stdin and explains an image-only / unreadable PDF', async () => {
  expect(await extract(pdf())).toEqual({ format: 'pdf', text: 'Kontroll av kopi' });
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
