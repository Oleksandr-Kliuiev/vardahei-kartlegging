// «Rapport» on a finding (2.34, «Funn» on the client page): in the client report or not, whatever its source.
// On: its highlight is made when it has none, and its item is ticked. Off: a highlight nobody has written
// anything for goes; one with a text, one from a document (the chosen words are the highlight) or one the
// action plan was made from stays and is only taken out of the report, so nothing a person wrote is lost.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { MarkInput } from './insight-input.js';
import { type Actor, edits, InsightService } from './insight.service.js';
import type { OwnInput } from './report-input.js';
import { ReportDrafts } from './report-drafts.service.js';
import { again, GONE, ReportStore, whole } from './report-store.js';
import { stateOf, touched } from './report-doc.js';
import { dropFindings } from './report-doc-tidy.js';

export const ChoiceInput = z.union([
  z.strictObject({ on: z.boolean(), highlight: z.uuid() }),
  z.strictObject({ on: z.literal(true), mark: MarkInput }),
]);
export type ChoiceInput = z.infer<typeof ChoiceInput>;

@Injectable()
export class ReportChoice {
  constructor(
    private readonly prisma: PrismaService,
    private readonly insight: InsightService,
    private readonly store: ReportStore,
    private readonly drafts: ReportDrafts,
    private readonly events: EventsService,
  ) {}

  /** «Eige punkt»: what nobody has found with the portal, but the client should know. It is a finding like the others:
   * it counts, has a level and a due, and can go into the plan. */
  async own(id: string, { title, area }: z.infer<typeof OwnInput>, actor: Actor) {
    const client = await this.store.client(id);
    const { report } = await this.store.load(client);
    const made = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      const highlight = await tx.clientHighlight.create({
        data: {
          client_id: client.id,
          kind: 'manual',
          source: randomUUID(),
          ref: {},
          level: 'bor',
          created_by: actor.name,
        },
      });
      const item = await tx.clientReportItem.create({
        data: {
          report_id: report.id,
          highlight_id: highlight.id,
          due: 'tre',
          title,
          ...(area ? { area } : {}),
          updated_by: actor.name,
        },
      });
      await this.store.touch(tx, report.id, actor, true);
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.highlight.create',
          target: `client:${client.id}`,
          details: { highlight: highlight.id, kind: 'manual', level: 'bor' },
        },
      });
      return { item: item.id, highlight: highlight.id };
    });
    this.events.changed('innsikt');
    return made;
  }

  async choose(id: string, input: ChoiceInput, actor: Actor) {
    const client = await this.store.client(id);
    const highlight =
      'mark' in input
        ? (await this.insight.mark(client.id, input.mark, actor)).id
        : input.highlight;
    // Reading the report gives every highlight its item; one of an earlier report (2.41) is out of this one.
    const { report } = await this.store.load(client);
    const row = await whole(() =>
      this.prisma.clientReportItem.findFirst({
        where: { highlight_id: highlight, report_id: report.id },
        include: { highlight: true },
      }),
    );
    if (!row) throw new NotFoundException('Funnet er ikkje med i rapporten.');
    if (!input.on && row.closed_in !== null) return { on: false };
    if (input.on) {
      if (row.included && row.closed_in === null) {
        await this.drafts.fill(client, row.id);
        return { on: true };
      }
      const source = await this.store.sources.reader(client).resolve(row.highlight);
      if (!source.available) throw new BadRequestException(GONE);
    }
    const kept = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id, row.id);
      const now = await tx.clientReportItem.findUnique({ where: { id: row.id } });
      if (!now) return false;
      const planned = await tx.planAction.count({ where: { highlight_id: highlight } });
      const found = row.highlight.kind !== 'document' && row.highlight.kind !== 'manual';
      const { doc } = await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } });
      const written = !!edits(now) || touched(stateOf(doc), row.id);
      if (!input.on && !written && !planned && found) {
        await dropFindings(tx, [client.id], () =>
          tx.clientHighlight.delete({ where: { id: highlight } }),
        );
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'insight.highlight.delete',
            target: `client:${client.id}`,
            details: { highlight, kind: row.highlight.kind },
          },
        });
      } else if (now.included !== input.on || now.closed_in !== null)
        await tx.clientReportItem.update({
          where: { id: row.id },
          data: {
            ...(input.on ? again(now) : { included: false }),
            updated_by: actor.name,
            updated_at: new Date(),
          },
        });
      await this.store.touch(tx, report.id, actor, true);
      return true;
    });
    if (input.on && kept) await this.drafts.fill(client, row.id);
    this.events.changed('innsikt');
    return { on: input.on && kept };
  }
}
