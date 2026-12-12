// Admin routes of «Rapport» (2.24): admin session only; the Origin check of 1.3 covers every change.
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { actor } from './insight.controller.js';
import {
  parseApprove,
  parseExpect,
  parseItemField,
  parseReportField,
  parseSent,
  parsePrint,
} from './report-input.js';
import { ReportDrafts } from './report-drafts.service.js';
import { ReportService } from './report.service.js';

@Controller('api/admin/clients/:id/report')
@UseGuards(AdminSessionGuard)
export class ReportController {
  constructor(
    private readonly report: ReportService,
    private readonly drafts: ReportDrafts,
  ) {}

  @Get()
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.report.view(id);
  }
  /** A section, the length of the drafts or the read-through mark. */
  @Put()
  save(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.report.saveReport(id, parseReportField(body), actor(req));
  }
  @Put('items/:item')
  saveItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('item', ParseUUIDPipe) item: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.report.saveItem(id, item, parseItemField(body), actor(req));
  }
  @Post('items/:item/approve')
  @HttpCode(200)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('item', ParseUUIDPipe) item: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.report.approve(id, item, parseApprove(body), actor(req));
  }
  @Post('items/:item/draft')
  @HttpCode(200)
  draft(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('item', ParseUUIDPipe) item: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.drafts.draft(id, item, parseExpect(body), actor(req));
  }
  /** «Skriv forslag til alle». */
  @Post('draft')
  @HttpCode(200)
  draftAll(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    return this.drafts.draftAll(id, actor(req));
  }
  /** 2.29: the exported report went to the client by hand («Merk som sendt»), or the mark is taken back. */
  @Put('sent')
  sent(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    const { sent, seen } = parseSent(body);
    return this.report.markSent(id, sent, actor(req), seen);
  }
  /** «Lagre som PDF»: 409 unless every included comment is approved and the report read through. */
  @Post('export')
  @HttpCode(200)
  export(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest, @Body() body: unknown) {
    return this.report.export(id, actor(req), parsePrint(body));
  }
}
