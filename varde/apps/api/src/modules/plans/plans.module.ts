import { Module } from '@nestjs/common';
import { EventsCoreModule } from '../events/events-core.module.js';
import { InsightModule } from '../insight/insight.module.js';
import { ActivitiesController, ClientActivitiesController } from './activities.controller.js';
import { ActivitiesService } from './activities.service.js';
import { CheckLists } from './check-lists.service.js';
import { FindingsController, StandingController } from './findings.controller.js';
import { FindingsService } from './findings.service.js';
import { MeasuresService } from './measures.service.js';
import { PlanController, PlansController } from './plan.controller.js';
import { PlanService } from './plan.service.js';
import { CheckListsController, TechController } from './tech.controller.js';
import { TechService } from './tech.service.js';

/** «Teknisk» (2.30), «Tiltaksplan» (2.31) and «Opplegg» (2.32): the technical review of a client, the plan of
 * what is done about all that was found, and what is done for the client when. The report's items come through the insight module, which decides what a client
 * may read; this module reads neither answers nor
 * conversations — of these only that they took place, and when. */
@Module({
  imports: [EventsCoreModule, InsightModule],
  providers: [
    TechService,
    CheckLists,
    PlanService,
    ActivitiesService,
    FindingsService,
    MeasuresService,
  ],
  controllers: [
    StandingController,
    FindingsController,
    TechController,
    CheckListsController,
    PlanController,
    PlansController,
    ActivitiesController,
    ClientActivitiesController,
  ],
})
export class PlansModule {}
