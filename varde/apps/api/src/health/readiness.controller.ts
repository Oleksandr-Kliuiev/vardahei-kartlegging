import { Controller, Get, Header, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { JobsService } from '../jobs/jobs.service.js';
import { HealthService } from './health.service.js';

// Keep these probes independent of /health, the container check also used during initial boot.
// Only a binary signal is public. Queue names, errors, timestamps and counts stay internal.
@Controller('health')
export class ReadinessController {
  constructor(
    private readonly health: HealthService,
    private readonly jobs: JobsService,
  ) {}

  private async check(reply: FastifyReply, probe: () => Promise<boolean>) {
    const ok = await probe().catch(() => false);
    void reply.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'degraded' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  ready(@Res({ passthrough: true }) reply: FastifyReply) {
    return this.check(reply, async () => {
      if ((await this.health.check()).db !== 'ok') return false;
      return this.jobs.queuesAvailable();
    });
  }

  @Get('retention')
  @Header('Cache-Control', 'no-store')
  retention(@Res({ passthrough: true }) reply: FastifyReply) {
    return this.check(reply, () => this.health.recentRetention());
  }
}
