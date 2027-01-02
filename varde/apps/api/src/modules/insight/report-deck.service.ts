// The presentations of a client (2.47): slides somebody makes from a template and edits. The whole of it is saved at a
// time, against the revision the screen had: another one is there now, 409 with it, and the editor puts the two
// together slide by slide. The numbers are those of the day they were fetched: a presentation that was held in January
// says what it said then. Pictures are those of the client's report. AuditLog has ids and counts.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ClientDeck, Prisma } from '@prisma/client';
import { type DocNode, withKeys } from '@varde/schema/report-doc';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor } from './insight.service.js';
import { cleanDoc, picturesOf } from './report-doc-clean.js';
import { tidyImages } from './report-doc-tidy.js';
import { ReportStore, type Tx } from './report-store.js';

const title = z.string().trim().min(1).max(160);
export const CreateDeck = z.strictObject({ title, doc: z.unknown() });
export const SaveDeck = z.strictObject({
  rev: z.number().int().min(0),
  title: title.optional(),
  doc: z.unknown().optional(),
});

const GONE = 'Presentasjonen finst ikkje lenger.';
const MANY = 60;
const slidesOf = (d: Pick<ClientDeck, 'doc'>) => (d.doc as unknown as DocNode).content ?? [];
const clean = (doc: unknown) =>
  withKeys(cleanDoc(doc, { slides: true }), () => `s/${randomUUID().slice(0, 13)}`);
const json = (doc: DocNode) => doc as unknown as Prisma.InputJsonValue;

@Injectable()
export class ReportDecks {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
    private readonly events: EventsService,
  ) {}

  private view(d: ClientDeck) {
    return {
      id: d.id,
      title: d.title,
      doc: d.doc as unknown as DocNode,
      rev: d.rev,
      updated_at: d.updated_at,
      updated_by: d.updated_by,
    };
  }

  /** With the first slide of each, for a small picture of it. */
  async list(id: string) {
    const client = await this.store.client(id);
    const rows = await this.prisma.clientDeck.findMany({
      where: { client_id: client.id },
      orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
    });
    return {
      client: { id: client.id, name: client.name },
      decks: rows.map((d) => ({
        ...this.view(d),
        doc: { type: 'doc', content: slidesOf(d).slice(0, 1) },
        slides: slidesOf(d).length,
      })),
    };
  }

  async get(id: string, deck: string) {
    const client = await this.store.client(id);
    const row = await this.prisma.clientDeck.findFirst({
      where: { id: deck, client_id: client.id },
    });
    if (!row) throw new NotFoundException(GONE);
    return { client: { id: client.id, name: client.name }, ...this.view(row) };
  }

  /** Every picture shown is one of this client, and those nobody shows any more go in a week. */
  private async pictures(tx: Tx, client: string, doc: DocNode) {
    const ids = picturesOf(doc);
    if (!ids.length) return;
    const there = await tx.clientReportImage.count({
      where: { id: { in: ids }, report: { client_id: client } },
    });
    if (there !== ids.length)
      throw new ConflictException(
        'Eit bilete finst ikkje lenger. Ta det ut, eller set det inn på nytt.',
      );
  }
  private async tidy(tx: Tx, client: string) {
    const report = await tx.clientReport.findUnique({
      where: { client_id: client },
      select: { id: true },
    });
    if (report) await tidyImages(tx, report.id);
  }
  private log(tx: Tx, actor: Actor, what: string, client: string, deck: string, slides: number) {
    return tx.auditLog.create({
      data: { who: actor.audit, what, target: `client:${client}`, details: { deck, slides } },
    });
  }

  async create(id: string, input: z.infer<typeof CreateDeck>, actor: Actor) {
    const client = await this.store.client(id);
    const doc = clean(input.doc);
    const row = await this.prisma.$transaction(async (tx) => {
      if ((await tx.clientDeck.count({ where: { client_id: client.id } })) >= MANY)
        throw new ConflictException('Kunden har så mange presentasjonar det er plass til.');
      await this.pictures(tx, client.id, doc);
      const made = await tx.clientDeck.create({
        data: {
          ...{ client_id: client.id, title: input.title, doc: json(doc) },
          ...{ created_by: actor.name, updated_by: actor.name },
        },
      });
      await this.tidy(tx, client.id);
      await this.log(
        tx,
        actor,
        'insight.deck.create',
        client.id,
        made.id,
        doc.content?.length ?? 0,
      );
      return made;
    });
    this.events.changed('innsikt');
    return this.view(row);
  }

  async save(id: string, deck: string, input: z.infer<typeof SaveDeck>, actor: Actor) {
    const client = await this.store.client(id);
    const doc = input.doc === undefined ? null : clean(input.doc);
    const row = await this.prisma.$transaction(async (tx) => {
      const now = await this.lock(tx, client.id, deck);
      if (now.rev !== input.rev)
        throw new ConflictException({
          statusCode: 409,
          message: `${now.updated_by} har endra presentasjonen på ein annan skjerm.`,
          deck: this.view(now),
        });
      if (doc) await this.pictures(tx, client.id, doc);
      const saved = await tx.clientDeck.update({
        where: { id: deck },
        data: {
          ...(input.title === undefined ? {} : { title: input.title }),
          ...(doc ? { doc: json(doc) } : {}),
          ...{ rev: { increment: 1 }, updated_by: actor.name, updated_at: new Date() },
        },
      });
      if (doc) await this.tidy(tx, client.id);
      return saved;
    });
    this.events.changed('innsikt');
    return this.view(row);
  }

  async remove(id: string, deck: string, actor: Actor) {
    const client = await this.store.client(id);
    await this.prisma.$transaction(async (tx) => {
      const now = await this.lock(tx, client.id, deck);
      await tx.clientDeck.delete({ where: { id: deck } });
      await this.tidy(tx, client.id);
      await this.log(tx, actor, 'insight.deck.delete', client.id, deck, slidesOf(now).length);
    });
    this.events.changed('innsikt');
    return { ok: true };
  }

  private async lock(tx: Tx, client: string, deck: string) {
    await tx.$queryRaw`SELECT id FROM client_deck WHERE id = ${deck}::uuid FOR UPDATE`;
    const row = await tx.clientDeck.findFirst({ where: { id: deck, client_id: client } });
    if (!row) throw new NotFoundException(GONE);
    return row;
  }
}
