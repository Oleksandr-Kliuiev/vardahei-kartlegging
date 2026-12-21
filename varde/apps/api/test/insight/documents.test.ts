import { previewId } from '../support/forget.js';
// Real guard, Fastify stream, PostgreSQL, report and retention ledger.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, it, expect } from 'vitest';
import {
  TextWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js';
import {
  DocumentsService,
  lockDocuments,
  PIECE,
} from '../../src/modules/insight/documents.service.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { handoverDocuments } from '../../src/modules/insight/documents-retention.js';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { MAX_FILE } from '../../src/modules/insight/document-text.js';
import { mixedPdf, pdf, word } from './document-files.js';
import type { ReportView } from './report-support.js';

let t: SeminarApp, a: string, b: string;
const docs = (id: string) => '/api/admin/clients/' + id + '/documents';
const TYPE = { 'content-type': 'application/vnd.varde.document' };
const named = (name: string, file: Buffer) =>
  Buffer.concat([Buffer.from(JSON.stringify({ name }) + '\n'), file]);
const upload = (client: string, file: Buffer, headers: Record<string, string> = {}) =>
  t.call('POST', docs(client), named('Årsplan.pdf', file), { ...TYPE, ...headers });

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
  for (const name of ['../test.pdf', '', 'a'.repeat(221) + '.pdf', 'a\u0000.pdf'])
    expect((await t.call('POST', docs(a), named(name, pdf()), TYPE)).statusCode).toBe(400);
  // A page opened before the update sends the file alone, with the name in a header.
  const old = await t.call('POST', docs(a), pdf(), { ...TYPE, 'x-varde-name': 'plan.pdf' });
  expect(old.statusCode).toBe(400);
  expect(old.json()).toMatchObject({ message: 'Last inn sida på nytt, og prøv igjen.' });
  // The type of an upload means nothing on any other route.
  expect((await t.call('POST', '/api/admin/clients', pdf(), TYPE)).statusCode).toBe(415);
  expect((await t.call('GET', docs(a))).json()).toEqual([]);
});

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const journal = (client: string, document: string) =>
  t.prisma.auditLog.findMany({
    where: { target: 'client:' + client, details: { path: ['document'], equals: document } },
  });

it('stores large files whole, two at once, and says at once that a file is known', async () => {
  // Larger than two pieces and not a whole number of them. `%` starts a comment a PDF reader skips.
  const large = () => {
    const file = pdf('Stor fil ' + randomUUID().slice(0, 8));
    const fill = Buffer.from('%' + randomBytes(PIECE + 12_345).toString('hex') + '\n');
    return Buffer.concat([file.subarray(0, 9), fill, file.subarray(9)]);
  };
  const files = [large(), large()];
  const stored = await Promise.all(files.map((file) => upload(b, file)));
  for (const [i, res] of stored.entries()) {
    expect(res.statusCode, res.body).toBe(201);
    const { id, size } = res.json<{ id: string; size: number }>();
    expect(size).toBe(files[i]!.length);
    const { bytes } = await t.prisma.clientDocument.findUniqueOrThrow({ where: { id } });
    expect(sha(bytes)).toBe(sha(files[i]!));
    const zip = new ZipWriter(new Uint8ArrayWriter());
    await handoverDocuments(t.prisma, b, zip);
    const reader = new ZipReader(new Uint8ArrayReader(await zip.close()));
    const entry = (await reader.getEntries()).find((e) => e.filename === `dokument/${id}.pdf`);
    if (!entry || entry.directory) throw new Error('Missing original');
    expect(sha(await entry.getData(new Uint8ArrayWriter()))).toBe(sha(files[i]!));
    await reader.close();
  }
  const again = await upload(b, files[0]!);
  expect(again.statusCode).toBe(409);
  expect(again.json()).toMatchObject({ message: 'Kunden har dette dokumentet frå før.' });
});

it('does not store a file that was still being read when the client was erased', async () => {
  const body = new PassThrough();
  const sent = t.app
    .get(DocumentsService)
    .upload(a, body, { audit: 'test:late', name: 'Syntetisk admin' });
  const outcome = expect(sent).rejects.toMatchObject({ status: 409 });
  body.write('{"name":"sein.pdf"}\n');
  const input = { scope: { scope: 'client', client: a }, reason: 'Syntetisk' };
  const erased = await t.call('POST', '/api/admin/retention/forget', {
    ...input,
    dry_run: false,
    preview_id: await previewId(t.call, input),
  });
  expect(erased.json()).toMatchObject({ dry_run: false, total: 0 });
  body.end(pdf('Sein fil'));
  await outcome;
  expect(await t.prisma.clientDocument.count({ where: { client_id: a } })).toBe(0);
  expect((await upload(a, pdf('Ny fil'))).statusCode).toBe(201);
  await t.prisma.clientDocument.deleteMany({ where: { client_id: a } });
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
  const audit = await journal(a, file.id);
  // Added, read and deleted: each entry names the client, so the journal can say whose it was.
  expect(audit.map((x) => x.what).sort()).toEqual([
    'insight.document.add',
    'insight.document.delete',
    'insight.document.read',
  ]);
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
  const audit = await journal(a, created.id);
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
  expect((await t.call('GET', docs(b))).json()).toContainEqual(
    expect.objectContaining({ name: 'Årsplan.docx' }),
  );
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
  let preview_id: string | undefined;
  for (const dry_run of [true, false]) {
    const response = await t.call('POST', '/api/admin/retention/forget', {
      scope: { scope: 'client', client: a },
      reason: 'Sletting av prøvedokument',
      dry_run,
      preview_id,
    });
    if (dry_run) preview_id = response.json<{ preview_id: string }>().preview_id;
    expect(response.json()).toMatchObject({ documents: 1, highlights: 1, reports: 1, total: 3 });
    expect(await t.prisma.clientDocument.count({ where: { id } })).toBe(dry_run ? 1 : 0);
    expect(await t.prisma.clientHighlight.count({ where: { document_id: id } })).toBe(
      dry_run ? 1 : 0,
    );
  }
  await t.prisma.clientDocument.create({ data: saved });
  await t.app.get(DeletionLedger).apply();
  expect(await t.prisma.clientDocument.count({ where: { id } })).toBe(0);
});
