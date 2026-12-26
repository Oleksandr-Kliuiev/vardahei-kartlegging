import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { TemplateContent } from '@varde/schema/template/template';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ViewCell } from '../privacy/privacy.service.js';
import { canonical } from '../surveys/hashes.js';
import { type Channel, FindingRule, type FindingView } from './finding-rule.js';
import { evaluate } from './evaluate.js';
import { byLevel } from './leader-rules.js';
import { countsFor } from './own-rules.js';

const CLOSED = ['closed', 'archived'];
export interface RuleRound {
  id: string;
  status: string;
}
/** A release of one scope: `all` or the client id. */
export interface ReleaseScope {
  id: string;
  scope: string;
}
type Db = Pick<Prisma.TransactionClient, 'findingRule'>;
/** A saved finding of one client for its follow-up (2.17): no numbers, the newest status. */
export interface SavedFinding {
  /** The row a new status goes to: the one with the newest status, else the current set's row. */
  id: string;
  round: string;
  rule_key: string;
  status: {
    status: string;
    seminar_id: string | null;
    changed_by: string;
    changed_at: Date;
  } | null;
  /** Not in the round's current release any more, but followed up on an older one: its status
   * can still change. `text` is the rule's own text, null for a computed rule (it needs numbers). */
  dropped?: { text: string | null };
}
interface Numbers {
  n: number;
  count: number;
  share: number;
  level: 'medium' | 'high';
}
const split = (k: string): [string, number] => {
  const at = k.lastIndexOf('@');
  return [k.slice(0, at), Number(k.slice(at + 1))];
};

@Injectable()
export class FindingsService {
  constructor(private readonly prisma: PrismaService) {}
  /** Seed versions are immutable; versions made in the editor (newer numbers) stay untouched. */
  async seed(seedDir: string) {
    const out = { created: 0, unchanged: 0 };
    for (const file of readdirSync(join(seedDir, 'findings'))
      .filter((f) => f.endsWith('.json'))
      .sort()) {
      const rules = FindingRule.array().parse(
        JSON.parse(readFileSync(join(seedDir, 'findings', file), 'utf8')),
      );
      for (const rule of rules) {
        const found = await this.prisma.findingRule.findUnique({
          where: { key_version: { key: rule.key, version: rule.version } },
        });
        if (!found) {
          await this.prisma.findingRule.create({
            data: { key: rule.key, version: rule.version, channel: rule.channel, definition: rule },
          });
          out.created++;
        } else if (canonical(found.definition) !== canonical(rule))
          throw new Error(`finding rule ${rule.key}@${rule.version} is immutable`);
        else out.unchanged++;
      }
    }
    return out;
  }
  /** The latest version of every rule of a template family (open rounds and the editor). */
  async rules(family: string, channel: Channel) {
    const found = await this.prisma.findingRule.findMany({
      where: { key: { startsWith: `${family}.` }, channel },
      orderBy: [{ key: 'asc' }, { version: 'asc' }],
    });
    const latest = new Map<string, FindingRule>();
    for (const r of found) latest.set(r.key, FindingRule.parse(r.definition));
    return [...latest.values()].sort((a, b) => a.order - b.order);
  }
  /** The rules that count for a round: those of the family, and those its own version carries (2.44). */
  private async rulesOfRound(round: RuleRound, family: string, channel: Channel) {
    const all = await this.rules(family, channel);
    if (all.every((r) => countsFor(r.key, null))) return all;
    const version = await this.versionNo(this.prisma, round.id);
    return all.filter((r) => countsFor(r.key, version));
  }
  private async versionNo(db: Pick<Prisma.TransactionClient, 'round'>, round: string) {
    const r = await db.round.findUnique({
      where: { id: round },
      select: { template_version: { select: { version_no: true } } },
    });
    return r?.template_version?.version_no ?? null;
  }
  /** Rules at the given `key@version`, limited to a family and channel. */
  private async at(db: Db, keys: readonly string[], family: string, channel: Channel) {
    const pairs = keys.map(split).filter(([key]) => key.startsWith(`${family}.`));
    if (!pairs.length) return [];
    const found = await db.findingRule.findMany({
      where: { channel, OR: pairs.map(([key, version]) => ({ key, version })) },
    });
    return found.map((r) => FindingRule.parse(r.definition)).sort((a, b) => a.order - b.order);
  }
  /**
   * Rules of a view (2.5): the latest versions while the round is open. A closed round uses the
   * versions its release was computed with: the given release and scope, else the round's latest.
   */
  async rulesFor(round: RuleRound, family: string, channel: Channel, release?: ReleaseScope) {
    if (!CLOSED.includes(round.status)) return this.rulesOfRound(round, family, channel);
    const set = release
      ? await this.prisma.findingSet.findUnique({
          where: { release_id_scope: { release_id: release.id, scope: release.scope } },
        })
      : await this.prisma.findingSet.findFirst({
          where: { round_id: round.id },
          orderBy: [{ computed_at: 'desc' }, { release_id: 'asc' }],
        });
    return set
      ? this.at(this.prisma, set.rule_keys, family, channel)
      : this.rulesOfRound(round, family, channel);
  }
  async calculate(
    round: RuleRound,
    content: TemplateContent,
    cells: readonly ViewCell[],
    group: string,
    channel: Channel,
    release?: ReleaseScope,
  ) {
    const rules = await this.rulesFor(round, content.key, channel, release);
    return evaluate(rules, cells, content, group, channel);
  }
  /**
   * Aggregate findings of a closed round's current release for one scope (2.5). Computed once with
   * the rules in effect at that moment and saved, one row per rule; afterwards read back from the
   * rows (the smallest version where history left several), never recalculated by a newer version.
   */
  async released(
    round: RuleRound,
    client: { id: string } | undefined,
    content: TemplateContent,
    cells: readonly ViewCell[],
    releaseId?: string,
  ): Promise<{ findings: FindingView[]; release?: ReleaseScope }> {
    // Hidden cells carry no release id: right after a release the caller passes it explicitly.
    const id =
      cells.flatMap((c) => (c.suppressed || !c.release_id ? [] : [c.release_id]))[0] ?? releaseId;
    if (!id) return { findings: [] };
    const release = { id, scope: client?.id ?? 'all' };
    const findings = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`finding:${round.id}:${release.scope}`},0))`;
      const where = { round_id: round.id, client_id: client?.id ?? null, release_id: id };
      const set = await tx.findingSet.findUnique({
        where: { release_id_scope: { release_id: id, scope: release.scope } },
      });
      if (!set) {
        // The rules of the round's template family in force now (both channels): the set is
        // what this release was computed with, and what a round archive carries (5.2).
        const latest = await tx.findingRule.groupBy({
          by: ['key'],
          where: { key: { startsWith: `${content.key}.` } },
          _max: { version: true },
        });
        const version = await this.versionNo(tx, round.id);
        const keys = latest
          .filter((l) => countsFor(l.key, version))
          .map((l) => `${l.key}@${l._max.version ?? 1}`)
          .sort();
        const rules = await this.at(tx, keys, content.key, 'aggregate');
        const out = evaluate(rules, cells, content, 'all', 'aggregate');
        for (const f of out) {
          if (f.release_id !== id)
            throw new Error('a saved finding belongs to the release it reads');
          if (!(await tx.finding.findFirst({ where: { ...where, rule_key: f.key } })))
            await tx.finding.create({
              data: {
                ...where,
                rule_key: f.key,
                rule_version: f.version,
                numbers: { n: f.n, count: f.count, share: f.share, level: f.level },
              },
            });
        }
        await tx.findingSet.create({
          data: { release_id: id, scope: release.scope, round_id: round.id, rule_keys: keys },
        });
        return out;
      }
      const rows = await tx.finding.findMany({
        where,
        orderBy: [{ rule_key: 'asc' }, { rule_version: 'asc' }],
      });
      const saved = new Map<string, (typeof rows)[number]>();
      for (const r of rows) if (!saved.has(r.rule_key)) saved.set(r.rule_key, r);
      const rules = await this.at(
        tx,
        [...saved.values()].map((r) => `${r.rule_key}@${r.rule_version}`),
        content.key,
        'aggregate',
      );
      // Texts of computed rules are rendered from the same version and the same released cells.
      const shown = new Map(
        evaluate(rules, cells, content, 'all', 'aggregate').map((f) => [f.key, f]),
      );
      return rules.map((r): FindingView => {
        const n = saved.get(r.key)!.numbers as unknown as Numbers;
        return {
          key: r.key,
          version: r.version,
          channel: 'aggregate',
          n: n.n,
          count: n.count,
          // The stored JSON share may differ in the last digit; a simple rule's share is count / n.
          share: !r.computed && n.n ? n.count / n.n : n.share,
          level: n.level,
          text: shown.get(r.key)?.text ?? r.text.nn,
          action: r.action_text.nn,
          severity: r.severity,
          tal: shown.get(r.key)?.tal ?? `${n.count} av ${n.n}`,
          release_id: id,
          order: r.order,
        };
      });
    });
    return { findings: findings.sort(byLevel), release };
  }
  /**
   * The saved findings of one client without their numbers (2.17, the follow-up on the client
   * page): per round the set computed last for the client — its current release — and per rule
   * the newest status of any release of that round. A release made again saves new rows (above),
   * so the follow-up done on an older row is kept, and a new status goes to the row that holds it:
   * a rule keeps one status (the seminar lists the findings it takes up by these rows). A rule the
   * current release no longer has is listed (`dropped`) while its newest status is not `open`.
   */
  async ofClient(client: string): Promise<SavedFinding[]> {
    const sets = await this.prisma.findingSet.findMany({
      where: { scope: client },
      orderBy: [{ computed_at: 'desc' }, { release_id: 'asc' }],
      select: { round_id: true, release_id: true },
    });
    const current = new Map<string, string>();
    for (const s of sets) if (!current.has(s.round_id)) current.set(s.round_id, s.release_id);
    if (!current.size) return [];
    const rows = await this.prisma.finding.findMany({
      where: { client_id: client, round_id: { in: [...current.keys()] } },
      orderBy: [{ rule_key: 'asc' }, { rule_version: 'asc' }],
      select: {
        id: true,
        round_id: true,
        rule_key: true,
        rule_version: true,
        release_id: true,
        status: { select: { status: true, seminar_id: true, changed_by: true, changed_at: true } },
      },
    });
    type Row = (typeof rows)[number];
    const key = (r: Row) => `${r.round_id}:${r.rule_key}`;
    const inCurrent = new Set(
      rows.filter((r) => r.release_id === current.get(r.round_id)).map(key),
    );
    // Per round and rule: the current set's row, and the row with the newest status of any release
    // (`holder`, where a new status goes).
    const out = new Map<string, { row: Row; holder: Row | null }>();
    for (const r of rows) {
      const k = key(r);
      if (!out.has(k) && (inCurrent.has(k) ? r.release_id === current.get(r.round_id) : !!r.status))
        out.set(k, { row: r, holder: null });
    }
    for (const r of rows) {
      const v = out.get(key(r));
      if (v && r.status && !(v.holder && v.holder.status!.changed_at >= r.status.changed_at))
        v.holder = r;
    }
    // A rule that dropped out of the current release keeps the status an older release gave it.
    // It stays listed while that status is not `open`, so «I seminar» can still end (2.17).
    for (const [k, v] of out)
      if (!inCurrent.has(k) && v.holder!.status!.status === 'open') out.delete(k);
    const gone = [...out].filter(([k]) => !inCurrent.has(k)).map(([, v]) => v.holder!);
    const rules = gone.length
      ? await this.prisma.findingRule.findMany({
          where: { OR: gone.map((r) => ({ key: r.rule_key, version: r.rule_version })) },
          select: { key: true, version: true, definition: true },
        })
      : [];
    return [...out].map(([k, { row, holder }]): SavedFinding => {
      const saved = {
        id: (holder ?? row).id,
        round: row.round_id,
        rule_key: row.rule_key,
        status: holder?.status ?? null,
      };
      if (inCurrent.has(k)) return saved;
      const rule = rules.find(
        (r) => r.key === holder!.rule_key && r.version === holder!.rule_version,
      );
      const parsed = rule ? FindingRule.safeParse(rule.definition) : undefined;
      return {
        ...saved,
        dropped: { text: parsed?.success && !parsed.data.computed ? parsed.data.text.nn : null },
      };
    });
  }
}
