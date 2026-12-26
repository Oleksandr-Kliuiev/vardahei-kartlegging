// «Rapport» on a finding (2.34, «Funn» on the client page): in the client report or not, whatever its source.
// On: its highlight is made when it has none, and its item is ticked. Off: a highlight nobody has written
// anything for goes; one with a text, one from a document (the chosen words are the highlight) or one the
// action plan was made from stays and is only taken out of the report, so nothing a person wrote is lost.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { MarkInput } from './insight-input.js';
import { type Actor, edits, InsightService } from './insight.service.js';
import { again, GONE, ReportStore } from './report-store.js';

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
    private readonly events: EventsService,
  ) {}

  async choose(id: string, input: ChoiceInput, actor: Actor) {
    const client = await this.store.client(id);
    const highlight =
      'mark' in input
        ? (await this.insight.mark(client.id, input.mark, actor)).id
        : input.highlight;
    // Reading the report gives every highlight its item; one of an earlier report (2.41) is out of this one.
    const { report } = await this.store.load(client);
    const row = await this.prisma.clientReportItem.findFirst({
      where: { highlight_id: highlight, report_id: report.id },
      include: { highlight: true },
    });
    if (!row) throw new NotFoundException('Funnet er ikkje med i rapporten.');
    if (!input.on && row.closed_in !== null) return { on: false };
    if (input.on) {
      if (row.included && row.closed_in === null) return { on: true };
      const source = await this.store.sources.reader(client).resolve(row.highlight);
      if (!source.available) throw new BadRequestException(GONE);
    }
    const kept = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id, row.id);
      const now = await tx.clientReportItem.findUnique({ where: { id: row.id } });
      if (!now) return false;
      const planned = await tx.planAction.count({ where: { highlight_id: highlight } });
      if (!input.on && !edits(now) && !planned && row.highlight.kind !== 'document') {
        await tx.clientHighlight.delete({ where: { id: highlight } });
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
    this.events.changed('innsikt');
    return { on: input.on && kept };
  }
}
