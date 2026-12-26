import { CommentsService } from './comments.service.js';
import { EditorService } from './editor.service.js';
import { Module } from '@nestjs/common';
import { MetricsModule } from '../metrics/metrics.module.js';
import { PublishService } from './publish.service.js';
import { SeedTemplatesService } from './seed-templates.js';
import { SettingsService } from './settings.service.js';
import { SprakService } from './sprak.service.js';

/** Providers of template versions without HTTP (CLI, rounds core). */
@Module({
  imports: [MetricsModule],
  providers: [
    PublishService,
    SeedTemplatesService,
    EditorService,
    SettingsService,
    SprakService,
    CommentsService,
  ],
  exports: [
    PublishService,
    SeedTemplatesService,
    EditorService,
    SettingsService,
    SprakService,
    CommentsService,
  ],
})
export class SurveysCoreModule {}
