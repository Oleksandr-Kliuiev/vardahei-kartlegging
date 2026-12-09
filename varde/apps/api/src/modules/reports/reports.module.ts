import { Module } from '@nestjs/common';
import { MetricsModule } from '../metrics/metrics.module.js';
import { ReportController } from './report.controller.js';
import { ReportService } from './report.service.js';
import { RoundInsight } from './round-insight.js';

/** Client report from released snapshots (5.1); the same reading of a round for «Innsikt» (2.23). */
@Module({
  imports: [MetricsModule],
  providers: [ReportService, RoundInsight],
  controllers: [ReportController],
  exports: [RoundInsight],
})
export class ReportsModule {}
