import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MetricsService } from '../metrics/metrics.service.js';
import { PrivacyService } from '../privacy/privacy.service.js';
import { CodesService, deadlineExpiry } from './codes.js';

/** A seminar live poll is led from its seminar (3.4), never through the round admin. */
const LIVE_ROUND = 'Live-spørsmåla blir styrte frå seminaret.';
/** The technical client of live polls (3.4) takes part in no survey. */
const NOT_A_CUSTOMER = 'Vel ein av kundane.';
/** An archived client (wave B) takes part in nothing new until someone takes it back. */
const ARCHIVED = 'Kunden er arkivert. Hent han attende først.';
/** A deadline is a day people can still answer on: today or later. */
const PAST = 'Vel ein frist i dag eller seinare.';

export interface NewRound {
  name: string;
  template_version_id: string;
}
export interface NewRoundClient {
  client_id: string;
  /** No longer kept (01.12): a new round client has no head count; the field is passed over. */
  population_snapshot?: unknown;
  deadline: string;
}

@Injectable()
export class RoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: CodesService,
    private readonly metrics: MetricsService,
    private readonly events: EventsService,
    private readonly privacy: PrivacyService,
  ) {}

  private async changed<T>(operation: Promise<T>): Promise<T> {
    const result = await operation;
    this.events.changed('rounds');
    this.events.changed('progress');
    return result;
  }

  private async audit(tx: Prisma.TransactionClient, who: string, action: string, target: string) {
    await tx.auditLog.create({ data: { who, what: `rounds.${action}`, target } });
  }

  private async published(tx: Prisma.TransactionClient, id: string) {
    const version = await tx.templateVersion.findUnique({
      where: { id },
      include: { template: { select: { audience: true } } },
    });
    if (version?.status !== 'published')
      throw new BadRequestException('Vel ein publisert versjon.');
    // A conversation guide (2.20) is filled in by Vardahei in «Samtalar»; no respondent gets it.
    if (version.template.audience === 'interview')
      throw new BadRequestException('Ein samtaleguide blir brukt i ein samtalerunde, ikkje i ei undersøking.');
    return version;
  }

  private async lockRound(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM round WHERE id = ${id}::uuid FOR UPDATE`;
    const round = await tx.round.findUnique({ where: { id } });
    if (round === null) throw new NotFoundException('Runden finst ikkje.');
    if (round.type === 'live') throw new ConflictException(LIVE_ROUND);
    return round;
  }

  private async lockClient(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.roundClient.findUnique({ where: { id } });
    if (found === null) throw new NotFoundException('Kartlegginga finst ikkje.');
    const round = await this.lockRound(tx, found.round_id);
    await tx.$queryRaw`SELECT id FROM round_client WHERE id = ${id}::uuid FOR UPDATE`;
    const rc = await tx.roundClient.findUniqueOrThrow({ where: { id } });
    return { round, rc };
  }

  create(input: NewRound, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        await this.published(tx, input.template_version_id);
        const round = await tx.round.create({ data: { ...input, type: 'regular' } });
        await this.audit(tx, who, 'create', `round:${round.id}`);
        return round;
      }),
    );
  }

  /** 3.8: a survey after a seminar is for clients of the seminar, from a version made for
   * clients, and the seminar has no «Etter» yet (the seminar row stays locked until commit). */
  private async afterSeminar(
    tx: Prisma.TransactionClient,
    seminar: string,
    template: string,
    clients: readonly NewRoundClient[],
  ) {
    await tx.$queryRaw`SELECT id FROM seminar WHERE id = ${seminar}::uuid FOR UPDATE`;
    const s = await tx.seminar.findUnique({
      where: { id: seminar },
      include: { clients: { select: { client_id: true } } },
    });
    if (s === null) throw new NotFoundException('Seminaret finst ikkje.');
    if (s.round_after_id !== null)
      throw new ConflictException(
        'Seminaret har alt ei undersøking etter. Ta bort koplinga først.',
      );
    const own = new Set(s.clients.map((c) => c.client_id));
    if (clients.some((c) => !own.has(c.client_id)))
      throw new BadRequestException('Vel berre kundar som er med på seminaret.');
    const t = await tx.surveyTemplate.findUnique({ where: { id: template } });
    if (t?.audience === 'seminar_live')
      throw new BadRequestException('Vel eit skjema for kundane, ikkje eit for live-spørsmål.');
  }

  async launch(
    input: NewRound & { clients: NewRoundClient[]; open: boolean; seminar?: string | undefined },
    who: string,
  ) {
    const seminar = input.seminar;
    const result = await this.changed(
      this.prisma.$transaction(async (tx) => {
        const version = await this.published(tx, input.template_version_id);
        if (new Set(input.clients.map((c) => c.client_id)).size !== input.clients.length)
          throw new BadRequestException('Vel kvar kunde berre éin gong.');
        if (seminar !== undefined)
          await this.afterSeminar(tx, seminar, version.template_id, input.clients);
        const round = await tx.round.create({
          data: {
            name: input.name,
            template_version_id: version.id,
            type: seminar === undefined ? 'regular' : 'post_seminar',
          },
        });
        const ids: string[] = [];
        for (const item of input.clients) {
          const client = await tx.client.findUnique({ where: { id: item.client_id } });
          if (!client) throw new NotFoundException('Kunden finst ikkje.');
          if (client.kind !== 'client') throw new BadRequestException(NOT_A_CUSTOMER);
          if (client.archived_at !== null) throw new BadRequestException(ARCHIVED);
          // A deadline that has passed is refused when the round is made, not first when the client is
          // opened: the form has the date field in front of it then, the round page has it far away.
          const deadline = new Date(item.deadline);
          if (deadlineExpiry(deadline) <= new Date())
            throw new BadRequestException(`Fristen for ${client.name} har gått ut. ${PAST}`);
          const rc = await tx.roundClient.create({
            data: {
              round_id: round.id,
              client_id: client.id,
              deadline,
            },
          });
          ids.push(rc.id);
          await this.audit(tx, who, 'client.add', `round_client:${rc.id}`);
        }
        if (input.open) {
          await tx.round.update({
            where: { id: round.id },
            data: {
              status: 'open',
              identification: version.identification,
              opened_at: new Date(),
            },
          });
          for (const id of ids) {
            await tx.roundClient.update({ where: { id }, data: { status: 'open' } });
            await this.codes.issue(tx, id, who);
            await this.audit(tx, who, 'client.open', `round_client:${id}`);
          }
        }
        await this.audit(tx, who, 'launch', `round:${round.id}`);
        if (seminar !== undefined) {
          await tx.seminar.update({ where: { id: seminar }, data: { round_after_id: round.id } });
          await tx.auditLog.create({
            data: {
              who,
              what: 'seminars.rounds.after',
              target: `seminar:${seminar}`,
              details: { round: round.id, previous: null, launched: true },
            },
          });
        }
        // Invitation endpoint is the only surface the wizard uses to retrieve bearer links.
        return { id: round.id, round_client_ids: ids, status: input.open ? 'open' : 'draft' };
      }),
    );
    if (seminar !== undefined) {
      this.events.changed('seminars');
      this.events.changed('responses');
    }
    return result;
  }

  setVersion(id: string, version: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const round = await this.lockRound(tx, id);
        if (round.status !== 'draft') throw new ConflictException('Runden er allereie opna.');
        await this.published(tx, version);
        const updated = await tx.round.update({
          where: { id },
          data: { template_version_id: version },
        });
        await this.audit(tx, who, 'version', `round:${id}`);
        return updated;
      }),
    );
  }

  addClient(id: string, input: NewRoundClient, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const round = await this.lockRound(tx, id);
        if (!['draft', 'open'].includes(round.status))
          throw new ConflictException('Runden er avslutta.');
        const client = await tx.client.findUnique({ where: { id: input.client_id } });
        if (!client) throw new NotFoundException('Kunden finst ikkje.');
        if (client.kind !== 'client') throw new BadRequestException(NOT_A_CUSTOMER);
        if (client.archived_at !== null) throw new BadRequestException(ARCHIVED);
        if (
          await tx.roundClient.findUnique({
            where: { round_id_client_id: { round_id: id, client_id: input.client_id } },
          })
        )
          throw new ConflictException('Kunden er allereie med i runden.');
        if (deadlineExpiry(new Date(input.deadline)) <= new Date())
          throw new BadRequestException(PAST);
        const rc = await tx.roundClient.create({
          data: {
            client_id: input.client_id,
            round_id: id,
            deadline: new Date(input.deadline),
          },
        });
        await this.audit(tx, who, 'client.add', `round_client:${rc.id}`);
        return rc;
      }),
    );
  }

  /**
   * Takes a client back out of a round (wave B): a client picked by mistake, or one that is not
   * taking part after all. Only while nothing is lost by it — no answer, no started session and no
   * released cell — and only while the round is still running; a closed round is history. The code
   * of the client goes with it, so the link stops working.
   */
  removeClient(id: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc, round } = await this.lockClient(tx, id);
        if (!['draft', 'open'].includes(round.status))
          throw new ConflictException('Runden er avslutta.');
        if ((await this.privacy.roundClientTraces(tx, id)) > 0)
          throw new ConflictException(
            'Kunden har alt svar eller aktivitet i runden. Steng han for svar i staden.',
          );
        const client = await tx.client.findUnique({
          where: { id: rc.client_id },
          select: { name: true },
        });
        await tx.revokedRoundCode.deleteMany({ where: { round_client_id: id } });
        await tx.roundClient.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            who,
            what: 'rounds.client.remove',
            target: `round:${round.id}`,
            details: { client: client?.name ?? '' },
          },
        });
        return { id };
      }),
    );
  }

  /**
   * A new name for a round (01.12): until now the name given at the start stood for good, and five
   * rounds of the same survey all read «Tilsettundersøkelse». The name reaches the client's report, so
   * the journal keeps the old one. Any status: a closed round's report is read under its name too.
   */
  rename(id: string, name: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM round WHERE id = ${id}::uuid FOR UPDATE`;
        const before = await tx.round.findUnique({ where: { id }, select: { name: true } });
        if (before === null) throw new NotFoundException('Runden finst ikkje.');
        if (before.name === name) return { id, name };
        await tx.round.update({ where: { id }, data: { name } });
        await tx.auditLog.create({
          data: {
            who,
            what: 'rounds.rename',
            target: `round:${id}`,
            details: { from: before.name, to: name },
          },
        });
        return { id, name };
      }),
    );
  }

  /**
   * Deletes a round nothing hangs on (wave B): one made by mistake, before any client was added.
   * A round with clients, released numbers or a seminar that points at it stays.
   */
  remove(id: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const round = await this.lockRound(tx, id);
        if (round.status !== 'draft')
          throw new ConflictException('Berre ein runde som ikkje er opna, kan slettast.');
        if ((await this.privacy.roundTraces(tx, id)) > 0)
          throw new ConflictException(
            'Runden har kundar, tal eller eit seminar som peikar på han, og kan ikkje slettast.',
          );
        await tx.round.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            who,
            what: 'rounds.remove',
            target: `round:${id}`,
            details: { name: round.name },
          },
        });
        return { id };
      }),
    );
  }

  openClient(id: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc, round } = await this.lockClient(tx, id);
        if (rc.status !== 'draft' || !['draft', 'open'].includes(round.status))
          throw new ConflictException('Kartlegginga kan ikkje opnast.');
        if (rc.deadline === null || deadlineExpiry(rc.deadline) <= new Date())
          throw new BadRequestException(PAST);
        if (round.template_version_id === null) throw new BadRequestException('Vel ein versjon.');
        const version = await this.published(tx, round.template_version_id);
        if (round.status === 'draft')
          await tx.round.update({
            where: { id: round.id },
            data: {
              status: 'open',
              identification: version.identification,
              opened_at: new Date(),
            },
          });
        await tx.roundClient.update({ where: { id }, data: { status: 'open' } });
        const issued = await this.codes.issue(tx, id, who);
        await this.audit(tx, who, 'client.open', `round_client:${id}`);
        return issued;
      }),
    );
  }

  closeClient(id: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc } = await this.lockClient(tx, id);
        if (rc.status !== 'open') throw new ConflictException('Kartlegginga er ikkje open.');
        const updated = await tx.roundClient.update({ where: { id }, data: { status: 'closed' } });
        await this.audit(tx, who, 'client.close', `round_client:${id}`);
        return updated;
      }),
    );
  }

  setDeadline(id: string, deadline: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc, round } = await this.lockClient(tx, id);
        if (!['draft', 'open'].includes(rc.status) || !['draft', 'open'].includes(round.status))
          throw new ConflictException('Kartlegginga er avslutta.');
        const day = new Date(deadline);
        const updated = await tx.roundClient.update({
          where: { id },
          data: {
            deadline: day,
            code_expires_at: rc.code_hash === null ? null : deadlineExpiry(day),
          },
        });
        await this.audit(tx, who, 'client.deadline', `round_client:${id}`);
        return updated;
      }),
    );
  }

  /**
   * What went out by hand (2.18): the invitation, the last reminder or the report, with when and by
   * whom; `sent: false` takes a mark back. Varde sends nothing itself. Each change is in AuditLog.
   */
  markSent(id: string, kind: 'invitation' | 'reminder' | 'report', sent: boolean, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc: before, round } = await this.lockClient(tx, id);
        // An invitation or reminder needs a link (the client was opened); a report a closed round.
        if (kind !== 'report' && before.status === 'draft')
          throw new ConflictException('Kunden er ikkje opna for svar enno.');
        if (kind === 'report' && !['closed', 'archived'].includes(round.status))
          throw new ConflictException('Rapporten kjem når runden er avslutta.');
        const marked =
          kind === 'invitation'
            ? before.invitation_sent_at
            : kind === 'reminder'
              ? before.reminder_sent_at
              : before.report_sent_at;
        const at = sent ? new Date() : null;
        const by = sent ? who : null;
        const data =
          kind === 'invitation'
            ? { invitation_sent_at: at, invitation_sent_by: by }
            : kind === 'reminder'
              ? { reminder_sent_at: at, reminder_sent_by: by }
              : { report_sent_at: at, report_sent_by: by };
        // Taking back a mark that is not there changes nothing and is not logged.
        const rc =
          !sent && marked === null ? before : await tx.roundClient.update({ where: { id }, data });
        if (sent || marked !== null)
          await tx.auditLog.create({
            data: {
              who,
              what: sent ? 'rounds.client.sent' : 'rounds.client.unsent',
              target: `round_client:${id}`,
              details: { kind },
            },
          });
        return {
          id,
          invitation_sent_at: rc.invitation_sent_at,
          reminder_sent_at: rc.reminder_sent_at,
          report_sent_at: rc.report_sent_at,
        };
      }),
    );
  }

  reissue(id: string, who: string) {
    return this.changed(
      this.prisma.$transaction(async (tx) => {
        const { rc, round } = await this.lockClient(tx, id);
        if (rc.status !== 'open' || round.status !== 'open')
          throw new ConflictException('Kartlegginga er ikkje open.');
        const issued = await this.codes.issue(tx, id, who);
        // The old link stops working: what was sent with it has to go out again (2.18).
        await tx.roundClient.update({
          where: { id },
          data: {
            invitation_sent_at: null,
            invitation_sent_by: null,
            reminder_sent_at: null,
            reminder_sent_by: null,
          },
        });
        return issued;
      }),
    );
  }

  async close(id: string, who: string) {
    await this.prisma.$transaction(async (tx) => {
      const round = await this.lockRound(tx, id);
      if (!['open', 'closed'].includes(round.status))
        throw new ConflictException('Runden er ikkje open.');
      // Repeating close retries a failed release; committed snapshots remain protected by privacy.
      if (round.status === 'open') {
        await tx.roundClient.updateMany({ where: { round_id: id }, data: { status: 'closed' } });
        await tx.round.update({ where: { id }, data: { status: 'closed', closed_at: new Date() } });
        await this.audit(tx, who, 'close', `round:${id}`);
      }
    });
    this.events.changed('rounds');
    this.events.changed('progress');
    return this.metrics.releaseRound(id, { type: 'auto', who: 'system' });
  }

  async release(id: string, who: string) {
    const round = await this.prisma.round.findUnique({ where: { id } });
    if (round === null) throw new NotFoundException('Runden finst ikkje.');
    if (round.type === 'live') throw new ConflictException(LIVE_ROUND);
    if (!['open', 'closed'].includes(round.status))
      throw new ConflictException('Runden er ikkje opna.');
    const result = await this.metrics.releaseRound(id, { type: 'manual', who });
    await this.audit(this.prisma, who, 'release', `round:${id}`);
    return result;
  }
}
