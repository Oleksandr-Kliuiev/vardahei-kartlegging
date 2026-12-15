import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { readPdf } from './document-ocr.js';
import { SaxesParser } from 'saxes';
import { ZipReader, Uint8ArrayReader, type FileEntry } from '@zip.js/zip.js';

export const MAX_FILE = 20 * 1024 * 1024;
const MAX_TEXT = 2_000_000;
const maxXml = 10 * 1024 * 1024;
const bad = () =>
  new BadRequestException('Fila kan ikkje lesast. Vel ein gyldig PDF eller DOCX utan passord.');
const big = () =>
  new PayloadTooLargeException('Dokumentet er for stort når det blir pakka ut. Del det opp først.');

async function xml(entry: FileEntry, limit: number) {
  if (entry.uncompressedSize > limit) throw big();
  let size = 0;
  const chunks: Uint8Array[] = [];
  const output = new WritableStream<Uint8Array>({
    write(chunk) {
      size += chunk.byteLength;
      if (size > limit) throw big();
      chunks.push(chunk);
    },
  });
  await entry.getData(output, { checkSignature: true, useWebWorkers: false });
  if (size !== entry.uncompressedSize) throw bad();
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
}

function parser() {
  const sax = new SaxesParser({ xmlns: true });
  sax.on('doctype', () => {
    throw bad();
  });
  return sax;
}
/** The part with the text. Word on the web may name it `document2.xml`. */
function mainPart(contentTypes: string) {
  let name = '';
  const sax = parser();
  sax.on('opentag', (tag) => {
    if (
      tag.local === 'Override' &&
      tag.attributes['ContentType']?.value ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    )
      name ||= tag.attributes['PartName']?.value.replace(/^\//, '') ?? '';
  });
  sax.write(contentTypes).close();
  return name;
}

const WORD = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
const COMPATIBILITY = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const INLINE: Record<string, string> = {
  tab: ' ',
  ptab: ' ',
  br: ' ',
  cr: ' ',
  noBreakHyphen: '-',
};
function wordText(source: string) {
  const sax = parser();
  const lines: string[] = [];
  let doc = false,
    body = false,
    inText = false,
    depth = 0,
    block = '',
    hidden = 0;
  // A text box stands inside a paragraph and has paragraphs of its own.
  const around: string[] = [];
  const tables: { columns: string[]; content: string[] }[] = [];
  const writeLine = (line: string) => {
    const table = tables.at(-1);
    if (table) table.content.push(line);
    else lines.push(line);
  };
  sax.on('opentag', (tag) => {
    if (++depth > 128) throw big();
    // The same text box once more, for programs older than Word 2010.
    if (tag.uri === COMPATIBILITY && tag.local === 'Fallback') hidden ||= depth;
    if (!WORD.has(tag.uri)) return;
    if (tag.local === 'document' && depth === 1) doc = true;
    if (tag.local === 'body' && doc) body = true;
    if (!body) return;
    if (hidden) return;
    if (tag.local === 'del' || tag.local === 'moveFrom') {
      hidden = depth;
      return;
    }
    if (tag.local === 't') inText = true;
    if (Object.hasOwn(INLINE, tag.local)) block += INLINE[tag.local];
    if (tag.local === 'txbxContent') {
      around.push(block);
      block = '';
    }
    if (tag.local === 'tr') tables.push({ columns: [], content: [] });
  });
  const add = (part: string) => {
    if (inText) block += part;
  };
  sax.on('text', add);
  sax.on('cdata', add);
  sax.on('closetag', (tag) => {
    if (hidden) {
      if (depth-- === hidden) hidden = 0;
      return;
    }
    depth--;
    if (!body || !WORD.has(tag.uri)) return;
    switch (tag.local) {
      case 't':
        inText = false;
        break;
      case 'body':
        body = false;
        break;
      case 'p':
        if (block.trim()) writeLine(block.trim());
        block = '';
        break;
      case 'txbxContent':
        block = around.pop() ?? '';
        break;
      case 'tc': {
        const table = tables.at(-1);
        if (table) {
          table.columns.push(table.content.join(' / '));
          table.content = [];
        }
        break;
      }
      case 'tr': {
        const row = tables.pop();
        if (row?.columns.some(Boolean))
          writeLine(row.columns.map((cell) => cell || '–').join(' · '));
        break;
      }
    }
  });
  sax.write(source).close();
  if (!doc) throw bad();
  return lines.join('\n');
}

async function docx(bytes: Buffer) {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
  try {
    let total = 0,
      count = 0;
    const parts = new Map<string, FileEntry>();
    for await (const entry of reader.getEntriesGenerator()) {
      total += entry.uncompressedSize;
      if (++count > 512 || total > 64 * 1024 * 1024) throw big();
      if (entry.encrypted || entry.filename.toLowerCase().endsWith('vbaproject.bin')) throw bad();
      if (entry.directory) continue;
      if (parts.has(entry.filename)) throw bad();
      parts.set(entry.filename, entry);
    }
    const types = parts.get('[Content_Types].xml');
    const main = types && parts.get(mainPart(await xml(types, 512 * 1024)));
    if (!main) throw bad();
    return wordText(await xml(main, maxXml));
  } catch (e) {
    if (e instanceof PayloadTooLargeException) throw e;
    throw bad();
  } finally {
    await reader.close();
  }
}

export async function extract(bytes: Buffer) {
  if (bytes.length > MAX_FILE) throw new PayloadTooLargeException('Vel ei fil på høgst 20 MB.');
  const format =
    bytes.subarray(0, 5).toString('latin1') === '%PDF-'
      ? 'pdf'
      : bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50
        ? 'docx'
        : null;
  if (!format) throw bad();
  const result =
    format === 'pdf'
      ? await readPdf(bytes, MAX_TEXT)
      : { text: await docx(bytes), ocr: [], unreadable: [] };
  const text = result.text
    .replace(/\r\n?|\f/g, '\n')
    .replaceAll(String.fromCharCode(0), '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (text.length > MAX_TEXT) throw big();
  if (!text)
    throw new BadRequestException(
      'Fann ikkje tekst i fila. Prøv ein tydelegare skann eller ei fil med tekst.',
    );
  return { format, text, ocr_pages: result.ocr, empty_pages: result.unreadable };
}

/** Stable UTF-16 offsets, the same units as selectionStart in the reader.
 * Suggestions are never marked automatically. */
export function passages(text: string) {
  let actions = false;
  const found: { start: number; end: number }[] = [];
  for (const match of text.matchAll(/[^\n]+/g)) {
    const line = match[0].trim();
    if (/^(?:prioriterte tiltak|tiltaksplan|tilrådde tiltak|anbefalte tiltak)\b/i.test(line)) {
      actions = true;
      continue;
    }
    const heading =
      /^(?:\d+(?:\.\d+)*[.)]?\s+\p{Lu}|samandrag\b|funn\b|konklusjon\b|tilrådingar\b|anbefalingar\b|vurdering\b)/u;
    const section =
      heading.test(line) || /^(Samandrag|Funn|Konklusjon|Tilrådingar|Vurdering)\b/.test(line);
    if (!section && !actions && !/^[-•–] /.test(line) && !line.includes(' · ')) continue;
    if (section && !/^\d/.test(line)) actions = false;
    if (
      line.length < 4 ||
      line.length > 2500 ||
      /^(?:tiltak|område|ansvarleg|frist|prioritet|nr\.?|funn|risiko) (?:· (?:tiltak|område|frist|ansvar|prioritet|funn|risiko|oppfølging|status|skildring)|frist|ansvar)/i.test(
        line,
      )
    )
      continue;
    const start = match.index + match[0].indexOf(line);
    let end = start + line.length;
    if (section && !actions && line.length < 100 && !line.includes(' · ')) {
      const next = text.slice(end, end + 1000).match(/^\n+([^\n]+)/);
      if (next) end += next[0].length;
    }
    found.push({ start, end });
    if (found.length === 60) break;
  }
  return found;
}
