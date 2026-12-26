// «Til rapport og plan» (2.34, decision 3 of 23.12): a person has read what was found, how serious it is and
// what to do, and takes it on. The words go into the client report as the approved text and into the action plan
// as the measure. Before, a survey finding reached the plan only after a comment was written and approved in the
// report, and most never did.
// Everything is read and compared first; then all of it is written, or none.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { type Level, LEVELS, MarkInput } from '../insight/insight-input.js';
import { type Actor, InsightService } from '../insight/insight.service.js';
import { adviceLine, saidOf } from '../insight/report-draft.js';
import type { Resolved } from '../insight/report-sources.js';
import { again, type Client, GONE, ReportStore } from '../insight/report-store.js';
import { PRIORITY } from './findings.service.js';
import { DUE_OF, dueDay } from './plan-input.js';
import { foundOn, knownMeasures } from './plan-known.js';
import { findingKey, measureTitle } from './plan-match.js';
import { type Priority, text, toDay, today } from './tech-input.js';

/** The longest text of a comment in the report and of a measure in the plan. */
const LONG = 4000;
/** What a person has read: which finding, and its title, level and advice as the screen showed them; and the
 * words of the measure. */
const Measure = z.strictObject({
  mark: MarkInput.optional(),
  highlight: z.uuid().optional(),
  title: z.string().max(LONG),
  level: z.enum(LEVELS),
  advice: text(LONG),
  /** What the client reads under the finding, as the screen showed it (2.41): approved with the measure. */
  why: text(LONG).optional(),
  text: text(LONG).refine((t) => t.trim().length > 0),
});
export const MeasuresInput = z.strictObject({
  items: z
    .array(Measure.refine((m) => !!m.mark !== !!m.highlight))
    .min(1)
    .max(100),
});
export type MeasuresInput = z.infer<typeof MeasuresInput>;

const STALE = 'Noko er endra sidan du opna lista. Sjå gjennom funna på nytt.';
interface Target {
  /** Its highlight, or what makes one. */
  highlight: string | null;
  mark: Awaited<ReturnType<InsightService['checked']>> | null;
  source: Resolved;
  /** When its item in the report was last changed; null when it had none. */
  item: Date | null;
  title: string;
  level: Level;
  text: string;
  /** What it means, for the client; empty when the portal has no words for it. */
  why: string;
  /** Vardahei's own note on it: how we do it. */
  note: string;
  /** The day it was found: a measure done before it is another one. */
  day: string | null;
}

/** Words somebody has written, or asked for. Those the portal put in when the finding was chosen (2.43) give way to what
 * is read here. */
const written = (i: { comment: string; origin: string; updated_by: string | null }) =>
  !!i.comment.trim() && !(i.origin === 'mal' && !i.updated_by);

@Injectable()
export class MeasuresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly insight: InsightService,
    private readonly reports: ReportStore,
  ) {}

  /** What was sent, against what is there now. Nothing is written. */
  private async targets(client: Client, input: MeasuresInput): Promise<Target[]> {
    const reader = this.reports.sources.reader(client);
    const out: Target[] = [];
    for (const i of input.items) {
      const mark = i.mark ? await this.insight.checked(client, i.mark) : null;
      const highlight = await this.prisma.clientHighlight.findFirst({
        where: {
          client_id: client.id,
          ...(mark ? { kind: mark.input.kind, source: mark.source } : { id: i.highlight! }),
        },
        include: { item: true },
      });
      if (!highlight && !mark) throw new NotFoundException('Funnet finst ikkje lenger.');
      const source = await reader.resolve(highlight ?? mark!.input);
      if (!source.available) throw new BadRequestException(GONE);
      const item = highlight?.item ?? null;
      const title = (item?.title?.trim() || source.title || '').trim();
      const action = item?.action.trim();
      const words = saidOf(source);
      // What somebody has written under it stands: the portal's own words are for an empty comment.
      const said = item?.comment.trim() ? { ...words, why: '' } : words;
      if (
        title !== i.title.trim() ||
        (highlight?.level ?? mark!.level) !== i.level ||
        // Words somebody wrote in the report since the list was read are not written over unseen.
        (action && action !== i.advice.trim()) ||
        (i.why !== undefined && i.why.trim() !== said.why)
      )
        throw new ConflictException(STALE);
      out.push({
        highlight: highlight?.id ?? null,
        mark: highlight ? null : mark,
        source,
        item: item?.updated_at ?? null,
        title,
        level: i.level,
        text: i.text.trim(),
        why: i.why?.trim() ?? '',
        note: said.note,
        day: await foundOn(reader, source),
      });
    }
    return out;
  }

  /** An item that already has a comment keeps it, and is approved in the report by whoever reads it there: this
   * screen did not show it. A measure that was agreed stands. */
  async add(id: string, input: MeasuresInput, actor: Actor) {
    const client = await this.reports.client(id);
    const targets = await this.targets(client, input);
    const { report } = await this.reports.load(client);
    const result = await this.prisma
      .$transaction((tx) => this.write(tx, client, report.id, targets, actor), { timeout: 20_000 })
      .catch((e: unknown) => {
        // The plan took the same finding at the same moment: its unique key keeps one.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new ConflictException(STALE);
        throw e;
      });
    this.events.changed('innsikt');
    return result;
  }

  private async write(
    tx: Prisma.TransactionClient,
    client: Client,
    report: string,
    targets: readonly Target[],
    actor: Actor,
  ) {
    await this.reports.lock(tx, report);
    const fresh = targets.flatMap((t) => (t.mark ? [t.mark] : []));
    const made = await this.insight.markAll(tx, client, fresh, actor);
    let next = 0;
    const ids = targets.map((t) => t.highlight ?? made[next++]!);
    const { rows } = await this.reports.load(client, tx);
    const itemOf = new Map(rows.map((r) => [r.highlight_id, r]));
    // One of an earlier report comes into this one with the words it had (2.41).
    const ended = await tx.clientReportItem.findMany({
      where: { report_id: report, highlight_id: { in: ids }, closed_in: { not: null } },
      include: { highlight: true },
    });
    // As it will be here; what is written goes from the row itself, so its old approval is taken back.
    for (const r of ended) itemOf.set(r.highlight_id, { ...r, ...again(r) });
    const formerly = new Map(ended.map((r) => [r.id, r]));
    const known = await knownMeasures(tx, this.reports.sources, client.id);
    const subjects = await this.reports.sources.subjects(
      client.id,
      [...itemOf.values()].map((r) => r.highlight),
    );
    const now = today();
    const at = new Date();
    // What this very request has taken on: the same thing under two highlights is one measure.
    const taken = new Set<string>();
    let added = 0,
      approved = 0,
      unread = 0;
    for (const [n, t] of targets.entries()) {
      const highlight = ids[n]!;
      const item = itemOf.get(highlight);
      const since =
        item && (t.item ? item.updated_at.getTime() !== t.item.getTime() : item.updated_by);
      if (!item || since || item.highlight.level !== t.level) throw new ConflictException(STALE);
      const finding = t.source.kind === 'tech' ? t.source.finding : null;
      const subject = finding ? `tech:${findingKey(finding)}` : (subjects.get(highlight) ?? null);
      const has = finding
        ? known.tech(finding, finding.review.held_on)
        : known.of({ highlight, subject, title: t.title, day: t.day });
      const former = formerly.get(item.id);
      // The same thing twice in one request is one measure; and what this report already says of an agreed one
      // stands. In the next report (2.41) the words read here are that report's.
      if (taken.has(subject ?? highlight) || (has && written(item) && !former)) {
        if (former && written(item)) unread++;
        if (!item.included || former)
          await tx.clientReportItem.update({
            where: { id: item.id },
            data: {
              ...(former ? again(former) : { included: true }),
              updated_by: actor.name,
              updated_at: at,
            },
          });
        continue;
      }
      taken.add(subject ?? highlight);
      const line = adviceLine(t.text);
      const same = item.action === line;
      if (written(item) && !(same && item.comment_status === 'godkjend')) unread++;
      await tx.clientReportItem.update({
        where: { id: item.id },
        data: {
          included: true,
          closed_in: null,
          action: line,
          ...(item.note.trim() ? {} : { note: t.note }),
          ...(!written(item)
            ? {
                comment: t.why || t.text,
                origin: 'eige',
                comment_status: 'godkjend',
                approved_by: actor.name,
                approved_at: at,
                approved_mark: t.source.mark,
              }
            : same && item.comment_status === 'godkjend'
              ? {}
              : {
                  comment_status: 'utkast',
                  approved_by: null,
                  approved_at: null,
                  approved_mark: null,
                }),
          updated_by: actor.name,
          updated_at: at,
        },
      });
      if (!written(item)) approved++;
      // The measure that was agreed stands.
      if (has) continue;
      const priority = (finding?.priority as Priority) ?? PRIORITY[t.level];
      const title = measureTitle(t.text);
      await tx.planAction.create({
        data: {
          client_id: client.id,
          ...(finding ? { finding_id: finding.id } : { highlight_id: highlight }),
          title,
          detail: t.text.replace(/[.;:]$/, '') === title ? '' : t.text,
          note: t.note,
          reason: (finding?.place ? `${t.title} (${finding.place})` : t.title).slice(0, 1000),
          priority,
          area: item.area,
          due_on: toDay(dueDay(DUE_OF[priority], now)),
          created_by: actor.name,
          updated_by: actor.name,
          created_at: at,
          updated_at: at,
        },
      });
      added++;
    }
    await this.reports.touch(tx, report, actor, true);
    await tx.auditLog.create({
      data: {
        who: actor.audit,
        what: 'plan.measures',
        target: `client:${client.id}`,
        details: {
          report,
          items: ids.map((h) => itemOf.get(h)!.id),
          approved,
          actions: added,
        },
      },
    });
    return { added, unread, asked: targets.length };
  }
}
