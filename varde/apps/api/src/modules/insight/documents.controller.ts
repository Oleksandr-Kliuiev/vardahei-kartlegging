import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { actor } from './insight.controller.js';
import { DocumentsService } from './documents.service.js';

@Controller('api/admin/clients/:id/documents')
@UseGuards(AdminSessionGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}
  @Get()
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.documents.list(id);
  }
  @Post()
  upload(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest, @Body() file: unknown) {
    const name = req.headers['x-varde-name'];
    return this.documents.upload(id, typeof name === 'string' ? name : '', file, actor(req));
  }
  @Get(':document')
  read(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) doc: string,
    @Req() req: AdminRequest,
  ) {
    return this.documents.read(id, doc, actor(req));
  }
  @Post(':document/highlights')
  mark(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) doc: string,
    @Req() req: AdminRequest,
    @Body() body: unknown,
  ) {
    return this.documents.mark(id, doc, body, actor(req));
  }
  @Delete(':document')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('document', ParseUUIDPipe) doc: string,
    @Req() req: AdminRequest,
    @Query('highlights') count?: string,
  ) {
    return this.documents.remove(id, doc, Number(count ?? 0), actor(req));
  }
}
