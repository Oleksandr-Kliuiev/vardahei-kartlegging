import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import { applyDeckLedger } from '../insight/deck-retention.js';
import { applyDocumentLedger } from '../insight/documents-retention.js';
import { applyHighlightLedger } from '../insight/insight-retention.js';
import { dropFindings } from '../insight/report-doc-tidy.js';
import { applyReportLedger } from '../insight/report-retention.js';
import { applyPlanLedger } from '../plans/plan-retention.js';
import { applyInterviewLedger } from '../interviews/interview-retention.js';

@Injectable()
export class DeletionLedger {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
  ) {}
  async tombstonesForKartlegging() {
    return this.prisma.deletionTombstone.findMany({
      where: { source_id: { not: null } },
      select: { source_id: true, part: true },
      orderBy: [{ source_id: 'asc' }, { part: 'asc' }],
    });
  }
  /** Responses, (3.1) seminar contacts, (2.20) conversations, (2.23) highlights, (2.24) reports
   * and (2.30) technical reviews and plans deleted on request, with what the edited reports say of them (2.43);
   * returns how many rows went. */
  applyToDatabase(tx: Prisma.TransactionClient) {
    return dropFindings(tx, null, () => this.replay(tx));
  }
  private async replay(tx: Prisma.TransactionClient) {
    return (
      (await this.privacy.store.applyLedger(tx)) +
      (await this.privacy.participants.applyLedger(tx)) +
      (await applyInterviewLedger(tx)) +
      (await applyReportLedger(tx)) +
      (await applyHighlightLedger(tx)) +
      (await applyDocumentLedger(tx)) +
      (await applyDeckLedger(tx)) +
      (await applyPlanLedger(tx))
    );
  }
  apply() {
    return this.prisma.$transaction((tx) => this.applyToDatabase(tx), { timeout: 120_000 });
  }
}
