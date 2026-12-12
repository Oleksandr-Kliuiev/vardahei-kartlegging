// Real guard, Fastify stream, PostgreSQL, report and retention ledger.
import { afterAll, beforeAll, it, expect } from 'vitest';
import {
  TextWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js';
import { lockDocuments } from '../../src/modules/insight/documents.service.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { handoverDocuments } from '../../src/modules/insight/documents-retention.js';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { MAX_FILE } from '../../src/modules/insight/document-text.js';
import { mixedPdf } from './scanned-pdf.js';
import { pdf, word } from './document-files.js';
import type { ReportView } from './report-support.js';

let t: SeminarApp, a: string, b: string;
const docs = (id: string) => '/api/admin/clients/' + id + '/documents';
const upload = (client: string, file: Buffer, headers: Record<string, string> = {}) =>
  t.call('POST', docs(client), file, {
    'content-type': 'application/vnd.varde.document',
    'x-varde-name': encodeURIComponent('Årsplan.pdf'),
    ...headers,
  });

beforeAll(async () => {
  t = await seminarApp();
  const clients = await makeClients(t);
  a = clients[0]!.id;
  b = clients[1]!.id;
});
afterAll(async () => {
  const scope = { client_id: { in: [a, b] } };
  await t.prisma.clientReport.deleteMany({ where: scope });
  await t.prisma.clientDocument.deleteMany({ where: scope });
  await t.close();
});

it('serializes document changes without blocking an interview’s foreign key', async () => {
  await t.prisma.$transaction(async (tx) => {
    await lockDocuments(tx, a);
    const foreign = await t.prisma.$queryRaw<
      { id: string }[]
    >`SELECT id FROM client WHERE id=${a}::uuid FOR KEY SHARE NOWAIT`;
    expect(foreign).toEqual([{ id: a }]);
    await expect(
      t.prisma.$queryRaw`SELECT id FROM client WHERE id=${a}::uuid FOR NO KEY UPDATE NOWAIT`,
    ).rejects.toMatchObject({ meta: { code: '55P03' } });
  });
});

it('checks the session, origin, stream length, name and actual file type', async () => {
  expect((await upload(a, pdf(), { cookie: '' })).statusCode).toBe(401);
  expect((await upload(a, pdf(), { origin: 'https://other.test' })).statusCode).toBe(403);
  expect((await upload(a, Buffer.alloc(MAX_FILE + 1))).statusCode).toBe(413);
  expect((await upload(a, Buffer.from('tekst'))).statusCode).toBe(400);
  expect((await upload(a, pdf(), { 'x-varde-name': '..%2Ftest.pdf' })).statusCode).toBe(400);
  expect((await t.call('GET', docs(a))).json()).toEqual([]);
});

it('stores OCR page references with the source and never copies recognised text into audit', async () => {
  const res = await upload(a, mixedPdf());
  expect(res.statusCode).toBe(201);
  const file = res.json<{ id: string }>();
  expect(file).toMatchObject({ ocr_pages: [2], empty_pages: [] });
  expect(file).not.toHaveProperty('text');
  const url = docs(a) + '/' + file.id;
  const read = await t.call('GET', url);
  expect(read.json()).toMatchObject({ ocr_pages: [2] });
  expect(read.json<{ text: string }>().text).toMatch(/Kontroll av kopi/i);
  expect((await t.call('GET', docs(b) + '/' + file.id)).statusCode).toBe(404);
  expect((await t.call('DELETE', url)).statusCode).toBe(200);
  expect((await t.call('GET', url)).statusCode).toBe(404);
  const audit = await t.prisma.auditLog.findMany({ where: { target: 'document:' + file.id } });
  expect(JSON.stringify(audit)).not.toMatch(/Kontroll av kopi/i);
});

it('keeps originals per client, resolves only valid offsets, and excludes internal text from the sheet and audit', async () => {
  const bytes = await word();
  const res = await upload(a, bytes);
  expect(res.statusCode, res.body).toBe(201);
  const created = res.json<{ id: string }>();
  expect(created).toMatchObject({ name: 'Årsplan.docx', format: 'docx', size: bytes.length });
  expect(created).not.toHaveProperty('text');
  expect(created).not.toHaveProperty('bytes');
  expect((await t.call('GET', '/api/admin/clients/' + a + '/ties')).json()).toMatchObject({
    documents: 1,
  });
  expect((await t.call('DELETE', '/api/admin/clients/' + a)).statusCode).toBe(409);
  expect((await upload(a, bytes)).statusCode).toBe(409);
  expect((await upload(b, bytes)).statusCode).toBe(201);
  const url = docs(a) + '/' + created.id,
    other = docs(b) + '/' + created.id;
  const view = (await t.call('GET', url)).json<{
    suggestions: { start: number; end: number }[];
    text: string;
  }>();
  expect(view.text).toContain('Intern prøve');
  const mark = { ...view.suggestions[0], level: 'bor', area: 'backup' };
  expect((await t.call('GET', other)).statusCode).toBe(404);
  expect((await t.call('POST', other + '/highlights', mark)).statusCode).toBe(404);
  expect((await t.call('DELETE', other)).statusCode).toBe(404);
  for (const patch of [
    { end: 9999 },
    { start: -1 },
    { end: view.text.indexOf('🔐') + 1 },
    { area: 'unknown' },
    { excerpt: 'forged' },
  ]) {
    expect((await t.call('POST', url + '/highlights', { ...mark, ...patch })).statusCode).toBe(400);
  }
  for (const fresh of [true, false]) {
    const response = await t.call('POST', url + '/highlights', mark);
    expect(response.json()).toMatchObject({ created: fresh, level: 'bor' });
  }
  const report = '/api/admin/clients/' + a + '/report';
  const output = await t.call('GET', report);
  expect(output.statusCode, output.body).toBe(200);
  const { items, sheet } = output.json<ReportView>();
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    kind: 'document',
    area: 'backup',
    status: 'tom',
    excerpt: 'Samandrag\nIntern prøve 🔐 & kontroll',
  });
  expect(JSON.stringify(sheet)).not.toMatch(/Årsplan|Intern prøve/);
  const audit = await t.prisma.auditLog.findMany({ where: { target: 'document:' + created.id } });
  expect(audit.length).toBeGreaterThanOrEqual(2);
  expect(JSON.stringify(audit)).not.toMatch(/Årsplan|Intern prøve/);
  expect((await t.call('DELETE', url)).statusCode).toBe(409);
  const saved = await t.prisma.clientDocument.findUniqueOrThrow({ where: { id: created.id } });
  const deleted = await t.call('DELETE', url + '?highlights=1');
  expect(deleted.statusCode, deleted.body).toBe(200);
  expect((await t.call('GET', report)).json<ReportView>().items).toHaveLength(0);
  await t.prisma.clientDocument.create({ data: saved });
  await t.app.get(DeletionLedger).apply();
  expect((await t.call('GET', docs(a))).json()).toEqual([]);
  expect((await t.call('GET', docs(b))).json()).toHaveLength(1);
});

it('hands over an original and text and erases both on client forget, including after restore', async () => {
  const data = pdf();
  const { id } = (await upload(a, data)).json<{ id: string }>();
  const marked = await t.call('POST', docs(a) + '/' + id + '/highlights', {
    start: 0,
    end: 8,
    level: 'ok',
    area: 'anna',
  });
  expect(marked.statusCode, marked.body).toBe(201);
  const zip = new ZipWriter(new Uint8ArrayWriter());
  await handoverDocuments(t.prisma, a, zip);
  const reader = new ZipReader(new Uint8ArrayReader(await zip.close()));
  const entries = await reader.getEntries();
  expect(entries.map((e) => e.filename)).toEqual([
    'dokument/' + id + '.pdf',
    'dokument/' + id + '.txt',
    'dokument.csv',
  ]);
  const [file, plain] = entries;
  if (!file || file.directory || !plain || plain.directory)
    throw new Error('Missing original or text');
  expect(Buffer.from(await file.getData(new Uint8ArrayWriter()))).toEqual(data);
  expect(await plain.getData(new TextWriter())).toEqual('Kontroll av kopi');
  await reader.close();
  const saved = await t.prisma.clientDocument.findUniqueOrThrow({ where: { id } });
  for (const dry_run of [true, false]) {
    const response = await t.call('POST', '/api/admin/retention/forget', {
      scope: { scope: 'client', client: a },
      reason: 'Sletting av prøvedokument',
      dry_run,
    });
    expect(response.json()).toMatchObject({ documents: 1, highlights: 1, total: 2 });
    expect(await t.prisma.clientDocument.count({ where: { id } })).toBe(dry_run ? 1 : 0);
    expect(await t.prisma.clientHighlight.count({ where: { document_id: id } })).toBe(
      dry_run ? 1 : 0,
    );
  }
  await t.prisma.clientDocument.create({ data: saved });
  await t.app.get(DeletionLedger).apply();
  expect(await t.prisma.clientDocument.count({ where: { id } })).toBe(0);
});
