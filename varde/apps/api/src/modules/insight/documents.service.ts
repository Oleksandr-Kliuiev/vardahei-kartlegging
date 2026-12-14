import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor } from './insight.service.js';
import { LEVELS } from './insight-input.js';
import { AREAS, type Area } from './report-input.js';
import { extract, MAX_FILE, passages } from './document-text.js';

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
  area: z.enum(AREAS as [Area, ...Area[]]),
});
const missing = () => new NotFoundException('Dokumentet finst ikkje hos denne kunden.');

function safeName(raw: string, format: string) {
  let name = '';
  try {
    name = decodeURIComponent(raw).normalize('NFC').trim();
  } catch {
    /* Invalid header */
  }
  if (!name || name.length > 220 || /[\\/\p{Cc}\p{Cf}]/u.test(name))
    throw new BadRequestException('Vel eit kortare filnamn utan spesialteikn.');
  const base = name.replace(/\.(?:pdf|docx)$/i, '').trim();
  return (base || 'Dokument') + '.' + format;
}
const target = (id: string) => 'document:' + id;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly events: EventsService,
  ) {}
  private active = 0;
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
      data: { who: actor.audit, what: 'insight.document.read', target: target(id) },
    });
    return { ...doc, suggestions: passages(doc.text) };
  }
  async upload(client: string, raw: string, body: unknown, actor: Actor) {
    await this.client(client);
    if (this.active >= 2)
      throw new ServiceUnavailableException('To dokument blir lesne. Prøv igjen om litt.');
    this.active++;
    try {
      if (!body || typeof body !== 'object' || !(Symbol.asyncIterator in body))
        throw new BadRequestException('Vel ei PDF- eller DOCX-fil.');
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const part of body as AsyncIterable<Buffer>) {
        size += part.length;
        if (size > MAX_FILE) throw new PayloadTooLargeException('Vel ei fil på høgst 20 MB.');
        chunks.push(part);
      }
      const bytes = Buffer.concat(chunks);
      const digest = createHash('sha256').update(bytes).digest('hex');
      const { format, text, ocr_pages, empty_pages } = await extract(bytes);
      const name = safeName(raw, format);
      const doc = await this.db.$transaction(async (tx) => {
        await lockDocuments(tx, client);
        const result = await tx.clientDocument.create({
          data: {
            client_id: client,
            name,
            format,
            bytes,
            size,
            digest,
            text,
            ocr_pages,
            empty_pages,
            created_by: actor.name,
          },
          select: fields,
        });
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'insight.document.add',
            target: target(result.id),
            details: { client, format, size },
          },
        });
        return result;
      });
      this.events.changed('innsikt');
      return doc;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException('Kunden har dette dokumentet frå før.');
      throw e;
    } finally {
      this.active--;
    }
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
          'Dokumentet har endra seg. Last sida på nytt og sjå gjennom høgdepunkta.',
        );
      await tx.deletionRequest.create({
        data: {
          requested_by: actor.audit,
          scope: 'client',
          scope_ref: { scope: 'client', client, documents: [id] },
          reason: 'Dokument sletta frå rapportbanken',
        },
      });
      await tx.clientDocument.delete({ where: { id, client_id: client } });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.document.delete',
          target: target(id),
          details: { client, highlights: expected },
        },
      });
    });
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
