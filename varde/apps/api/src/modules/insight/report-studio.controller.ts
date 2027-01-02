// Admin routes of the templates (2.46) and the presentations (2.47): admin session only; the Origin check of 1.3
// covers every change.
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
import { parseInput } from '../dashboard/dashboard.controller.js';
import { actor } from './insight.controller.js';
import { CreateDeck, ReportDecks, SaveDeck } from './report-deck.service.js';
import { ReportDocuments } from './report-document.service.js';
import {
  CreateTemplate,
  ReportLibrary,
  SaveTemplate,
  TemplateVersion,
} from './report-library.service.js';

@Controller('api/admin/report-templates')
@UseGuards(AdminSessionGuard)
export class ReportTemplatesController {
  constructor(private readonly library: ReportLibrary) {}

  @Get()
  list() {
    return this.library.list();
  }
  @Post()
  create(@Body() body: unknown, @Req() req: AdminRequest) {
    return this.library.create(parseInput(CreateTemplate, body), actor(req));
  }
  @Put(':template')
  save(
    @Param('template', ParseUUIDPipe) template: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.library.save(template, parseInput(SaveTemplate, body), actor(req));
  }
  @Delete(':template')
  remove(
    @Param('template', ParseUUIDPipe) template: string,
    @Query('version') version: string | undefined,
    @Req() req: AdminRequest,
  ) {
    const input = parseInput(TemplateVersion, { version });
    return this.library.remove(template, input.version, actor(req));
  }
}

@Controller('api/admin/clients/:id/decks')
@UseGuards(AdminSessionGuard)
export class ReportDecksController {
  constructor(
    private readonly decks: ReportDecks,
    private readonly documents: ReportDocuments,
  ) {}

  @Get()
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.decks.list(id);
  }
  /** What a template is filled with for this client, and the numbers a chart can show. */
  @Get('material')
  material(@Param('id', ParseUUIDPipe) id: string) {
    return this.documents.material(id);
  }
  @Get(':deck')
  get(@Param('id', ParseUUIDPipe) id: string, @Param('deck', ParseUUIDPipe) deck: string) {
    return this.decks.get(id, deck);
  }
  @Post()
  create(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.decks.create(id, parseInput(CreateDeck, body), actor(req));
  }
  @Put(':deck')
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('deck', ParseUUIDPipe) deck: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.decks.save(id, deck, parseInput(SaveDeck, body), actor(req));
  }
  @Delete(':deck')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('deck', ParseUUIDPipe) deck: string,
    @Req() req: AdminRequest,
  ) {
    return this.decks.remove(id, deck, actor(req));
  }
}
