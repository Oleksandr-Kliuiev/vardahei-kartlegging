// Admin routes of «Tiltaksplan» (2.31): admin session only; the Origin check of 1.3 covers every change.
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { CreateAction, FillInput, PlanInput, SaveAction } from './plan-input.js';
import { PlanService } from './plan.service.js';
import { parse, Versioned } from './tech-input.js';

@Controller('api/admin/plans')
@UseGuards(AdminSessionGuard)
export class PlansController {
  constructor(private readonly plans: PlanService) {}
  @Get()
  overview() {
    return this.plans.overview();
  }
}

@Controller('api/admin/clients/:id/plan')
@UseGuards(AdminSessionGuard)
export class PlanController {
  constructor(private readonly plans: PlanService) {}

  @Get()
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.view(id);
  }
  @Put()
  save(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.plans.savePlan(id, parse(PlanInput, body), actor(req));
  }
  @Get('sheet')
  sheet(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.sheet(id);
  }
  @Post('print')
  @HttpCode(200)
  print(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    return this.plans.print(id, actor(req));
  }
  @Post('fill')
  @HttpCode(200)
  fill(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.plans.fill(id, parse(FillInput, body), actor(req));
  }
  @Post('actions')
  add(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.plans.add(id, parse(CreateAction, body), actor(req));
  }
  @Put('actions/:action')
  saveAction(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('action', ParseUUIDPipe) action: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.plans.save(id, action, parse(SaveAction, body), actor(req));
  }
  @Delete('actions/:action')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('action', ParseUUIDPipe) action: string,
    @Query('version') version: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.plans.remove(id, action, parse(Versioned, { version }).version, actor(req));
  }
}
