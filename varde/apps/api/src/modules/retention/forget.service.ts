import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PrivacyService,
  type DeleteCounts,
  type DeleteScope,
  type ParticipantDeleteCounts,
  type PrivacySession,
  UnauthorizedError,
} from '../privacy/privacy.service.js';
import { DeletionPreview, stalePreview } from './deletion-preview.js';
import { requestLedgerExport } from './ledger-signal.js';
import { auditWho } from '../auth/audit-who.js';
import { forgetDecks } from '../insight/deck-retention.js';
import { forgetDocuments } from '../insight/documents-retention.js';
import { lockDocuments } from '../insight/documents.service.js';
import { forgetHighlights } from '../insight/insight-retention.js';
import { forgetReport } from '../insight/report-retention.js';
import { forgetPlan } from '../plans/plan-retention.js';
import { forgetInterviews } from '../interviews/interview-retention.js';
import { EventsService } from '../events/events.service.js';

/** Response scopes (1.31b) and, since 3.1, a seminar participant found by e-mail. */
export type ForgetScope = DeleteScope | { scope: 'participant'; email: string };
type Result = { dry_run: boolean; preview_id?: string };
export type ClientCounts = DeleteCounts & {
  interviews: number;
  highlights: number;
  report_items: number;
  reports: number;
  report_exports: number;
  documents?: number;
  decks?: number;
  tech_reviews?: number;
  plan_actions?: number;
  activities?: number;
};

@Injectable()
export class ForgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
    private readonly events: EventsService,
  ) {}
  forget(
    scope: DeleteScope,
    reason: string,
    session: PrivacySession | undefined,
    dryRun?: boolean,
    previewId?: string,
  ): Promise<ClientCounts & Result>;
  forget(
    scope: ForgetScope,
    reason: string,
    session: PrivacySession | undefined,
    dryRun?: boolean,
    previewId?: string,
  ): Promise<(ClientCounts | ParticipantDeleteCounts) & Result>;
  async forget(
    scope: ForgetScope,
    reason: string,
    session: PrivacySession | undefined,
    dryRun = false,
    previewId?: string,
  ) {
    if (!session) throw new UnauthorizedError();
    if (!reason.trim()) throw new BadRequestException('Skriv inn grunngjevinga.');
    const who = auditWho(session, true);
    const result = await this.prisma
      .$transaction(
        async (tx) => {
          if (
            (scope.scope === 'client' || scope.scope === 'respondent') &&
            (await tx.client.findUnique({ where: { id: scope.client } }))?.kind !== 'client'
          )
            throw new BadRequestException('Kunden finst ikkje.');
          if (scope.scope === 'client') await lockDocuments(tx, scope.client);
          const preview = new DeletionPreview(session.sid, scope, reason);
          const counts = await this.select(tx, scope, who, reason, preview);
          if (dryRun) {
            // No token, address, initials, client or reason in the preview log.
            await tx.auditLog.create({
              data: {
                who,
                what: 'retention.forget.preview',
                details: { scope: scope.scope, ...counts },
              },
            });
            return { ...counts, dry_run: true, preview_id: preview.issue() };
          }
          preview.verify(previewId);
          // The second pass sees exactly the same PostgreSQL snapshot and holds the locks
          // acquired by the first one. Verify before touching uploads, tombstones or rows.
          const deleted = await this.select(tx, scope, who, reason, null);
          return { ...deleted, dry_run: false };
        },
        { timeout: 120_000, isolationLevel: 'RepeatableRead' },
      )
      .catch((error: unknown) => {
        const pg = error as { code?: string; meta?: { code?: string } };
        if (pg.code === 'P2034' || pg.meta?.code === '40001' || pg.meta?.code === '40P01')
          throw stalePreview();
        throw error;
      });
    if (!dryRun && result.total) {
      await requestLedgerExport();
      this.events.changed(scope.scope === 'participant' ? 'seminars' : 'responses');
      if (
        'reports' in result &&
        (result.reports ||
          result.highlights ||
          result.documents ||
          result.decks ||
          result.tech_reviews ||
          result.plan_actions ||
          result.activities)
      )
        this.events.changed('innsikt');
    }
    return result;
  }

  private async select(
    tx: Prisma.TransactionClient,
    scope: ForgetScope,
    who: string,
    reason: string,
    preview: DeletionPreview | null,
  ): Promise<ClientCounts | ParticipantDeleteCounts> {
    if (scope.scope === 'participant')
      return this.privacy.participants.forget(tx, scope.email, who, reason, preview);
    const responses = await this.privacy.store.deleteScope(tx, scope, who, reason, preview);
    const empty = { reports: 0, report_items: 0, report_exports: 0 };
    if (scope.scope !== 'client') return { ...responses, ...empty, interviews: 0, highlights: 0 };
    const args = [tx, scope.client, who, reason, preview] as const;
    const interviews = await forgetInterviews(...args);
    // Count the report before cascading deletes remove its items.
    const report = await forgetReport(...args);
    const highlights = await forgetHighlights(...args);
    const documents = await forgetDocuments(...args);
    const decks = await forgetDecks(...args);
    const plan = await forgetPlan(...args);
    return {
      ...responses,
      ...report,
      ...(documents ? { documents } : {}),
      ...(decks ? { decks } : {}),
      ...(plan.total ? plan.counts : {}),
      interviews,
      highlights,
      total:
        responses.total +
        interviews +
        highlights +
        documents +
        decks +
        plan.total +
        report.reports +
        report.report_items +
        report.report_exports,
    };
  }
}
