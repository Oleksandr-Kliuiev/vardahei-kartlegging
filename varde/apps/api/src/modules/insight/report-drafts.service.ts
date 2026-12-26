// «Skriv forslag» and «Skriv forslag til alle» of the report (2.24; decision of 08.12: no model yet). A
// draft is assembled from the portal's own texts (report-draft.ts) for the item's source, written into
// the comment as a draft of origin `mal` against the comment the screen showed, and never approved by
// itself. An action line or a note a human wrote stays; empty ones get the draft's.
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import { type Actor } from './insight.service.js';
import {
  type Draft,
  findingDraft,
  interviewDraft,
  lengthOf,
  techDraft,
  themeDraft,
} from './report-draft.js';
import type { Status, Tone } from './report-input.js';
import type { Resolved } from './report-sources.js';
import {
  changed,
  type Client,
  ended,
  GONE,
  sectionsOf,
  ReportStore,
  type Row,
  type Tx,
} from './report-store.js';
import type { DocSprak } from './sprak-ord.js';

@Injectable()
export class ReportDrafts {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
    private readonly privacy: PrivacyService,
    private readonly events: EventsService,
  ) {}

  /** The draft of one item from the portal's texts, in the portal's words (Eitt språk), or null when its
   * source gives none. */
  private async draftOf(
    client: Client,
    row: Row,
    source: Resolved,
    tone: Tone,
    sprak: DocSprak,
  ): Promise<Draft | null> {
    if (!source.available) return null;
    const ok = row.highlight.level === 'ok';
    if (source.kind === 'theme')
      return source.theme ? themeDraft(source.theme, tone, ok, sprak) : null;
    if (source.kind === 'finding') {
      if (!source.finding) return null;
      return findingDraft(
        source.finding,
        await this.store.sources.linkedAction(source.finding.key),
        tone,
        ok,
        row.title === null,
      );
    }
    if (source.kind === 'interview') {
      const m = await this.store.sources.interviewMaterial(
        client.id,
        source.talk.id,
        source.question,
      );
      return m.status === 'ok' ? interviewDraft(m.source, tone, ok, sprak.ordsett) : null;
    }
    if (source.kind === 'tech')
      return (
        source.finding && techDraft(source.finding, tone, ok, `Frå «${source.finding.review.name}»`)
      );
    return null;
  }

  /** Writes a draft into an item: the comment becomes a draft of origin `mal`; an empty action line and
   * an empty note get theirs; nothing a human wrote there is replaced. */
  private async write(tx: Tx, row: Row, d: Draft, length: Tone, actor: Actor) {
    await tx.clientReportItem.update({
      where: { id: row.id },
      data: {
        comment: d.comment,
        comment_status: 'utkast',
        origin: 'mal',
        draft_length: length,
        approved_by: null,
        approved_at: null,
        approved_mark: null,
        ...(row.action.trim() ? {} : { action: d.action }),
        ...(row.note.trim() ? {} : { note: d.note }),
        updated_by: actor.name,
        updated_at: new Date(),
      },
    });
  }

  /** «Skriv forslag» (an empty comment) and «Skriv på nytt» (the other length), for one item. */
  async draft(id: string, itemId: string, expect: string, actor: Actor) {
    const client = await this.store.client(id);
    const { report, row, source, reader } = await this.store.item(client, itemId);
    if (row.comment !== expect) throw changed(row.comment, row.updated_by, row.updated_at);
    const length = lengthOf(row.comment, row.draft_length, report.tone as Tone);
    if (source.kind === 'document')
      throw new BadRequestException('Skriv sjølv ein kommentar til utdraget.');
    const d = await this.draftOf(client, row, source, length, await reader.sprak());
    if (!d)
      throw new BadRequestException(
        source.kind === 'theme' && !source.available
          ? `Temaet er skjult: færre enn ${this.privacy.minimumGroupSize} svar. Det kan ikkje takast med.`
          : GONE,
      );
    await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id, itemId);
      const now = await tx.clientReportItem.findUniqueOrThrow({
        where: { id: itemId },
        include: { highlight: true },
      });
      if (now.closed_in !== null) throw ended();
      if (now.comment !== expect) throw changed(now.comment, now.updated_by, now.updated_at);
      await this.write(tx, now, d, length, actor);
      await this.store.touch(tx, report.id, actor, true);
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.report.draft',
          target: `client:${client.id}`,
          details: { report: report.id, items: 1 },
        },
      });
    });
    this.events.changed('innsikt');
    const after = await this.prisma.clientReportItem.findUniqueOrThrow({ where: { id: itemId } });
    return {
      id: itemId,
      comment: after.comment,
      action: after.action,
      note: after.note,
      status: after.comment_status as Status,
      length,
    };
  }

  /** «Skriv forslag til alle»: every included item without a comment, in the report's length. */
  async draftAll(id: string, actor: Actor) {
    const client = await this.store.client(id);
    const { report, rows } = await this.store.load(client);
    const reader = this.store.sources.reader(client);
    const tone = report.tone as Tone;
    const sprak = await reader.sprak();
    const drafts: [Row, Draft][] = [];
    const sections = sectionsOf(report);
    for (const r of rows) {
      if (
        !r.included ||
        r.highlight.kind === 'document' ||
        r.comment.trim() ||
        !(r.highlight.level === 'ok' ? sections.bra : sections.funn)
      )
        continue;
      const d = await this.draftOf(client, r, await reader.resolve(r.highlight), tone, sprak);
      if (d) drafts.push([r, d]);
    }
    const written = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      const current = sectionsOf(
        await tx.clientReport.findUniqueOrThrow({ where: { id: report.id } }),
      );
      let n = 0;
      for (const [r, d] of drafts) {
        const now = await tx.clientReportItem.findUnique({
          where: { id: r.id },
          include: { highlight: true },
        });
        // Written meanwhile on another screen: that text stays.
        if (
          !now?.included ||
          now.closed_in !== null ||
          now.comment.trim() ||
          !(now.highlight.level === 'ok' ? current.bra : current.funn)
        )
          continue;
        await this.write(tx, now, d, tone, actor);
        n += 1;
      }
      if (n) {
        await this.store.touch(tx, report.id, actor, true);
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'insight.report.draft',
            target: `client:${client.id}`,
            details: { report: report.id, items: n },
          },
        });
      }
      return n;
    });
    if (written) this.events.changed('innsikt');
    return { written };
  }
}
