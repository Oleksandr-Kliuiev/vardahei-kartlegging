// «Innsikt» on the client page (2.23, Kundeinnsikt): what one client's latest closed round says, read
// exactly as the client report (5.1) reads it — released `round_client` cells of the common part
// through privacy (class `aggregate`, k) and the saved aggregate Findings of that release. It lives in
// the client's own channel (lint varde/round-client-exits): never the live view, never the shared
// views next to the client's own cells, never leader cells or rules. A hidden cell leaves as a hidden
// row without a number. The insight module shows it to admins and checks highlights against it.
import { Injectable } from '@nestjs/common';
import type { Round } from '@prisma/client';
import type { TemplateContent } from '@varde/schema/template/template';
import { PrismaService } from '../../prisma/prisma.service.js';
import { cellAt, neverShown } from '../dashboard/aggregate-view.js';
import { clientTexts } from '../findings/client-text.js';
import { simpleInput } from '../findings/evaluate.js';
import { FindingRule } from '../findings/finding-rule.js';
import {
  findingText,
  osloDay,
  questionLabel,
  respondents,
  scoreDefs,
  scoredQuestions,
  scoreStats,
} from './report-parts.js';
import { areaOf } from '../plans/tech-import.js';
import { ReportService, type Side } from './report.service.js';

const CLOSED = ['closed', 'archived'];

export interface InsightTheme {
  id: string;
  label: string;
  /** Null together when the client's cell of the theme is hidden (n < k): no number leaves. */
  mean: number | null;
  zone: number | null;
  /** The share of answers with high risk (orange or red), the dashboard's «kritisk andel» (2.28). */
  critical: number | null;
}
export interface InsightFinding {
  /** The saved Finding row: what a highlight of kind `finding` points at. */
  id: string;
  key: string;
  level: 'high' | 'medium';
  /** An opportunity is no risk: the screens give it its own mark (2.28). */
  severity: 'risk' | 'opportunity';
  text: string;
  tal: string;
  /** The rule's own action text: a note to Vardahei on what to do. */
  action: string;
  /** What the client reads about it (2.41): what it means and what we advise; `area` groups it in the report. */
  client: { area: string; action: string; why: string };
  /** Share of the answers; null for a computed rule (its number is hours, not a share). */
  share: number | null;
}
export interface RoundBlock {
  id: string;
  name: string;
  closed: string | null;
  template: string;
  respondents: number | null;
  zone: { mean: number | null; zone: number | null; critical: number | null };
  /** Against the previous comparable round of the same family with this client released. */
  change: {
    before: number;
    now: number;
    round: string;
    /** The zone and the share with high risk of that earlier round: what a client without points is told. */
    before_zone: number | null;
    before_critical: number | null;
  } | null;
  themes: InsightTheme[];
  findings: InsightFinding[];
  /** Role groups of the client hidden by privacy: a name, never a number. */
  hidden_groups: { id: string; label: string }[];
}
export type BlockResult =
  | { status: 'missing' }
  | { status: 'unreleased'; name: string }
  | { status: 'ok'; block: RoundBlock };

/** The round that says how the client stands as a whole: of the latest of each survey (newest first), the one whose
 * zone rests on the most questions. A short survey with points of its own (2.44) gives a zone too, but never takes the
 * place of the broad one; between equals the newest counts. */
export function assessment<T extends { zone: { zone: number | null }; themes: readonly unknown[] }>(
  blocks: readonly T[],
): T | null {
  return blocks
    .filter((b) => b.zone.zone !== null)
    .reduce<T | null>(
      (best, b) => (best && best.themes.length >= b.themes.length ? best : b),
      null,
    );
}

type Client = { id: string; slug: string };
type FullRound = Round & {
  template_version: { content: unknown; template: { key: string } } | null;
};

@Injectable()
export class RoundInsight {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportService,
  ) {}

  /** The client's survey rounds, newest first; a seminar live poll is no survey. */
  private rounds(client: string) {
    return this.prisma.round.findMany({
      where: { type: { not: 'live' }, round_clients: { some: { client_id: client } } },
      include: { template_version: { include: { template: true } } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
  }

  /**
   * The latest closed round with a released result for the client (by closing day), and the newest
   * round still waiting for its numbers (open, or closed without a release yet) when it is newer.
   */
  async latest(client: Client) {
    const all = await this.rounds(client.id);
    const closed = all
      .filter((r) => CLOSED.includes(r.status) && r.template_version)
      .sort(
        (a, b) =>
          (b.closed_at?.getTime() ?? 0) - (a.closed_at?.getTime() ?? 0) ||
          b.created_at.getTime() - a.created_at.getTime(),
      );
    let block: RoundBlock | null = null;
    for (const r of closed) {
      const side = await this.reports.side(r, client.slug);
      if (side.cells.length === 0) continue;
      block = await this.compose(r, client, side);
      break;
    }
    const shown = block ? all.find((r) => r.id === block.id) : undefined;
    // Newest first: an open round, or a closed one whose result is not released for the client yet.
    let pending: { name: string; open: boolean } | null = null;
    for (const r of all) {
      if (r.status === 'draft' || r.id === shown?.id) continue;
      if (shown && r.created_at <= shown.created_at) break;
      if (r.status === 'open') pending = { name: r.name, open: true };
      else if ((await this.reports.side(r, client.slug)).cells.length === 0)
        pending = { name: r.name, open: false };
      if (pending) break;
    }
    return { block, pending };
  }

  /** The latest closed round with a released result of each survey, newest first (2.34): a round about AI does
   * not put away what the round about security found. `asked` stands for the latest of its own survey. */
  async latestOfEach(client: Client, asked?: string): Promise<RoundBlock[]> {
    const closed = (await this.rounds(client.id))
      .filter((r) => CLOSED.includes(r.status) && r.template_version)
      .sort(
        (a, b) =>
          Number(b.id === asked) - Number(a.id === asked) ||
          (b.closed_at?.getTime() ?? 0) - (a.closed_at?.getTime() ?? 0) ||
          b.created_at.getTime() - a.created_at.getTime(),
      );
    const seen = new Set<string>();
    const blocks: RoundBlock[] = [];
    for (const r of closed) {
      const survey = r.template_version!.template.key;
      if (seen.has(survey)) continue;
      const side = await this.reports.side(r, client.slug);
      if (side.cells.length === 0) continue;
      seen.add(survey);
      blocks.push(await this.compose(r, client, side));
    }
    return blocks.sort((a, b) => (b.closed ?? '').localeCompare(a.closed ?? ''));
  }

  /** One round of the client, when it is closed and released for it (a highlight's source). */
  async block(roundId: string, client: Client): Promise<BlockResult> {
    const r = await this.prisma.round.findFirst({
      where: {
        id: roundId,
        type: { not: 'live' },
        round_clients: { some: { client_id: client.id } },
      },
      include: { template_version: { include: { template: true } } },
    });
    if (!r?.template_version) return { status: 'missing' };
    if (!CLOSED.includes(r.status)) return { status: 'unreleased', name: r.name };
    const side = await this.reports.side(r, client.slug);
    if (side.cells.length === 0) return { status: 'unreleased', name: r.name };
    return { status: 'ok', block: await this.compose(r, client, side) };
  }

  /** How the client stood in this round and in the comparable ones before it, oldest first (2.45). */
  async trend(roundId: string, client: Client) {
    const r = await this.prisma.round.findFirst({
      where: {
        id: roundId,
        status: { in: CLOSED },
        round_clients: { some: { client_id: client.id } },
      },
      include: { template_version: { include: { template: true } } },
    });
    if (!r?.template_version) return [];
    const { content, template } = r.template_version;
    return this.reports.trend(r, template.key, client, content as unknown as TemplateContent);
  }

  /** The round a saved finding belongs to, when it is this client's; its numbers stay where they are. */
  async roundOfFinding(client: string, finding: string): Promise<string | null> {
    const row = await this.prisma.finding.findUnique({
      where: { id: finding },
      select: { round_id: true, client_id: true },
    });
    return row && row.client_id === client ? row.round_id : null;
  }

  /** Findings of an earlier round, measured in a later one by the version of the rule they were found with — a rule
   * that was made stricter since proves nothing. `below`: fewer say so than the rule asks for; `few`: as large a
   * share, of too few people to be a finding. One that nobody asked about again, or that privacy hides, is not in
   * the answer. Never a number: what is no finding is too little to tell a client about. */
  async askedAgain(
    round: string,
    client: Client,
    findings: readonly string[],
  ): Promise<Map<string, 'below' | 'few' | 'medium' | 'high'>> {
    const out = new Map<string, 'below' | 'few' | 'medium' | 'high'>();
    if (!findings.length) return out;
    const r = await this.prisma.round.findUnique({ where: { id: round } });
    if (!r) return out;
    const { cells, defs } = await this.reports.side(r, client.slug);
    const all = cells.filter((c) => c.group === 'all');
    const rows = await this.prisma.finding.findMany({
      where: { id: { in: [...findings] }, client_id: client.id },
      select: { id: true, rule_key: true, rule_version: true },
    });
    for (const f of rows) {
      const row = await this.prisma.findingRule.findUnique({
        where: { key_version: { key: f.rule_key, version: f.rule_version } },
      });
      const found = row && FindingRule.parse(row.definition);
      if (!found || found.computed) continue;
      const rule = await this.reports.ruleIn(r, defs, found);
      if (!rule) continue;
      const input = simpleInput(rule, all);
      if (input.state !== 'visible') continue;
      const { medium, high } = rule.threshold;
      out.set(
        f.id,
        input.share < medium
          ? 'below'
          : input.count < rule.min_count
            ? 'few'
            : input.share >= high
              ? 'high'
              : 'medium',
      );
    }
    return out;
  }

  /** Is a question the same measure in two rounds (2.44)? */
  sameTheme(before: string, after: string, question: string): Promise<boolean> {
    return this.reports.sameTheme(before, after, question);
  }

  /** The survey a round is of. */
  async surveyOf(round: string): Promise<string | null> {
    const r = await this.prisma.round.findUnique({
      where: { id: round },
      select: { template_version: { select: { template: { select: { key: true } } } } },
    });
    return r?.template_version?.template.key ?? null;
  }

  /** The rule of each saved finding of the client: what it is about, in whatever round it was found. */
  async rulesOf(client: string, findings: readonly string[]): Promise<Map<string, string>> {
    if (!findings.length) return new Map();
    const rows = await this.prisma.finding.findMany({
      where: { id: { in: [...findings] }, client_id: client },
      select: { id: true, rule_key: true },
    });
    return new Map(rows.map((r) => [r.id, r.rule_key]));
  }

  private async compose(round: FullRound, client: Client, now: Side): Promise<RoundBlock> {
    const content = round.template_version!.content as TemplateContent;
    const defs = scoreDefs(now.defs);
    const stats = defs.mean ? scoreStats(now.cells, defs) : null;
    const before = defs.mean
      ? await this.reports.previous(round, round.template_version!.template.key, client)
      : undefined;
    const cmp = this.reports.comparison(now, before, content);
    const themes = defs.mean
      ? scoredQuestions(content, defs).map((q): InsightTheme => {
          const s = scoreStats(now.cells, defs, q.id);
          const shown = s.mean !== null && s.zone !== null;
          return {
            id: q.id,
            label: questionLabel(q, 'nn'),
            mean: shown ? s.mean : null,
            zone: shown ? s.zone : null,
            critical: shown ? s.critical : null,
          };
        })
      : [];
    const saved = await this.reports.savedFindings(round.id, client.id, now);
    const words = await clientTexts(
      this.prisma,
      saved.map((s) => s.rule.key),
    );
    const findings = saved.map(({ id, rule, numbers }): InsightFinding => {
      const text = findingText(rule, numbers, 'nn', now.cells, content);
      const said = words.get(rule.key);
      return {
        id,
        key: rule.key,
        level: numbers.level,
        severity: rule.severity,
        text: text.text,
        tal: text.tal,
        action: text.action,
        client: {
          area: said?.area ?? areaOf(text.text, text.action),
          action: said?.action.nn ?? text.action,
          why: said?.why.nn ?? '',
        },
        share: rule.computed ? null : numbers.n ? numbers.count / numbers.n : null,
      };
    });
    return {
      id: round.id,
      name: round.name,
      closed: round.closed_at ? osloDay(round.closed_at) : null,
      template: round.template_version!.template.key,
      respondents: respondents(now.cells, now.defs, content),
      zone: {
        mean: stats?.mean ?? null,
        zone: stats?.zone ?? null,
        critical: stats?.critical ?? null,
      },
      change:
        cmp && cmp.before.mean !== null && cmp.now.mean !== null
          ? {
              before: cmp.before.mean,
              now: cmp.now.mean,
              round: cmp.round.name,
              before_zone: cmp.before.zone,
              before_critical: cmp.before.critical,
            }
          : null,
      themes,
      findings,
      hidden_groups: hiddenGroups(now, content),
    };
  }
}

/** Role groups of the client whose released cells privacy hid: by the same marker cell the dashboard
 * uses to list roles. A role without any cell (nobody of it answered) is not listed. */
function hiddenGroups(now: Side, content: TemplateContent): { id: string; label: string }[] {
  const role = content.questions.find((q) => q.role && q.part === 'common');
  if (!role || !('options' in role) || neverShown(role)) return [];
  const def = now.defs.find((d) => d.kind === 'distribution' && d.questions[0]?.key === role.id);
  const bucket = def ? Object.values(def.options_mapping[role.id] ?? {})[0] : undefined;
  if (!def || bucket === undefined) return [];
  const marker = `${def.key}.${String(bucket)}`;
  return role.options.flatMap((o) => {
    const cell = cellAt(now.cells, marker, `role:${o.id}`);
    return cell?.suppressed
      ? [{ id: o.id, label: o.texts.text.nn.split('/')[0]!.split(' eller ')[0]!.trim() }]
      : [];
  });
}
