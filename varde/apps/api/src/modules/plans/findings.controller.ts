// The one list of findings of a client and what is done with a finding (2.34): in the report or not, and into
// the report and the plan with a measure somebody has read. Admin session only.
import {
  Body,
  Controller,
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
import { type AdminRequest, AdminSessionGuard } from '../auth/admin-session.guard.js';
import { actor } from '../insight/insight.controller.js';
import { ChoiceInput, ReportChoice } from '../insight/report-choice.service.js';
import { FindingsService } from './findings.service.js';
import { MeasuresInput, MeasuresService } from './measures.service.js';
import { parse } from './tech-input.js';

@Controller('api/admin/clients/:id/findings')
@UseGuards(AdminSessionGuard)
export class FindingsController {
  constructor(
    private readonly findings: FindingsService,
    private readonly choice: ReportChoice,
    private readonly plan: MeasuresService,
  ) {}

  @Get()
  view(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('round', new ParseUUIDPipe({ optional: true })) round?: string,
  ) {
    return this.findings.view(id, round);
  }
  /** «Rapport». */
  @Put('report')
  report(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.choice.choose(id, parse(ChoiceInput, body), actor(req));
  }
  /** «Til rapport og plan». */
  @Post('measures')
  @HttpCode(200)
  measures(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.plan.add(id, parse(MeasuresInput, body), actor(req));
  }
}
