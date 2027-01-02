// The library of templates (2.46): those that come with Varde and Vardahei's own. A template is used by copying it, so
// nothing here changes a report or a presentation that exists. Saved against the version the screen had.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ReportTemplate } from '@prisma/client';
import { type DocNode } from '@varde/schema/report-doc';
import { MAL_SLAG, type MalSlag } from '@varde/schema/report-mal';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Actor } from './insight.service.js';
import { cleanDoc } from './report-doc-clean.js';
import { STANDARD } from './report-templates.js';

const name = z.string().trim().min(1).max(120);
const about = z.string().trim().max(300);
export const CreateTemplate = z.strictObject({
  kind: z.enum(MAL_SLAG),
  name,
  about: about.default(''),
  doc: z.unknown(),
});
export const SaveTemplate = z.strictObject({
  version: z.iso.datetime(),
  name: name.optional(),
  about: about.optional(),
  doc: z.unknown().optional(),
});
export const TemplateVersion = z.strictObject({ version: z.iso.datetime() });

const GONE = 'Malen finst ikkje lenger.';
const TAKEN = 'Det finst alt ein mal med dette namnet.';
const view = (t: ReportTemplate) => ({
  id: t.id,
  kind: t.kind as MalSlag,
  name: t.name,
  about: t.about,
  doc: t.doc as unknown as DocNode,
  standard: false,
  updated_by: t.updated_by as string | null,
  updated_at: t.updated_at.toISOString() as string | null,
});
const clean = (doc: unknown, kind: string) =>
  cleanDoc(doc, { mal: true, slides: kind === 'presentasjon' }) as unknown as Prisma.InputJsonValue;

@Injectable()
export class ReportLibrary {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  async list() {
    const own = await this.prisma.reportTemplate.findMany({ orderBy: { name: 'asc' } });
    return {
      templates: [
        ...own.map(view),
        ...STANDARD.map(({ key, ...t }) => ({
          ...t,
          id: key,
          standard: true,
          updated_by: null,
          updated_at: null,
        })),
      ],
    };
  }

  private async write(
    what: string,
    actor: Actor,
    work: (tx: Prisma.TransactionClient) => Promise<ReportTemplate>,
  ) {
    const row = await this.prisma
      .$transaction(async (tx) => {
        const made = await work(tx);
        await tx.auditLog.create({
          data: { who: actor.audit, what, target: `report_template:${made.id}` },
        });
        return made;
      })
      .catch((e: unknown) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new ConflictException(TAKEN);
        throw e;
      });
    this.events.changed('innsikt');
    return view(row);
  }

  create({ doc, ...input }: z.infer<typeof CreateTemplate>, actor: Actor) {
    const given = clean(doc, input.kind);
    return this.write('report.template.create', actor, (tx) =>
      tx.reportTemplate.create({
        data: { ...input, doc: given, created_by: actor.name, updated_by: actor.name },
      }),
    );
  }

  private async row(tx: Prisma.TransactionClient, id: string, version: string) {
    await tx.$queryRaw`SELECT id FROM report_template WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.reportTemplate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(GONE);
    if (row.updated_at.toISOString() !== version)
      throw new ConflictException(
        `${row.updated_by} har endra malen sidan du opna han. Last sida på nytt.`,
      );
    return row;
  }

  save(id: string, { version, doc, ...fields }: z.infer<typeof SaveTemplate>, actor: Actor) {
    return this.write('report.template.save', actor, async (tx) => {
      const row = await this.row(tx, id, version);
      return tx.reportTemplate.update({
        where: { id },
        data: {
          ...(fields.name === undefined ? {} : { name: fields.name }),
          ...(fields.about === undefined ? {} : { about: fields.about }),
          ...(doc === undefined ? {} : { doc: clean(doc, row.kind) }),
          updated_by: actor.name,
          // Two saves within a millisecond are two versions.
          updated_at: new Date(Math.max(Date.now(), row.updated_at.getTime() + 1)),
        },
      });
    });
  }

  async remove(id: string, version: string, actor: Actor) {
    await this.write('report.template.delete', actor, async (tx) => {
      await this.row(tx, id, version);
      return tx.reportTemplate.delete({ where: { id } });
    });
    return { ok: true };
  }
}
