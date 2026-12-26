// Admin routes of «Rapport» (2.24): admin session only; the Origin check of 1.3 covers every change.
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { parseInput } from '../dashboard/dashboard.controller.js';
import { actor } from './insight.controller.js';
import { PeriodInput, ReportPeriods, VersionSentInput } from './report-period.service.js';
import { DocInput, ReportDocuments, ResetInput } from './report-document.service.js';
import { ReportChoice } from './report-choice.service.js';
import { ReportImages } from './report-images.service.js';
import {
  OwnInput,
  parseDraft,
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
    private readonly periods: ReportPeriods,
    private readonly documents: ReportDocuments,
    private readonly choice: ReportChoice,
    private readonly images: ReportImages,
  ) {}

  @Get()
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.report.view(id);
  }
  /** A section, the length of the drafts or the read-through mark. */
  @Put()
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
    // Which report the screen was writing in: another may have ended it.
    @Query('report', new ParseIntPipe({ optional: true })) report?: number,
  ) {
    return this.report.saveReport(id, parseReportField(body), actor(req), report);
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
  /** «Eige punkt». */
  @Post('items')
  own(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.choice.own(id, parseInput(OwnInput, body), actor(req));
  }
  /** The document as somebody has it (2.43). */
  @Put('document')
  document(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.documents.save(id, parseInput(DocInput, body), actor(req));
  }
  @Post('document/reset')
  @HttpCode(200)
  reset(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.documents.reset(id, parseInput(ResetInput, body), actor(req));
  }
  @Post('document/accept')
  @HttpCode(200)
  accept(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.documents.accept(id, parseInput(ResetInput, body));
  }
  @Post('document/refresh')
  @HttpCode(200)
  refresh(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    return this.documents.refresh(id, actor(req));
  }
  @Post('images')
  upload(@Param('id', ParseUUIDPipe) id: string, @Body() file: unknown, @Req() req: AdminRequest) {
    return this.images.add(id, file, actor(req));
  }
  @Get('images/:image')
  @Header('Cache-Control', 'private, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  image(@Param('id', ParseUUIDPipe) id: string, @Param('image', ParseUUIDPipe) image: string) {
    return this.images.read(id, image);
  }
  @Post('items/:item/draft')
  @HttpCode(200)
  draft(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('item', ParseUUIDPipe) item: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    const { expect, whole } = parseDraft(body);
    return this.drafts.draft(id, item, expect, actor(req), whole);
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
    return this.report.markSent(id, parseSent(body), actor(req));
  }
  /** «Start ny rapport» (2.41): the one before is ended and kept. */
  @Post('new')
  @HttpCode(200)
  start(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.periods.start(id, parseInput(PeriodInput, body), actor(req));
  }
  @Post('back')
  @HttpCode(200)
  back(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.periods.undo(id, parseInput(PeriodInput, body), actor(req));
  }
  /** A saved version as the client was given it. */
  @Get('versions/:version')
  version(@Param('id', ParseUUIDPipe) id: string, @Param('version', ParseIntPipe) version: number) {
    return this.periods.version(id, version);
  }
  @Put('versions/:version/sent')
  versionSent(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    const { sent } = parseInput(VersionSentInput, body);
    return this.periods.markSent(id, version, sent, actor(req));
  }
  /** «Lagre som PDF»: 409 unless the report is read through. */
  @Post('export')
  @HttpCode(200)
  export(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest, @Body() body: unknown) {
    return this.report.export(id, actor(req), parsePrint(body));
  }
}
