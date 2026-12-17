// «Korleis vi vurderer» (17.12): what the scoring of the surveys rests on, read from what Varde counts
// with — the points of each answer in the newest published version of every scored survey, the zone
// limits of its `zone` definition (ADR-026) and k of privacy — so the page never says other numbers
// than the screens. No answers are read here.
import { Injectable } from '@nestjs/common';
import type { TemplateContent } from '@varde/schema/template/template';
import { MetricDefinition, type Thresholds } from '@varde/schema/metrics/metric-definition';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';

export interface ScoredOption {
  id: string;
  label: string;
  score: number;
}
export interface ScoredQuestion {
  id: string;
  label: string;
  options: ScoredOption[];
}
export interface VurderingSurvey {
  key: string;
  name: string;
  version_no: number;
  published_at: string | null;
  scored: ScoredQuestion[];
  /** Questions of the common part without points (initials, role, free text …), by their short label
   * where they have one: the full wording of a free-text question is a paragraph. */
  unscored: { id: string; label: string | null }[];
  leader_questions: number;
  zone: Pick<Thresholds, 'person' | 'aggregate'> | null;
}
export interface Vurdering {
  k: number;
  admin_k: number;
  surveys: VurderingSurvey[];
}

type Q = TemplateContent['questions'][number];
const label = (q: Q) => q.texts.short_label?.nn ?? q.texts.text.nn;
const optionsOf = (q: Q) => ('options' in q && Array.isArray(q.options) ? q.options : []);

@Injectable()
export class VurderingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
  ) {}

  async read(): Promise<Vurdering> {
    const templates = await this.prisma.surveyTemplate.findMany({
      include: {
        versions: {
          where: { status: 'published' },
          orderBy: { version_no: 'desc' },
          take: 1,
        },
      },
      orderBy: { key: 'asc' },
    });
    const surveys: VurderingSurvey[] = [];
    for (const t of templates) {
      const v = t.versions[0];
      if (!v) continue;
      const content = v.content as unknown as TemplateContent;
      if (!content.score_scale) continue;
      const common = content.questions.filter((q) => q.part === 'common');
      const scored: ScoredQuestion[] = [];
      const unscored: VurderingSurvey['unscored'] = [];
      for (const q of common) {
        const options = optionsOf(q).filter((o) => typeof o.score === 'number');
        if (options.length)
          scored.push({
            id: q.id,
            label: label(q),
            options: options.map((o) => ({ id: o.id, label: o.texts.text.nn, score: o.score! })),
          });
        else unscored.push({ id: q.id, label: q.texts.short_label?.nn ?? null });
      }
      surveys.push({
        key: t.key,
        name: t.name?.trim() || content.intro.title.nn.trim() || v.label,
        version_no: v.version_no,
        published_at: v.published_at?.toISOString() ?? null,
        scored,
        unscored,
        leader_questions: content.questions.length - common.length,
        zone: await this.zone(t.key),
      });
    }
    return { k: this.privacy.minimumGroupSize, admin_k: this.privacy.adminK, surveys };
  }

  /** The newest version of the template's zone definition: its limits for a person and a group. */
  private async zone(template: string) {
    const row = await this.prisma.metricDefinition.findFirst({
      where: { key: `${template}.zone` },
      orderBy: { version: 'desc' },
    });
    const t = row ? MetricDefinition.parse(row.definition).thresholds : undefined;
    return t ? { person: t.person, aggregate: t.aggregate } : null;
  }
}
