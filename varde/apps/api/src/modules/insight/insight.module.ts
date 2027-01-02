import { Module } from '@nestjs/common';
import { EventsCoreModule } from '../events/events-core.module.js';
import { InterviewsModule } from '../interviews/interviews.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { SurveysCoreModule } from '../surveys/surveys-core.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { InsightController } from './insight.controller.js';
import { InsightService } from './insight.service.js';
import { ReportChoice } from './report-choice.service.js';
import { ReportController } from './report.controller.js';
import { ReportDecks } from './report-deck.service.js';
import { ReportDocuments } from './report-document.service.js';
import { ReportDrafts } from './report-drafts.service.js';
import { ReportImages } from './report-images.service.js';
import { ReportLibrary } from './report-library.service.js';
import { ReportPeriods } from './report-period.service.js';
import { ReportSince } from './report-since.service.js';
import { ReportSources } from './report-sources.js';
import { ReportStore } from './report-store.js';
import { ReportDecksController, ReportTemplatesController } from './report-studio.controller.js';
import { ReportService } from './report.service.js';

/** Kundeinnsikt (2.23): the client's facts and its highlights; (2.24) the report built from them. Round numbers through the reports
 * module (the client's own released cells, as the client report), conversations through the
 * interviews module; the module itself reads neither cells nor conversation tables. The portal's words
 * and what the client gets (Eitt språk, 2.29) through the surveys core module. */
@Module({
  imports: [ReportsModule, InterviewsModule, EventsCoreModule, SurveysCoreModule],
  providers: [
    DocumentsService,
    InsightService,
    ReportService,
    ReportDrafts,
    ReportStore,
    ReportSources,
    ReportSince,
    ReportPeriods,
    ReportChoice,
    ReportDocuments,
    ReportImages,
    ReportLibrary,
    ReportDecks,
  ],
  controllers: [
    DocumentsController,
    InsightController,
    ReportController,
    ReportTemplatesController,
    ReportDecksController,
  ],
  // «Teknisk» marks its findings and «Tiltaksplan» reads the approved items (2.30, 2.31).
  // «Funn» puts all of it in one list and takes a finding into the report and the plan (2.34).
  exports: [InsightService, ReportStore, ReportChoice],
})
export class InsightModule {}
