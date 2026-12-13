// Admin routes of «Innsikt» (2.23): admin session only; the Origin check of 1.3 covers every change.
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { auditWho } from '../auth/audit-who.js';
import { parseMark } from './insight-input.js';
import { type Actor, InsightService } from './insight.service.js';

/** Who acts: AuditLog keeps the channel id, the rows keep the name people read (also for «Rapport»). */
export function actor(req: AdminRequest): Actor {
  const name = req.adminSession?.name?.trim();
  return { audit: auditWho(req.adminSession, true), name: name || auditWho(req.adminSession) };
}

@Controller('api/admin/clients')
@UseGuards(AdminSessionGuard)
export class InsightController {
  constructor(private readonly insight: InsightService) {}

  @Get('work/pending')
  waiting() {
    return this.insight.waiting();
  }

  @Get(':id/insight')
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.insight.view(id);
  }
  @Post(':id/highlights')
  mark(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AdminRequest) {
    return this.insight.mark(id, parseMark(body), actor(req));
  }
  @Delete(':id/highlights/:highlight')
  unmark(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('highlight', ParseUUIDPipe) highlight: string,
    @Query('confirm') confirm: string | undefined,
    @Req() req: AdminRequest,
  ) {
    return this.insight.unmark(id, highlight, actor(req), confirm);
  }
}
