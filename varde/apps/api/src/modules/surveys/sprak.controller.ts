import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { AdminSessionGuard, type AdminRequest } from '../auth/admin-session.guard.js';
import { auditWho } from '../auth/audit-who.js';
import { parse } from './editor-contract.js';
import { SprakInput, SprakService, VisningInput } from './sprak.service.js';

/** «Eitt språk» (2.27): the portal's words and what the client gets, and each person's points or words. */
@Controller('/api/admin/sprak')
@UseGuards(AdminSessionGuard)
export class SprakController {
  constructor(private readonly sprak: SprakService) {}
  @Get()
  get(@Req() r: AdminRequest) {
    return this.sprak.forPerson(auditWho(r.adminSession));
  }
  @Put()
  put(@Body() body: unknown, @Req() r: AdminRequest) {
    return this.sprak.save(parse(SprakInput, body), auditWho(r.adminSession));
  }
  @Put('visning')
  visning(@Body() body: unknown, @Req() r: AdminRequest) {
    return this.sprak.saveVisning(parse(VisningInput, body), auditWho(r.adminSession));
  }
}
