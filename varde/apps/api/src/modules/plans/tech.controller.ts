// Admin routes of «Teknisk» (2.30): admin session only; the Origin check of 1.3 covers every change.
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
import {
  CreateFinding,
  CreateList,
  CreateReview,
  parse,
  SaveFinding,
  SaveList,
  SavePoints,
  SaveReview,
  Versioned,
} from './tech-input.js';
import { CheckLists } from './check-lists.service.js';
import { TechService } from './tech.service.js';

@Controller('api/admin/check-lists')
@UseGuards(AdminSessionGuard)
export class CheckListsController {
  constructor(private readonly lists: CheckLists) {}

  @Get()
  list() {
    return this.lists.list();
  }
  @Post()
  create(@Body() body: unknown, @Req() req: AdminRequest) {
    return this.lists.create(parse(CreateList, body), actor(req));
  }
  @Put(':list')
  save(
    @Param('list', ParseUUIDPipe) list: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.lists.save(list, parse(SaveList, body), actor(req));
  }
  @Delete(':list')
  remove(
    @Param('list', ParseUUIDPipe) list: string,
    @Query('version') version: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.lists.remove(list, parse(Versioned, { version }).version, actor(req));
  }
}

@Controller('api/admin/clients/:id/tech')
@UseGuards(AdminSessionGuard)
export class TechController {
  constructor(private readonly tech: TechService) {}

  @Get()
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.tech.list(id);
  }
  @Post()
  create(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.tech.create(id, parse(CreateReview, body), actor(req));
  }
  @Get(':review')
  view(@Param('id', ParseUUIDPipe) id: string, @Param('review', ParseUUIDPipe) review: string) {
    return this.tech.view(id, review);
  }
  @Put(':review')
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.save(id, review, parse(SaveReview, body), actor(req));
  }
  @Put(':review/list')
  saveList(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.saveList(id, review, parse(SavePoints, body), actor(req));
  }
  @Delete(':review')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Query('version') version: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.tech.remove(id, review, parse(Versioned, { version }).version, actor(req));
  }
  @Post(':review/done')
  @HttpCode(200)
  done(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.setDone(id, review, true, parse(Versioned, body).version, actor(req));
  }
  @Post(':review/reopen')
  @HttpCode(200)
  reopen(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.setDone(id, review, false, parse(Versioned, body).version, actor(req));
  }
  @Post(':review/highlights')
  @HttpCode(200)
  toReport(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Req() req: AdminRequest,
  ) {
    return this.tech.toReport(id, review, actor(req));
  }
  @Post(':review/findings')
  addFinding(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.addFinding(id, review, parse(CreateFinding, body), actor(req));
  }
  @Put(':review/findings/:finding')
  saveFinding(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Param('finding', ParseUUIDPipe) finding: string,
    @Body() body: unknown,
    @Req() req: AdminRequest,
  ) {
    return this.tech.saveFinding(id, review, finding, parse(SaveFinding, body), actor(req));
  }
  @Delete(':review/findings/:finding')
  removeFinding(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('review', ParseUUIDPipe) review: string,
    @Param('finding', ParseUUIDPipe) finding: string,
    @Req() req: AdminRequest,
  ) {
    return this.tech.removeFinding(id, review, finding, actor(req));
  }
}
