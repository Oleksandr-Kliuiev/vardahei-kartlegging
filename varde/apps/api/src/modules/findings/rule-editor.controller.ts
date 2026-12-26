import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { auditWho } from '../auth/audit-who.js';
import { parseInput } from '../dashboard/dashboard.controller.js';
import { ClientTextInput, ClientTexts } from './client-text.js';
import { RulePreview } from './rule-preview.service.js';
import { RuleVersions } from './rule-versions.service.js';

const ListQuery = z.strictObject({
  family: z
    .string()
    .regex(/^[a-z0-9_-]+$/)
    .max(100),
  channel: z.enum(['aggregate', 'leader']),
});
const VersionInput = z.strictObject({
  base_version: z.number().int().positive().optional(),
  rule: z.unknown(),
});
const PreviewInput = z.strictObject({
  rule: z.unknown(),
  round: z.uuid(),
  client: z.string().min(1).max(100),
});
function ruleKey(key: string) {
  if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(key) || key.length > 200)
    throw new NotFoundException('Regelen finst ikkje.');
  return key;
}

/** FindingRule editor (2.5): admin session only, every new version with AuditLog. */
@Controller('api/admin/finding-rules')
@UseGuards(AdminSessionGuard)
export class RuleEditorController {
  constructor(
    private readonly versions: RuleVersions,
    private readonly previews: RulePreview,
    private readonly texts: ClientTexts,
  ) {}
  @Get()
  list(@Query() query: unknown) {
    const q = parseInput(ListQuery, query);
    return this.versions.list(q.family, q.channel);
  }
  @Get(':key')
  async history(@Param('key') key: string) {
    const history = await this.versions.history(ruleKey(key));
    return { ...history, client: await this.texts.view(key) };
  }
  /** What the client reads about the finding (2.41): beside the versions, for every report from now on. */
  @Put(':key/client-text')
  clientText(@Param('key') key: string, @Body() body: unknown, @Req() r: AdminRequest) {
    return this.texts.save(
      ruleKey(key),
      parseInput(ClientTextInput, body),
      auditWho(r.adminSession),
    );
  }
  @Delete(':key/client-text')
  standardText(@Param('key') key: string, @Query() query: unknown, @Req() r: AdminRequest) {
    const { expect } = parseInput(z.strictObject({ expect: z.string().max(40) }), query);
    return this.texts.save(ruleKey(key), { expect, reset: true }, auditWho(r.adminSession));
  }
  @Post(':key/versions')
  create(@Param('key') key: string, @Body() body: unknown, @Req() r: AdminRequest) {
    return this.versions.create(
      ruleKey(key),
      parseInput(VersionInput, body),
      auditWho(r.adminSession),
    );
  }
  @Post(':key/preview')
  @HttpCode(200)
  preview(@Param('key') key: string, @Body() body: unknown, @Req() r: AdminRequest) {
    return this.previews.run(ruleKey(key), parseInput(PreviewInput, body), r.adminSession);
  }
}
