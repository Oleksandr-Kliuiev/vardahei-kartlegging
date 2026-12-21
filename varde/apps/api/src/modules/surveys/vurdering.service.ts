// «Korleis vi vurderer» (17.12): what the scoring of the surveys rests on, read from what Varde counts
// with — the points of each answer in the newest published version of every scored survey, the zone
// limits of its `zone` definition (ADR-026) and k of privacy — so the page never says other numbers
// than the screens. No answers are read here.
import { Injectable } from '@nestjs/common';
import type { TemplateContent } from '@varde/schema/template/template';
import type { Thresholds } from '@varde/schema/metrics/metric-definition';
import type { Scoring } from '@varde/rules/findings';
import { MetricsService } from '../metrics/metrics.service.js';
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
  /** Questions outside the effective calculation, by their short label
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
    private readonly metrics: MetricsService,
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
      const defs = await this.metrics.definitionsForVersion(v, t.key);
      const zone = defs.find((d) => d.part === 'common' && d.kind === 'zone');
      const thresholds = zone?.thresholds;
      const table = (zone?.options_mapping ?? {}) as Scoring;
      const included = new Set(zone?.questions.map((q) => q.key));
      const common = content.questions.filter((q) => q.part === 'common');
      const scored: ScoredQuestion[] = [];
      const unscored: VurderingSurvey['unscored'] = [];
      for (const q of common) {
        const options = optionsOf(q).flatMap((o) => {
          const score = table[q.id]?.[o.id];
          return typeof score === 'number' ? [{ id: o.id, label: o.texts.text.nn, score }] : [];
        });
        if (included.has(q.id) && options.length)
          scored.push({
            id: q.id,
            label: label(q),
            options,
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
        zone: thresholds ? { person: thresholds.person, aggregate: thresholds.aggregate } : null,
      });
    }
    return { k: this.privacy.minimumGroupSize, admin_k: this.privacy.adminK, surveys };
  }
}
