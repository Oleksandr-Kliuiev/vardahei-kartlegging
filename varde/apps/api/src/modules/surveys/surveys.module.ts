import { CommentsController } from './comments.controller.js';
import { EditorController } from './editor.controller.js';
import { SettingsController } from './settings.controller.js';
import { SprakController } from './sprak.controller.js';
import { Module } from '@nestjs/common';
import { MetricsModule } from '../metrics/metrics.module.js';
import { MetricsUsesController } from './metrics-uses.controller.js';
import { SurveysCoreModule } from './surveys-core.module.js';
import { VurderingController } from './vurdering.controller.js';
import { VurderingService } from './vurdering.service.js';

/** Template versions: drafts, translation acceptance, publication, seed (1.5). */
@Module({
  imports: [SurveysCoreModule, MetricsModule],
  controllers: [
    EditorController,
    SettingsController,
    SprakController,
    CommentsController,
    MetricsUsesController,
    VurderingController,
  ],
  providers: [VurderingService],
  exports: [SurveysCoreModule],
})
export class SurveysModule {}
