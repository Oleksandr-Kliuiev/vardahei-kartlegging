import { Module } from '@nestjs/common';
import { EventsCoreModule } from '../events/events-core.module.js';
import { InterviewsModule } from '../interviews/interviews.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { InsightController } from './insight.controller.js';
import { InsightService } from './insight.service.js';

/** Kundeinnsikt (2.23): the client's facts and its highlights. Round numbers through the reports
 * module (the client's own released cells, as the client report), conversations through the
 * interviews module; the module itself reads neither cells nor conversation tables. */
@Module({
  imports: [ReportsModule, InterviewsModule, EventsCoreModule],
  providers: [InsightService],
  controllers: [InsightController],
})
export class InsightModule {}
