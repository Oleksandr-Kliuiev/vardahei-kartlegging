import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
  PayloadTooLargeException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { requestLedgerExport } from '../retention/ledger-signal.js';
import { type Actor } from './insight.service.js';
import { LEVELS } from './insight-input.js';
import { areaField } from './report-input.js';
import { extract, MAX_FILE, passages } from './document-text.js';
import { dropFindings } from './report-doc-tidy.js';

const fields = {
  id: true,
  name: true,
  format: true,
  ocr_pages: true,
  empty_pages: true,
  size: true,
  created_at: true,
  created_by: true,
  _count: { select: { highlights: true } },
} as const;
const selection = z.strictObject({
  start: z.number().int().min(0),
  end: z.number().int().positive(),
  level: z.enum(LEVELS),
  area: areaField,
});
const missing = () => new NotFoundException('Dokumentet finst ikkje hos denne kunden.');
const tooLarge = () => new PayloadTooLargeException('Vel ei fil på høgst 20 MB.');
const known = () => new ConflictException('Kunden har dette dokumentet frå før.');

/** Prisma carries bytes as base64 in JSON, in several copies: a whole file of 20 MB took 350 of the
 * container's 512 MB, and two at once killed the app (14.12). So files go in and out by pieces. */
export const PIECE = 4 * 1024 * 1024;

/** Uploads on their way. An erasure takes them too: a file that was still being read when the client
 * was erased would otherwise be stored right after it. */
interface Upload {
  client: string;
  erased: boolean;
}
const uploads = new Set<Upload>();
export function eraseUploads(client: string) {
  for (const upload of uploads) if (upload.client === client) upload.erased = true;
}

/** The body of an upload. One that has stopped gives its place back after half a minute. */
export async function receive(body: unknown) {
  if (!(body instanceof Readable)) throw new BadRequestException('Vel ei PDF- eller DOCX-fil.');
  const chunks: Buffer[] = [];
  let size = 0;
  const idle = setTimeout(
    () => body.destroy(new RequestTimeoutException('Opplastinga stoppa. Prøv igjen.')),
    30_000,
  );
  try {
    for await (const part of body as AsyncIterable<Buffer>) {
      idle.refresh();
      size += part.length;
      if (size > NAME_LINE + MAX_FILE) throw tooLarge();
      chunks.push(part);
    }
  } finally {
    clearTimeout(idle);
  }
  return Buffer.concat(chunks);
}

/** An upload is one line of JSON with the file's name, then the file. File names hold people's names,
 * and a header ends up in the error log of the proxy when the app is away (14.12). */
const NAME_LINE = 2048;
function unpack(sent: Buffer<ArrayBuffer>) {
  const end = sent.subarray(0, NAME_LINE).indexOf('\n');
  try {
    const line = JSON.parse(sent.toString('utf8', 0, Math.max(end, 0))) as { name?: unknown };
    if (typeof line.name === 'string') return { raw: line.name, bytes: sent.subarray(end + 1) };
  } catch {
    /* A page from before this change sends the file alone. */
  }
  throw new BadRequestException('Last inn sida på nytt, og prøv igjen.');
}

function safeName(raw: string) {
  const name = raw.normalize('NFC').trim();
  if (!name || name.length > 220 || /[\\/\p{Cc}\p{Cf}]/u.test(name))
    throw new BadRequestException('Vel eit kortare filnamn utan spesialteikn.');
  return name.replace(/\.(?:pdf|docx)$/i, '').trim() || 'Dokument';
}
// The journal names the client, as for every other entry of «Innsikt»; the document is in `details`.
const target = (client: string) => 'client:' + client;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly events: EventsService,
  ) {}
  private active = 0;
  private turn: Promise<unknown> = Promise.resolve();
  private async client(client: string) {
    const c = await this.db.client.findFirst({
      where: { id: client, kind: 'client' },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Kunden finst ikkje.');
  }
  async list(client: string) {
    await this.client(client);
    return this.db.clientDocument.findMany({
      where: { client_id: client },
      select: fields,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
  }
  async read(client: string, id: string, actor: Actor) {
    const doc = await this.db.clientDocument.findFirst({
      where: { id, client_id: client },
      select: { ...fields, text: true },
    });
    if (!doc) throw missing();
    await this.db.auditLog.create({
      data: {
        who: actor.audit,
        what: 'insight.document.read',
        target: target(client),
        details: { document: id },
      },
    });
    return { ...doc, suggestions: passages(doc.text) };
  }
  async upload(client: string, body: unknown, actor: Actor) {
    await this.client(client);
    if (this.active >= 2)
      throw new ServiceUnavailableException('To dokument blir lesne. Prøv igjen om litt.');
    const upload: Upload = { client, erased: false };
    uploads.add(upload);
    this.active++;
    try {
      const { raw, bytes } = unpack(await receive(body));
      const name = safeName(raw);
      // One file at a time: its copies and the reading tools share the memory of the container.
      const mine = this.turn.then(() => this.store(upload, name, bytes, actor));
      this.turn = mine.catch(() => undefined);
      return await mine;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw known();
      throw e;
    } finally {
      this.active--;
      uploads.delete(upload);
    }
  }
  private async store(upload: Upload, name: string, bytes: Buffer<ArrayBuffer>, actor: Actor) {
    const { client } = upload;
    const digest = createHash('sha256').update(bytes).digest('hex');
    // Told before a scan is read for a minute; the unique index still decides.
    if (await this.db.clientDocument.count({ where: { client_id: client, digest } })) throw known();
    const { format, text, ocr_pages, empty_pages } = await extract(bytes);
    const doc = await this.db.$transaction(
      async (tx) => {
        await lockDocuments(tx, client);
        if (upload.erased)
          throw new ConflictException(
            'Dataa om kunden vart sletta medan fila vart lesen. Fila er ikkje lagra.',
          );
        const { id } = await tx.clientDocument.create({
          data: {
            client_id: client,
            name: name + '.' + format,
            format,
            bytes: bytes.subarray(0, PIECE),
            size: Math.min(PIECE, bytes.length),
            digest,
            text,
            ocr_pages,
            empty_pages,
            created_by: actor.name,
          },
          select: { id: true },
        });
        for (let at = PIECE; at < bytes.length; at += PIECE) {
          const part = bytes.subarray(at, at + PIECE);
          await tx.$executeRaw`UPDATE client_document SET bytes = bytes || ${part}, size = size + ${part.length} WHERE id = ${id}::uuid`;
        }
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'insight.document.add',
            target: target(client),
            details: { document: id, format, size: bytes.length },
          },
        });
        return tx.clientDocument.findUniqueOrThrow({ where: { id }, select: fields });
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
    this.events.changed('innsikt');
    return doc;
  }
  async mark(client: string, id: string, body: unknown, actor: Actor) {
    const parsed = selection.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Vel eit utdrag, eit område og eit nivå.');
    const { start, end, area, level } = parsed.data;
    const marked = await this.db.$transaction(async (tx) => {
      await lockDocuments(tx, client);
      const doc = await tx.clientDocument.findFirst({
        where: { id, client_id: client },
        select: { text: true },
      });
      if (!doc) throw missing();
      const passage = doc.text.slice(start, end);
      if (
        end <= start ||
        end > doc.text.length ||
        end - start > 2500 ||
        !passage.trim() ||
        /[\ud800-\udfff]/u.test(passage)
      )
        throw new BadRequestException('Merk mellom 1 og 2 500 teikn i dokumentet.');
      const key = { client_id: client, kind: 'document', source: id + ':' + start + ':' + end };
      const old = await tx.clientHighlight.findUnique({
        where: { client_id_kind_source: key },
        select: { id: true, level: true },
      });
      if (old) return { ...old, created: false };
      const ref = { document: id, start, end, area };
      const made = await tx.clientHighlight.create({
        data: { ...key, document_id: id, ref, level, created_by: actor.name },
        select: { id: true, level: true },
      });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.highlight.create',
          target: 'client:' + client,
          details: { kind: 'document', highlight: made.id, document: id, level },
        },
      });
      return { ...made, created: true };
    });
    if (marked.created) this.events.changed('innsikt');
    return marked;
  }
  async remove(client: string, id: string, expected: number, actor: Actor) {
    await this.db.$transaction(async (tx) => {
      await lockDocuments(tx, client);
      const doc = await tx.clientDocument.findFirst({
        where: { id, client_id: client },
        select: { _count: { select: { highlights: true } } },
      });
      if (!doc) throw missing();
      if (expected !== doc._count.highlights)
        throw new ConflictException(
          'Dokumentet har endra seg. Last sida på nytt og sjå gjennom funna.',
        );
      await tx.deletionRequest.create({
        data: {
          requested_by: actor.audit,
          scope: 'client',
          scope_ref: { scope: 'client', client, documents: [id] },
          reason: 'Dokument sletta frå rapportbanken',
        },
      });
      await dropFindings(tx, [client], () =>
        tx.clientDocument.delete({ where: { id, client_id: client } }),
      );
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.document.delete',
          target: target(client),
          details: { document: id, highlights: expected },
        },
      });
    });
    await requestLedgerExport();
    this.events.changed('innsikt');
    return { id };
  }
}

export async function lockDocuments(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  client: string,
) {
  // Serialize writes to this client’s bank and full erasure, but allow the KEY SHARE
  // acquired by a concurrent conversation move when it creates a replacement place.
  // FOR UPDATE would wait on the conversation row while blocking that foreign key.
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM client WHERE id = ${client}::uuid FOR NO KEY UPDATE`;
  if (!rows.length) throw new NotFoundException('Kunden finst ikkje.');
}
