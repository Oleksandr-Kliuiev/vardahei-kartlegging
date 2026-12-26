// The lists of control points Vardahei keeps to start a review from (2.30): as many as there is use for, each
// one a text to edit. A review takes a copy, so nothing here changes a review that exists.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import type { Actor } from '../insight/insight.service.js';
import { listText, parseList, SUGGESTED } from './tech-checks.js';
import { after, type SaveList, stale } from './tech-input.js';

const TAKEN = 'Det finst alt ei liste med dette namnet.';

@Injectable()
export class CheckLists {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  async list() {
    const rows = await this.prisma.checkList.findMany({ orderBy: { name: 'asc' } });
    return {
      suggested: SUGGESTED,
      lists: rows.map((r) => ({
        id: r.id,
        name: r.name,
        content: r.content,
        points: parseList(r.content).length,
        updated_by: r.updated_by,
        version: r.updated_at.toISOString(),
      })),
    };
  }

  /** The points of a list, for the review that starts from it. */
  async content(id: string): Promise<string> {
    const row = await this.prisma.checkList.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Sjekklista finst ikkje lenger.');
    return row.content;
  }

  private async write<T>(
    what: string,
    actor: Actor,
    work: (tx: Prisma.TransactionClient) => Promise<{ id: string } & T>,
  ) {
    const out = await this.prisma
      .$transaction(async (tx) => {
        const row = await work(tx);
        await tx.auditLog.create({
          data: { who: actor.audit, what, target: `check_list:${row.id}` },
        });
        return row;
      })
      .catch((e: unknown) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new ConflictException(TAKEN);
        throw e;
      });
    this.events.changed('innsikt');
    return out;
  }

  create(input: Omit<SaveList, 'version'>, actor: Actor) {
    return this.write('tech.list.create', actor, (tx) =>
      tx.checkList.create({
        data: {
          name: input.name,
          content: listText(parseList(input.content)),
          created_by: actor.name,
          updated_by: actor.name,
          updated_at: new Date(),
        },
        select: { id: true },
      }),
    );
  }

  private async row(tx: Prisma.TransactionClient, id: string, version: string) {
    await tx.$queryRaw`SELECT id FROM check_list WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.checkList.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Sjekklista finst ikkje lenger.');
    if (row.updated_at.toISOString() !== version) throw stale(row.updated_by);
  }

  save(id: string, input: SaveList, actor: Actor) {
    return this.write('tech.list.save', actor, async (tx) => {
      await this.row(tx, id, input.version);
      const at = after(input.version);
      await tx.checkList.update({
        where: { id },
        data: {
          name: input.name,
          content: listText(parseList(input.content)),
          updated_at: at,
          updated_by: actor.name,
        },
      });
      return { id, version: at.toISOString() };
    });
  }

  remove(id: string, version: string, actor: Actor) {
    return this.write('tech.list.delete', actor, async (tx) => {
      await this.row(tx, id, version);
      await tx.checkList.delete({ where: { id } });
      return { id };
    });
  }
}
