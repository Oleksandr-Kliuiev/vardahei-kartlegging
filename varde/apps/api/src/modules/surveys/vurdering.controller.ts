import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminSessionGuard } from '../auth/admin-session.guard.js';
import { VurderingService } from './vurdering.service.js';

/** «Korleis vi vurderer» (17.12): points, zone limits and k as Varde counts with them; read only. */
@Controller('/api/admin/vurdering')
@UseGuards(AdminSessionGuard)
export class VurderingController {
  constructor(private readonly vurdering: VurderingService) {}
  @Get()
  read() {
    return this.vurdering.read();
  }
}
