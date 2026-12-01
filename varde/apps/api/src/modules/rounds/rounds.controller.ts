import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { auditWho } from '../auth/audit-who.js';
import { RoundsService } from './rounds.service.js';

const RoundInput = z.strictObject({
  name: z.string().trim().min(1).max(200),
  template_version_id: z.uuid(),
});
const Day = z.iso.date();
const ClientInput = z.strictObject({
  client_id: z.uuid(),
  /** No longer kept (01.12): read so an admin page from before goes through, never written. */
  population_snapshot: z.unknown().optional(),
  deadline: Day,
});
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException('Kontroller opplysningane.');
  return result.data;
}

@Controller('/api/admin')
@UseGuards(AdminSessionGuard)
export class RoundsController {
  constructor(private readonly rounds: RoundsService) {}

  @Post('/rounds/launch')
  launch(@Body() input: unknown, @Req() r: AdminRequest) {
    const value = parse(
      RoundInput.extend({
        clients: z.array(ClientInput).min(1).max(500),
        open: z.boolean(),
        // 3.8: a survey after this seminar (type post_seminar), linked as its «Etter».
        seminar: z.uuid().optional(),
      }),
      input,
    );
    return this.rounds.launch(value, auditWho(r.adminSession));
  }

  @Post('/rounds')
  create(@Body() input: unknown, @Req() r: AdminRequest) {
    return this.rounds.create(parse(RoundInput, input), auditWho(r.adminSession));
  }

  @Patch('/rounds/:id')
  version(@Param('id', ParseUUIDPipe) id: string, @Body() input: unknown, @Req() r: AdminRequest) {
    return this.rounds.setVersion(
      id,
      parse(z.strictObject({ template_version_id: z.uuid() }), input).template_version_id,
      auditWho(r.adminSession),
    );
  }

  /** The name of a round that exists (01.12); the version stays as it is. */
  @Put('/rounds/:id/name')
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() input: unknown, @Req() r: AdminRequest) {
    const { name } = parse(RoundInput.pick({ name: true }), input);
    return this.rounds.rename(id, name, auditWho(r.adminSession));
  }

  @Post('/rounds/:id/clients')
  add(@Param('id', ParseUUIDPipe) id: string, @Body() input: unknown, @Req() r: AdminRequest) {
    return this.rounds.addClient(id, parse(ClientInput, input), auditWho(r.adminSession));
  }

  @Post('/round-clients/:id/open')
  open(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.openClient(id, auditWho(r.adminSession));
  }

  @Post('/round-clients/:id/close')
  closeClient(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.closeClient(id, auditWho(r.adminSession));
  }

  @Patch('/round-clients/:id/deadline')
  deadline(@Param('id', ParseUUIDPipe) id: string, @Body() input: unknown, @Req() r: AdminRequest) {
    return this.rounds.setDeadline(
      id,
      parse(z.strictObject({ deadline: Day }), input).deadline,
      auditWho(r.adminSession),
    );
  }

  @Put('/round-clients/:id/sent')
  sent(@Param('id', ParseUUIDPipe) id: string, @Body() input: unknown, @Req() r: AdminRequest) {
    const value = parse(
      z.strictObject({ kind: z.enum(['invitation', 'reminder', 'report']), sent: z.boolean() }),
      input,
    );
    return this.rounds.markSent(id, value.kind, value.sent, auditWho(r.adminSession));
  }

  @Post('/round-clients/:id/reissue')
  reissue(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.reissue(id, auditWho(r.adminSession));
  }

  /** Takes a client back out of a round, and deletes a round nothing hangs on (wave B). */
  @Delete('/round-clients/:id')
  removeClient(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.removeClient(id, auditWho(r.adminSession));
  }

  @Delete('/rounds/:id')
  removeRound(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.remove(id, auditWho(r.adminSession));
  }

  @Post('/rounds/:id/close')
  close(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.close(id, auditWho(r.adminSession));
  }

  @Post('/rounds/:id/release')
  release(@Param('id', ParseUUIDPipe) id: string, @Req() r: AdminRequest) {
    return this.rounds.release(id, auditWho(r.adminSession));
  }
}
