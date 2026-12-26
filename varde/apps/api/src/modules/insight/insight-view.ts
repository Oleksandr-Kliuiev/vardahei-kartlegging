// The shapes «Innsikt» sends (2.23): every row carries its `source` key, so the screen finds its highlight,
// and the level a mark would get. Pure functions over what the reports and interviews modules return.
import type { ClientHighlight } from '@prisma/client';
import type { InsightInterview } from '../interviews/interview-insight.js';
import type { RoundBlock } from '../reports/round-insight.js';
import { FINDING_LEVEL, type Level, RATING_LEVEL, ZONE_LEVEL } from './insight-input.js';

export type Stored = Pick<ClientHighlight, 'id' | 'kind' | 'source' | 'level' | 'created_by'> & {
  ref: unknown;
  created_at: Date;
};

/** The round block: a hidden theme keeps its name and loses every number. */
export function roundView(b: RoundBlock) {
  return {
    id: b.id,
    name: b.name,
    closed: b.closed,
    template: b.template,
    respondents: b.respondents,
    zone: b.zone,
    change: b.change,
    themes: b.themes.map((t) =>
      t.zone === null || t.mean === null
        ? { id: t.id, label: t.label, hidden: true as const, source: `${b.id}:${t.id}` }
        : {
            id: t.id,
            label: t.label,
            hidden: false as const,
            mean: t.mean,
            zone: t.zone,
            critical: t.critical,
            level: ZONE_LEVEL[t.zone] ?? 'bor',
            source: `${b.id}:${t.id}`,
          },
    ),
    findings: b.findings.map((f) => ({
      id: f.id,
      key: f.key,
      text: f.text,
      tal: f.tal,
      /** The rule's own advice: a note to Vardahei; and what the client reads (2.41), what a measure starts from. */
      action: f.action,
      client: f.client,
      share: f.share,
      level: FINDING_LEVEL[f.level],
      severity: f.severity,
      source: f.id,
    })),
    hidden_groups: b.hidden_groups,
  };
}

/** The conversation block: the guide's questions with a rating, no answer, note or name. */
export function talkView(i: InsightInterview) {
  return {
    id: i.id,
    held_on: i.held_on,
    round: i.round,
    guide: i.guide,
    question_count: i.question_count,
    roles: i.roles,
    counts: i.counts,
    questions: i.questions.map((q) => ({
      id: q.id,
      text: q.text,
      short: q.short,
      rating: q.rating,
      level: RATING_LEVEL[q.rating],
      source: `${i.id}:${q.id}`,
    })),
  };
}

export type TalkView = ReturnType<typeof talkView>;

/** Where a highlight comes from, in the words of the concept (`KJELDE`). */
const ORIGIN: Record<string, 'runde' | 'samtale' | 'dok' | 'eige'> = {
  theme: 'runde',
  finding: 'runde',
  interview: 'samtale',
  document: 'dok',
  manual: 'eige',
  tech: 'dok',
};

export function highlightView(h: Stored, title: string | null) {
  return {
    id: h.id,
    kind: h.kind,
    source: h.source,
    ref: h.ref,
    level: h.level as Level,
    origin: ORIGIN[h.kind] ?? 'runde',
    title,
    created_by: h.created_by,
    created_at: h.created_at,
  };
}
