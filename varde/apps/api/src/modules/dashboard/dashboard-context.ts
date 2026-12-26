import { Injectable, NotFoundException } from '@nestjs/common';
import type { MetricDefinition } from '@varde/schema/metrics/metric-definition';
import type { TemplateContent } from '@varde/schema/template/template';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MetricsService } from '../metrics/metrics.service.js';

/** Types of round that can be «the previous round» of a template (decision of Oleksandr 16.10):
 * ordinary rounds and the imported round 1 — never a survey after a seminar or a live poll. Used by
 * «Svar per tilsett» and its export, the comparison with round 1 and the client report (5.1). */
export const PREVIOUS_TYPES: readonly string[] = ['regular', 'external_import'];

/** What the points of a round are counted with. */
const zoneOf = (defs: readonly MetricDefinition[]): string => {
  const d = defs.find((x) => x.kind === 'zone' && x.part === 'common');
  return d ? `${d.key}@${d.version}` : '';
};

@Injectable()
export class DashboardContext {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}
  async previous(scope: DashboardScope) {
    const candidates = await this.prisma.round.findMany({
      where: {
        id: { not: scope.round.id },
        type: { in: [...PREVIOUS_TYPES] },
        identification: 'initials',
        created_at: { lt: scope.round.created_at },
        ...(scope.client ? { round_clients: { some: { client: { slug: scope.client } } } } : {}),
        template_version: { template: { key: scope.content.key } },
      },
      include: { template_version: true },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    const anchors = (content: TemplateContent) =>
      content.questions
        .filter((q) => q.part === 'common' && q.anchor_key)
        .map((q) => q.anchor_key)
        .sort()
        .join('|');
    // A survey without anchors (made in the workshop) says of no question that it is the same in another version:
    // only rounds of its own version compare. Nor do two rounds whose points are counted differently (2.44).
    const own = anchors(scope.content);
    const zone = zoneOf(scope.defs);
    for (const r of candidates) {
      const same =
        r.template_version_id === scope.round.template_version_id ||
        (own !== '' && own === anchors(r.template_version!.content as unknown as TemplateContent));
      if (!same) continue;
      const found = await this.load(r.id, scope.client);
      if (zoneOf(found.defs) === zone) return found;
    }
    return undefined;
  }
  async load(round: string, client?: string) {
    const r = await this.prisma.round.findUnique({
      where: { id: round },
      include: {
        template_version: true,
        round_clients: { include: { client: true } },
      },
    });
    // A seminar live poll (3.4) is no survey: it has its own panel in the seminar, not these views.
    if (!r?.template_version || r.type === 'live')
      throw new NotFoundException('Runden finst ikkje.');
    const selected =
      client && client !== 'alle'
        ? r.round_clients.find((rc) => rc.client_id === client || rc.client.slug === client)
        : undefined;
    if (client && client !== 'alle' && !selected)
      throw new NotFoundException('Kunden er ikkje med i runden.');
    return {
      round: r,
      content: r.template_version.content as unknown as TemplateContent,
      defs: await this.metrics.definitionsFor(round),
      client: selected?.client.slug,
      clients: r.round_clients.map((rc) => rc.client).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
}
export type DashboardScope = Awaited<ReturnType<DashboardContext['load']>>;
