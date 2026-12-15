// Seminars for the admin (3.1): list, one seminar, create and change. A seminar carries no
// personal data; its participants are counted (per company, no names) through privacy. Every
// change is in AuditLog, the registration code only as a hash prefix (ADR-009).
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { PrivacyService, type PrivacySession } from '../privacy/privacy.service.js';
import { codeHash, issueCode } from '../rounds/codes.js';
import { materialsOf } from './materials.service.js';
import type { ContactInput, NewContactInput, SeminarInput } from './seminar-input.js';
import { presenterWindow } from '../live/window.js';
import { osloInstant, osloParts, whenText } from './when.js';
import { reopenForSeminar } from '../interviews/interview-actions.js';

const include = { clients: { include: { client: true } } } as const;
export type SeminarRow = Prisma.SeminarGetPayload<{ include: typeof include }>;

/** Origin of the public pages (PUBLIC_URL); without it no link can be made. */
export function publicOrigin(): URL | null {
  try {
    const u = new URL(process.env.PUBLIC_URL ?? '');
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}
export function registrationLink(code: string): string | null {
  const origin = publicOrigin();
  return origin ? `${origin.origin}/s?c=${code}` : null;
}

/** Topic of the language, nynorsk when there is no English text. */
export const topicOf = (s: { topic_nn: string; topic_en: string | null }, lang: string) =>
  lang === 'en' && s.topic_en ? s.topic_en : s.topic_nn;

@Injectable()
export class SeminarsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
    private readonly events: EventsService,
  ) {}

  view(
    s: SeminarRow,
    counts = { total: 0, companies: [] as { company: string; n: number }[], other: 0 },
    now = new Date(),
  ) {
    const start = osloParts(s.starts_at),
      end = osloParts(s.ends_at);
    return {
      id: s.id,
      topic_nn: s.topic_nn,
      topic_en: s.topic_en,
      date: start.date,
      start: start.time,
      end: end.time,
      when: whenText(s.starts_at, s.ends_at, 'nn'),
      starts_at: s.starts_at.toISOString(),
      ends_at: s.ends_at.toISOString(),
      place: s.place,
      format: s.format,
      languages: s.required_languages,
      clients: s.clients
        .map((c) => ({ id: c.client.id, name: c.client.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'nb')),
      link: registrationLink(s.code),
      status: now < s.ends_at ? ('planned' as const) : ('held' as const),
      registrations: counts,
    };
  }

  async list(now = new Date()) {
    const seminars = await this.prisma.seminar.findMany({
      include,
      orderBy: { starts_at: 'desc' },
    });
    const counts = await this.privacy.participants.counts(
      this.prisma,
      seminars.map((s) => s.id),
    );
    // Coming seminars first (soonest on top), then those held (latest on top).
    const coming = seminars.filter((s) => now < s.ends_at).reverse(),
      held = seminars.filter((s) => now >= s.ends_at);
    return {
      seminars: [...coming, ...held].map((s) => this.view(s, counts[s.id], now)),
      contacts_to_review: await this.privacy.participants.reviewCount(this.prisma),
    };
  }

  async row(id: string): Promise<SeminarRow> {
    const s = await this.prisma.seminar.findUnique({ where: { id }, include });
    if (!s) throw new NotFoundException('Seminaret finst ikkje.');
    return s;
  }

  async get(id: string, now = new Date()) {
    const s = await this.row(id);
    const counts = await this.privacy.participants.counts(this.prisma, [id]);
    const findings = await this.prisma.findingStatus.findMany({
      where: { seminar_id: id },
      orderBy: { changed_at: 'asc' },
      select: {
        finding_id: true,
        status: true,
        changed_at: true,
        finding: { select: { rule_key: true, round_id: true, client_id: true } },
      },
    });
    return {
      ...this.view(s, counts[id], now),
      materials: await materialsOf(this.prisma, id),
      findings: findings.map((f) => ({
        id: f.finding_id,
        status: f.status,
        rule_key: f.finding.rule_key,
        round: f.finding.round_id,
        client: f.finding.client_id,
        changed_at: f.changed_at.toISOString(),
      })),
    };
  }

  /** Names, companies and e-mail of one seminar (class `rows` for seminars: AuditLog). */
  async participants(id: string, session: PrivacySession | undefined) {
    await this.row(id);
    return { rows: await this.privacy.participants.list(this.prisma, id, session) };
  }

  /** «Fjern påmelding» (AuditLog); the contact stays. */
  async removeRegistration(
    seminar: string,
    registration: string,
    session: PrivacySession | undefined,
  ) {
    if (
      !(await this.privacy.participants.removeRegistration(
        this.prisma,
        seminar,
        registration,
        session,
      ))
    )
      throw new NotFoundException('Påmeldinga finst ikkje.');
    return { ok: true };
  }

  /** Contacts marked by the yearly check (AuditLog). */
  async contactsToReview(session: PrivacySession | undefined) {
    return { rows: await this.privacy.participants.reviewList(this.prisma, session) };
  }

  /** A customer by id; the technical client of live polls (3.4) is nobody's customer. */
  private async requireClient(id: string) {
    const client = await this.prisma.client.findUnique({ where: { id }, select: { kind: true } });
    if (client?.kind !== 'client') throw new NotFoundException('Kunden finst ikkje.');
  }

  /** How many contacts a client has (the client page, 2.17): numbers only, no names. */
  async clientContactCount(client: string) {
    await this.requireClient(client);
    return this.privacy.participants.clientCount(this.prisma, client);
  }

  /** Names and e-mail of a client's contacts (the client page, 2.17), on request (AuditLog). */
  async clientContacts(client: string, session: PrivacySession | undefined) {
    await this.requireClient(client);
    return { rows: await this.privacy.participants.clientList(this.prisma, client, session) };
  }

  /**
   * Vardahei enters the client's contact person (wave A): the company follows the client, and the
   * contact is kept on the relationship, never on a consent. A known e-mail is refused — that
   * contact is corrected instead, so one person never becomes two rows.
   */
  async createContact(input: NewContactInput, session: PrivacySession | undefined) {
    const client = await this.prisma.client.findUnique({ where: { id: input.client } });
    if (client?.kind !== 'client') throw new BadRequestException('Kunden finst ikkje.');
    const made = await this.privacy.participants.createForClient(
      this.prisma,
      { ...input, company: client.name },
      session,
    );
    if (!made)
      throw new ConflictException(
        'Det finst alt ein kontakt med den e-posten. Rett den kontakten i staden.',
      );
    return { ok: true };
  }

  /** The admin corrects name, role and company of a contact (the public form never does). */
  async updateContact(contact: string, input: ContactInput, session: PrivacySession | undefined) {
    let company = input.company ?? '';
    if (input.client !== null) {
      const client = await this.prisma.client.findUnique({ where: { id: input.client } });
      // The technical client of live polls (3.4) is nobody's company.
      if (client?.kind !== 'client') throw new BadRequestException('Kunden finst ikkje.');
      company = client.name;
    }
    const change = {
      name: input.name,
      company,
      client: input.client,
      ...(input.role === undefined ? {} : { role: input.role }),
      withdraw_invite: input.withdraw_invite,
    };
    if (!(await this.privacy.participants.update(this.prisma, contact, change, session)))
      throw new NotFoundException('Kontakten finst ikkje.');
    return { ok: true };
  }

  /** «Stadfest valde» in the yearly check (wave B): several contacts in one press. */
  async confirmContacts(contacts: readonly string[], session: PrivacySession | undefined) {
    return { confirmed: await this.privacy.participants.confirmMany(this.prisma, contacts, session) };
  }

  async confirmContact(contact: string, session: PrivacySession | undefined) {
    if (!(await this.privacy.participants.confirm(this.prisma, contact, session)))
      throw new NotFoundException('Kontakten finst ikkje.');
    return { ok: true };
  }

  private async requireClients(tx: Prisma.TransactionClient, ids: readonly string[]) {
    // Customers only: the technical client of live polls (3.4) is never one of them, and an
    // archived client (wave B) takes part in nothing new until someone takes it back.
    const where = { id: { in: [...ids] }, kind: 'client', archived_at: null };
    if ((await tx.client.count({ where })) !== ids.length)
      throw new BadRequestException('Ein av kundane finst ikkje eller er arkivert.');
  }

  private fields(input: SeminarInput) {
    return {
      topic_nn: input.topic_nn,
      topic_en: input.topic_en,
      starts_at: osloInstant(input.date, input.start),
      ends_at: osloInstant(input.date, input.end),
      place: input.place,
      format: input.format,
      required_languages: input.languages,
    };
  }

  /** Prisma errors may contain the arguments (the code); none of them reaches the logger. What is saved
   * reaches the screens the others have open, also an edit of the same seminar (14.12). */
  private async guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      const result = await work();
      this.events.changed('seminars');
      return result;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Seminaret kunne ikkje lagrast. Prøv igjen.');
    }
  }

  create(input: SeminarInput, who: string): Promise<string> {
    const code = issueCode();
    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await this.requireClients(tx, input.clients);
        const s = await tx.seminar.create({
          data: {
            ...this.fields(input),
            code,
            code_hash: codeHash(code),
            created_by: who,
            clients: { create: input.clients.map((client_id) => ({ client_id })) },
          },
        });
        await tx.auditLog.create({
          data: {
            who,
            what: 'seminars.create',
            target: `seminar:${s.id}`,
            details: { hash: codeHash(code).slice(0, 12), clients: input.clients.length },
          },
        });
        return s.id;
      }),
    );
  }

  /** «Ny lenkje» (ADR-009): a new code; the old one stops at once and gets «Lenkja er bytt ut»
   * (hash history). Invitations already sent, printed posters and the links in the calendars of
   * those registered stop working too — the admin is warned before. AuditLog has hash prefixes. */
  reissue(id: string, who: string) {
    const code = issueCode();
    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM seminar WHERE id = ${id}::uuid FOR UPDATE`;
        const old = await tx.seminar.findUnique({ where: { id } });
        if (!old) throw new NotFoundException('Seminaret finst ikkje.');
        await tx.revokedSeminarCode.create({ data: { code_hash: old.code_hash, seminar_id: id } });
        const hash = codeHash(code);
        await tx.seminar.update({ where: { id }, data: { code, code_hash: hash } });
        await tx.auditLog.create({
          data: {
            who,
            what: 'seminars.code.reissue',
            target: `seminar:${id}`,
            details: { hash: hash.slice(0, 12), old: old.code_hash.slice(0, 12) },
          },
        });
        return { id, link: registrationLink(code) };
      }),
    );
  }

  /**
   * «Slett seminaret»: a seminar that has not ended is removed with its registrations, materials and
   * links (AuditLog keeps the topic and the number registered, never a name). Findings taken up in it
   * become open again, and so do the actions of conversations taken up in it (2.22b). A held seminar,
   * or one whose rounds were opened, stays: its answers belong to the rounds. Rounds still in draft are
   * left as they are.
   */
  remove(id: string, who: string, now = new Date()) {
    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM seminar WHERE id = ${id}::uuid FOR UPDATE`;
        const s = await tx.seminar.findUnique({
          where: { id },
          include: { round_before: true, round_live: true, round_after: true },
        });
        if (!s) throw new NotFoundException('Seminaret finst ikkje.');
        if (s.ends_at <= now)
          throw new ConflictException('Seminaret er halde og kan ikkje slettast.');
        if ([s.round_before, s.round_live, s.round_after].some((r) => r && r.status !== 'draft'))
          throw new ConflictException('Ein runde til seminaret er opna og kan ikkje slettast.');
        const registrations = (await this.privacy.participants.counts(tx, [id]))[id]?.total ?? 0;
        // «In seminar» goes back to open; a finding closed in it stays closed, without the link.
        const reopened = await tx.findingStatus.updateMany({
          where: { seminar_id: id, status: 'in_seminar' },
          data: { status: 'open', seminar_id: null, changed_by: who, changed_at: now },
        });
        await tx.findingStatus.updateMany({
          where: { seminar_id: id },
          data: { seminar_id: null, changed_by: who, changed_at: now },
        });
        // The actions of conversations taken up in it likewise (Samtalar 2.22b), through their module.
        const actions = await reopenForSeminar(tx, id, who, now);
        await tx.seminar.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            who,
            what: 'seminars.delete',
            target: `seminar:${id}`,
            details: {
              topic: s.topic_nn,
              registrations,
              findings_reopened: reopened.count,
              actions_reopened: actions,
            },
          },
        });
        return { id, registrations, findings_reopened: reopened.count, actions_reopened: actions };
      }),
    );
  }

  update(id: string, input: SeminarInput, who: string): Promise<string> {
    return this.guarded(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM seminar WHERE id = ${id}::uuid FOR UPDATE`;
        const old = await tx.seminar.findUnique({ where: { id } });
        if (!old) throw new NotFoundException('Seminaret finst ikkje.');
        await this.requireClients(tx, input.clients);
        const next = this.fields(input);
        // A calendar program replaces the event only when the sequence grows (RFC 5545).
        const moved =
          old.starts_at.getTime() !== next.starts_at.getTime() ||
          old.ends_at.getTime() !== next.ends_at.getTime() ||
          old.place !== next.place ||
          old.topic_nn !== next.topic_nn ||
          old.topic_en !== next.topic_en;
        await tx.seminarClient.deleteMany({ where: { seminar_id: id } });
        await tx.seminar.update({
          where: { id },
          data: {
            ...next,
            sequence: moved ? old.sequence + 1 : old.sequence,
            clients: { create: input.clients.map((client_id) => ({ client_id })) },
          },
        });
        // The phones' link of the live poll (3.4) ends with the presenter window: it moves along.
        if (old.round_live_id !== null)
          await tx.roundClient.updateMany({
            where: { round_id: old.round_live_id },
            data: { code_expires_at: presenterWindow(next).to },
          });
        await tx.auditLog.create({
          data: { who, what: 'seminars.update', target: `seminar:${id}`, details: { moved } },
        });
        return id;
      }),
    );
  }
}
