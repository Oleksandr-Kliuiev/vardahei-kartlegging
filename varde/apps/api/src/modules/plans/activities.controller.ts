// Admin routes of «Opplegg» (2.32): admin session only; the Origin check of 1.3 covers every change.
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { actor } from '../insight/insight.controller.js';
import { ActivitiesService } from './activities.service.js';
import { AddActivities, SaveActivity } from './activity.js';
import { parse, Versioned } from './tech-input.js';

@Controller('api/admin/activities')
@UseGuards(AdminSessionGuard)
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  coming() {
    return this.activities.coming();
  }
  /** For one client or many at once. */
  @Post()
  add(@Body() body: unknown, @Req() req: AdminRequest) {
    return this.activities.add(parse(AddActivities, body), actor(req));
  }
}

@Controller('api/admin/clients/:id/activities')
@UseGuards(AdminSessionGuard)
export class ClientActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Get()
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.activities.view(id);
  }
  @Put(':activity')
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('activity', ParseUUIDPipe) activity: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.activities.save(id, activity, parse(SaveActivity, body), actor(req));
  }
  @Delete(':activity')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('activity', ParseUUIDPipe) activity: string,
    @Query('version') version: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.activities.remove(id, activity, parse(Versioned, { version }).version, actor(req));
  }
}
