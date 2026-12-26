// «Innsikt» on the client page (2.23, Kundeinnsikt): the client's facts from its latest released round
// and its latest finished conversation, each with «Høgdepunkt», and the highlights marked so far.
// A highlight is a reference: the server checks it against its source when it is made (another client's
// data, a round without a released result, a hidden theme, a question without a rating are refused) and
// reads the source again for every view, so no number or text is copied into it. Round numbers come only
// through the reports module (released `round_client` cells through privacy, as the client report);
// conversations only through what the interviews module exports. Admin session only; every mark and
// unmark is in AuditLog (ids only) and tells the other admins' screens to refetch.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { InterviewInsight } from '../interviews/interview-insight.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import { type RoundBlock, RoundInsight } from '../reports/round-insight.js';
import { SprakService } from '../surveys/sprak.service.js';
import {
  FINDING_LEVEL,
  type Kind,
  type Level,
  type MarkInput,
  PRIORITY_LEVEL,
  RATING_LEVEL,
  sourceOf,
  ZONE_LEVEL,
} from './insight-input.js';
import { highlightView, roundView, type Stored, talkView } from './insight-view.js';
import { ReportDocuments } from './report-document.service.js';
import { ReportStore } from './report-store.js';
import { type Ordsett, themeTitle } from './sprak-ord.js';
import { dropFindings } from './report-doc-tidy.js';

/** What a person has done with the item of a highlight; null when nothing would be lost with it. */
export function edits(
  item: {
    updated_at: Date;
    updated_by: string | null;
    title: string | null;
    action: string;
    note: string;
    comment: string;
    included: boolean;
    origin: string;
    id: string;
  } | null,
) {
  if (!item) return null;
  // Filled in by the portal when it was chosen (2.43), and touched by nobody since.
  if (item.origin === 'mal' && !item.updated_by && item.included) return null;
  const fields = [
    item.comment.trim() && 'kommentar',
    item.title?.trim() && 'tittel',
    item.action.trim() && 'tilrådd oppfølging',
    item.note.trim() && 'notat',
  ].filter(Boolean);
  if (!fields.length && !item.updated_by && item.included) return null;
  return {
    item: item.id,
    version: item.updated_at.toISOString(),
    included: item.included,
    fields: fields.length ? fields.join(', ') : 'innstillingar',
  };
}

export interface Actor {
  audit: string;
  name: string;
}
type Client = { id: string; slug: string; name: string };

const NO_ROUND = 'Runden finst ikkje for denne kunden.';
const UNRELEASED = 'Runden har ingen publiserte tal for kunden enno.';

@Injectable()
export class InsightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rounds: RoundInsight,
    private readonly interviews: InterviewInsight,
    private readonly privacy: PrivacyService,
    private readonly events: EventsService,
    private readonly settings: SprakService,
    private readonly reports: ReportStore,
    private readonly documents: ReportDocuments,
  ) {}

  /** Only manually confirmed, current exports belong in the outbox. No report creation here. */
  async waiting() {
    const [tasks, candidates] = await Promise.all([
      this.interviews.waiting(),
      this.prisma.clientReport.findMany({
        where: {
          exported_mark: { not: null },
          client: {
            kind: 'client',
            archived_at: null,
            // A new, unreviewed highlight gets its report item when the builder opens.
            highlights: { none: { item: null } },
          },
        },
        include: { client: { select: { id: true, name: true, slug: true } } },
        orderBy: { exported_at: 'desc' },
      }),
    ]);
    for (const report of candidates) {
      if (report.exported_mark === report.sent_mark) continue;
      const reader = this.reports.sources.reader(report.client);
      const rows = await this.reports.rows(this.prisma, report.id);
      const sources = await this.reports.resolveAll(reader, rows);
      const print = await this.documents.current(report.client, reader, report, rows, sources);
      if (print.mark === report.exported_mark)
        tasks.push({
          kind: 'report',
          id: report.client.id,
          client: report.client.name,
          client_id: report.client.id,
          round: '',
        });
    }
    return tasks;
  }

  private async client(id: string): Promise<Client> {
    const c = await this.prisma.client.findFirst({
      where: { id, kind: 'client' },
      select: { id: true, slug: true, name: true },
    });
    if (!c) throw new NotFoundException('Kunden finst ikkje.');
    return c;
  }

  /** The latest result of each survey of the client, as «Innsikt» shows a round. */
  async surveys(id: string, asked?: string) {
    return (await this.rounds.latestOfEach(await this.client(id), asked)).map(roundView);
  }

  /** The tab: the latest released round, the latest finished conversation, the highlights. */
  async view(id: string) {
    const client = await this.client(id);
    const [round, talk, stored, sprak] = await Promise.all([
      this.rounds.latest(client),
      this.interviews.latest(client.id),
      this.prisma.clientHighlight.findMany({
        where: { client_id: client.id },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        include: { item: true, document: { select: { name: true } } },
      }),
      this.settings.sprak(),
    ]);
    const blocks = new Map<string, RoundBlock | null>();
    if (round.block) blocks.set(round.block.id, round.block);
    const block = async (roundId: string) => {
      if (!blocks.has(roundId)) {
        const r = await this.rounds.block(roundId, client);
        blocks.set(roundId, r.status === 'ok' ? r.block : null);
      }
      return blocks.get(roundId) ?? null;
    };
    const highlights = [];
    for (const h of stored)
      highlights.push({
        ...(await this.resolve(client, h, block, sprak.ordsett)),
        has_comment: !!h.item?.comment.trim(),
        edits: edits(h.item),
      });
    return {
      client: { id: client.id, name: client.name },
      k: this.privacy.minimumGroupSize,
      round: round.block ? roundView(round.block) : null,
      round_pending: round.pending,
      interview: talk.interview ? talkView(talk.interview) : null,
      interview_pending: talk.pending,
      documents: await this.prisma.clientDocument.count({ where: { client_id: client.id } }),
      highlights,
    };
  }

  /** The title of a highlight read from its source now, a theme's in the portal's words (Eitt språk);
   * null when the source no longer gives it. */
  private async resolve(
    client: Client,
    h: Stored & { document?: { name: string } | null },
    block: (round: string) => Promise<RoundBlock | null>,
    ordsett: Ordsett,
  ) {
    const ref = h.ref as Record<string, string>;
    let title: string | null = null;
    if (h.kind === 'theme' && ref.round && ref.theme) {
      const theme = (await block(ref.round))?.themes.find((t) => t.id === ref.theme);
      if (theme && theme.zone !== null) title = themeTitle(theme.label, theme.zone, ordsett);
    } else if (h.kind === 'finding' && ref.finding) {
      const round = await this.rounds.roundOfFinding(client.id, ref.finding);
      const found = round ? (await block(round))?.findings.find((f) => f.id === ref.finding) : null;
      // As the report writes a finding: its numbers, then the text («3 av 6 veit ikkje …»).
      title = found ? `${found.tal} ${found.text}` : null;
    } else if (h.kind === 'interview' && ref.interview && ref.question) {
      const q = await this.interviews.question(client.id, ref.interview, ref.question);
      title = q.status === 'ok' ? q.question.text : null;
    }
    if (h.kind === 'document') title = h.document?.name ?? null;
    if (h.kind === 'tech' && ref.tech)
      title = (await this.reports.sources.techFinding(client.id, ref.tech))?.title ?? null;
    return highlightView(h, title);
  }

  /** The default level of a source, after checking it is this client's and may be marked. */
  private async levelOf(client: Client, input: MarkInput): Promise<Level> {
    if (input.kind === 'theme') {
      const r = await this.rounds.block(input.ref.round, client);
      if (r.status === 'missing') throw new NotFoundException(NO_ROUND);
      if (r.status === 'unreleased') throw new BadRequestException(UNRELEASED);
      const theme = r.block.themes.find((t) => t.id === input.ref.theme);
      if (!theme) throw new NotFoundException('Temaet finst ikkje i runden.');
      if (theme.zone === null)
        throw new BadRequestException(
          `Temaet er skjult: færre enn ${this.privacy.minimumGroupSize} svar. Det kan ikkje takast med.`,
        );
      return ZONE_LEVEL[theme.zone] ?? 'bor';
    }
    if (input.kind === 'finding') {
      const round = await this.rounds.roundOfFinding(client.id, input.ref.finding);
      if (!round) throw new NotFoundException('Funnet finst ikkje for denne kunden.');
      const r = await this.rounds.block(round, client);
      if (r.status !== 'ok') throw new BadRequestException(UNRELEASED);
      const finding = r.block.findings.find((f) => f.id === input.ref.finding);
      if (!finding)
        throw new NotFoundException('Funnet er ikkje med i det publiserte resultatet for kunden.');
      return FINDING_LEVEL[finding.level];
    }
    if (input.kind === 'tech') {
      const finding = await this.reports.sources.techFinding(client.id, input.ref.tech);
      if (!finding)
        throw new NotFoundException('Funnet finst ikkje i ein ferdig teknisk gjennomgang.');
      return PRIORITY_LEVEL[finding.priority] ?? 'bor';
    }
    const q = await this.interviews.question(client.id, input.ref.interview, input.ref.question);
    if (q.status === 'ok') return RATING_LEVEL[q.question.rating];
    if (q.status === 'missing')
      throw new NotFoundException('Spørsmålet finst ikkje i ein samtale med denne kunden.');
    throw new BadRequestException(
      q.status === 'not_done' ? 'Samtalen er ikkje fullført.' : 'Spørsmålet har inga vurdering.',
    );
  }

  /** The key and the level a mark of this source gets, after checking that it may be marked; writes nothing. */
  async checked(client: Client, input: MarkInput) {
    return { input, source: sourceOf(input), level: await this.levelOf(client, input) };
  }

  /** Marks what was checked, inside the caller's transaction. Returns the highlight of each, made now or
   * before, in the order given. */
  async markAll(
    tx: Prisma.TransactionClient,
    client: Client,
    rows: readonly { input: MarkInput; source: string; level: Level }[],
    actor: Actor,
  ): Promise<string[]> {
    if (!rows.length) return [];
    // One moment after the other, in the order given: the report puts equals in the order they were chosen, and
    // «det viktigaste først» must not be a matter of chance.
    const first = Date.now();
    const made = await tx.clientHighlight.createManyAndReturn({
      data: rows.map(({ input, source, level }, i) => ({
        created_at: new Date(first + i),
        client_id: client.id,
        kind: input.kind,
        source,
        ref: input.ref,
        level,
        created_by: actor.name,
      })),
      skipDuplicates: true,
      select: { id: true, kind: true, level: true, ref: true },
    });
    for (const row of made)
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.highlight.create',
          target: `client:${client.id}`,
          details: {
            highlight: row.id,
            kind: row.kind,
            ref: row.ref as Prisma.InputJsonValue,
            level: row.level,
          },
        },
      });
    const all = await tx.clientHighlight.findMany({
      where: {
        client_id: client.id,
        OR: rows.map(({ input, source }) => ({ kind: input.kind, source })),
      },
      select: { id: true, kind: true, source: true },
    });
    const byKey = new Map(all.map((h) => [`${h.kind}:${h.source}`, h.id]));
    return rows.map(({ input, source }) => byKey.get(`${input.kind}:${source}`)!);
  }

  /** «Høgdepunkt» on: one row per client, kind and source; a second mark returns the first. */
  async mark(id: string, input: MarkInput, actor: Actor) {
    const client = await this.client(id);
    const level = await this.levelOf(client, input);
    const source = sourceOf(input);
    const key = { client_id: client.id, kind: input.kind, source };
    const existing = await this.prisma.clientHighlight.findUnique({
      where: { client_id_kind_source: key },
    });
    if (existing) return { id: existing.id, level: existing.level, created: false };
    try {
      const made = await this.prisma.$transaction(async (tx) => {
        const row = await tx.clientHighlight.create({
          data: { ...key, ref: input.ref, level, created_by: actor.name },
        });
        await tx.auditLog.create({
          data: {
            who: actor.audit,
            what: 'insight.highlight.create',
            target: `client:${client.id}`,
            details: { highlight: row.id, kind: input.kind, ref: input.ref, level },
          },
        });
        return row;
      });
      this.events.changed('innsikt');
      return { id: made.id, level: made.level, created: true };
    } catch (e) {
      // Two marks at once: the unique constraint keeps one, and both get it.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const row = await this.prisma.clientHighlight.findUniqueOrThrow({
          where: { client_id_kind_source: key },
        });
        return { id: row.id, level: row.level, created: false };
      }
      throw e;
    }
  }

  /** «Høgdepunkt» off. */
  async unmark(id: string, highlight: string, actor: Actor, confirm?: string) {
    const client = await this.client(id);
    const removed = await this.prisma.$transaction(async (tx) => {
      // The report first, as every save of it does: two of them never wait for each other.
      await tx.$queryRaw`SELECT id FROM client_report WHERE client_id = ${client.id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM client_highlight WHERE id = ${highlight}::uuid AND client_id = ${client.id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM client_report_item WHERE highlight_id = ${highlight}::uuid FOR UPDATE`;
      const row = await tx.clientHighlight.findFirst({
        include: { item: true },
        where: { id: highlight, client_id: client.id },
      });
      if (!row) return null;
      const check = edits(row.item);
      if (check && check.version !== confirm)
        throw new ConflictException(
          'Punktet har endringar. Les gjennom og stadfest før du slettar.',
        );
      await dropFindings(tx, [client.id], () =>
        tx.clientHighlight.delete({ where: { id: row.id } }),
      );
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.highlight.delete',
          target: `client:${client.id}`,
          details: { highlight: row.id, kind: row.kind as Kind },
        },
      });
      return row.id;
    });
    if (!removed) throw new NotFoundException('Funnet finst ikkje lenger.');
    this.events.changed('innsikt');
    return { id: removed };
  }
}
