// Seminar participants (3.1, ADR-017 classes `contact` and `registration`): the only read and
// write path of Contact and Registration (lint varde/privacy-only-release). Names, companies and
// e-mail leave only through `list`, `reviewList` and `clientList` (the client page, 2.17): admin
// session, AuditLog first in the same transaction (class `rows`). Reports, archives, exports, the
// assistant and Atlas never see them; counts carry no names. Via `PrivacyService.participants`.
import type { Prisma } from '@prisma/client';
import { auditWho } from '../auth/audit-who.js';
import type { RowsDb } from './rows.js';
import type { DeletionPreview } from '../retention/deletion-preview.js';
import { type PrivacySession, UnauthorizedError } from './types.js';

export const PARTICIPANTS_AUDIT = 'privacy.participants';
export type ParticipantLang = 'nn' | 'en';

export interface ParticipantInput {
  seminar: string;
  name: string;
  /** Normalized: trimmed, lower case. */
  email: string;
  /** The chosen client's name or the person's own text. */
  company: string;
  client: string | null;
  lang: ParticipantLang;
  /** The required consent: storing name, company and e-mail for this registration. */
  consent_version: string;
  /** The optional consent to invitations to later seminars, if ticked. */
  invite_version: string | null;
}
export interface ParticipantRow {
  registration: string;
  contact: string;
  name: string;
  company: string;
  client: string | null;
  /** What the person does at the client; empty until an admin writes it. */
  role: string | null;
  email: string;
  lang: string;
  registered_at: string;
  /** Has consented to invitations to later seminars. */
  invite: boolean;
}
/** An admin's correction of a contact (3a): name and company, and the withdrawal of the consent
 * to invitations. An admin never gives that consent: only the person does, on the form. */
export interface ContactChange {
  name: string;
  company: string;
  client: string | null;
  /** What the person does at the client; left out means the role stays as it is. */
  role?: string | null;
  withdraw_invite: boolean;
}
export interface ContactReviewRow {
  id: string;
  name: string;
  company: string;
  email: string;
  last_confirmed_at: string;
  flagged_at: string;
  registrations: number;
}
/** A contact of one client (the client page, 2.17). `review`: it waits for the yearly check;
 * `seminars`: its registrations, newest first (they go 90 days after the seminar). */
export interface ClientContactRow {
  id: string;
  name: string;
  email: string;
  role: string | null;
  /** Has consented to invitations to later seminars. */
  invite: boolean;
  last_confirmed_at: string;
  review: boolean;
  seminars: { id: string; topic: string; starts_at: string }[];
}
/** Registrations of a seminar: per client of Varde (names of clients only), the rest as `other`
 * — a company typed by a participant is shown only in the audited list. */
export interface ParticipantCounts {
  total: number;
  companies: { company: string; n: number }[];
  other: number;
}
export interface ParticipantDeleteCounts {
  contacts: number;
  registrations: number;
  total: number;
}

function requireSession(session: PrivacySession | null | undefined): PrivacySession {
  if (session === null || session === undefined) throw new UnauthorizedError();
  return session;
}

/** Same lock for registration and deletion of one e-mail (no duplicate contact, no lost delete). */
const lockEmail = (tx: Prisma.TransactionClient, email: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'contact:' + email}, 0))`;

export class ParticipantStore {
  /** Idempotent per seminar and e-mail: a repeat changes nothing and returns false. The public
   * form has no login and the e-mail is not verified, so it never changes a known contact — not
   * the name, company or client, not the consent, `last_confirmed_at` or the yearly mark: only
   * the admin edits a contact (`update`, AuditLog) and only «Stadfest» (`confirm`) starts a new
   * year. One exception (decision 16.10): a ticked box for invitations adds that consent to a
   * known contact without it; the form never removes it. The required consent goes on the
   * registration. The caller holds the seminar row lock and has checked the seminar, the company
   * and the consent versions. True when something was written. */
  async register(tx: Prisma.TransactionClient, p: ParticipantInput, now: Date): Promise<boolean> {
    await lockEmail(tx, p.email);
    const invite = p.invite_version
      ? { invite_consent_version: p.invite_version, invite_consent_at: now }
      : {};
    const known = await tx.contact.findUnique({
      where: { email: p.email },
      select: { id: true, invite_consent_version: true },
    });
    let added = false;
    if (known && p.invite_version && known.invite_consent_version === null) {
      await tx.contact.update({ where: { id: known.id }, data: invite });
      added = true;
    }
    if (known) {
      const again = await tx.registration.findUnique({
        where: { seminar_id_contact_id: { seminar_id: p.seminar, contact_id: known.id } },
        select: { id: true },
      });
      if (again) return added;
    }
    const contact =
      known ??
      (await tx.contact.create({
        data: {
          name: p.name,
          email: p.email,
          company: p.company,
          client_id: p.client,
          ...invite,
          last_confirmed_at: now,
        },
        select: { id: true },
      }));
    await tx.registration.create({
      data: {
        seminar_id: p.seminar,
        contact_id: contact.id,
        lang: p.lang,
        consent_version: p.consent_version,
        consent_at: now,
      },
    });
    return true;
  }

  /** The admin corrects a contact: name, role, company and the client it belongs to, and may
   * withdraw the consent to invitations (never give it). AuditLog names the changed fields, never
   * their values. False if there is no such contact. */
  update(
    db: RowsDb,
    contact: string,
    change: ContactChange,
    session: PrivacySession | null | undefined,
  ): Promise<boolean> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const old = await tx.contact.findUnique({
        where: { id: contact },
        select: {
          name: true,
          company: true,
          client_id: true,
          role_at_client: true,
          invite_consent_version: true,
        },
      });
      if (!old) return false;
      const withdraw = change.withdraw_invite && old.invite_consent_version !== null;
      const role = change.role !== undefined && old.role_at_client !== change.role;
      const fields = [
        ...(old.name === change.name ? [] : ['name']),
        ...(old.company === change.company ? [] : ['company']),
        ...(old.client_id === change.client ? [] : ['client']),
        ...(role ? ['role'] : []),
        ...(withdraw ? ['invite'] : []),
      ];
      if (fields.length === 0) return true;
      await tx.contact.update({
        where: { id: contact },
        data: {
          name: change.name,
          company: change.company,
          client_id: change.client,
          ...(role ? { role_at_client: change.role } : {}),
          ...(withdraw ? { invite_consent_version: null, invite_consent_at: null } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          who,
          what: 'seminars.contact.update',
          target: `contact:${contact}`,
          details: { fields },
        },
      });
      return true;
    });
  }

  count(db: Prisma.TransactionClient, seminar: string): Promise<number> {
    return db.registration.count({ where: { seminar_id: seminar } });
  }

  /** Registrations per seminar and per client: numbers only, for the admin's seminar cards. */
  async counts(
    db: Prisma.TransactionClient,
    seminars: readonly string[],
  ): Promise<Record<string, ParticipantCounts>> {
    const out: Record<string, ParticipantCounts> = {};
    for (const id of seminars) out[id] = { total: 0, companies: [], other: 0 };
    if (seminars.length === 0) return out;
    const rows = await db.registration.findMany({
      where: { seminar_id: { in: [...seminars] } },
      select: { seminar_id: true, contact: { select: { client: { select: { name: true } } } } },
    });
    for (const r of rows) {
      const c = out[r.seminar_id]!;
      c.total += 1;
      const name = r.contact.client?.name;
      if (name === undefined) {
        c.other += 1;
        continue;
      }
      const known = c.companies.find((x) => x.company === name);
      if (known) known.n += 1;
      else c.companies.push({ company: name, n: 1 });
    }
    for (const c of Object.values(out))
      c.companies.sort((a, b) => b.n - a.n || a.company.localeCompare(b.company, 'nb'));
    return out;
  }

  /** Names, companies and e-mail of one seminar: admin session, AuditLog in the same transaction. */
  list(
    db: RowsDb,
    seminar: string,
    session: PrivacySession | null | undefined,
  ): Promise<ParticipantRow[]> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const entry = await tx.auditLog.create({
        data: { who, what: PARTICIPANTS_AUDIT, target: `seminar:${seminar}`, details: {} },
      });
      const rows = await tx.registration.findMany({
        where: { seminar_id: seminar },
        orderBy: { created_at: 'asc' },
        select: {
          id: true,
          lang: true,
          created_at: true,
          contact: {
            select: {
              id: true,
              name: true,
              company: true,
              client_id: true,
              role_at_client: true,
              email: true,
              invite_consent_version: true,
            },
          },
        },
      });
      await tx.auditLog.update({
        where: { id: entry.id },
        data: { details: { count: rows.length } },
      });
      return rows.map((r) => ({
        registration: r.id,
        contact: r.contact.id,
        name: r.contact.name,
        company: r.contact.company,
        client: r.contact.client_id,
        role: r.contact.role_at_client,
        email: r.contact.email,
        lang: r.lang,
        registered_at: r.created_at.toISOString(),
        invite: r.contact.invite_consent_version !== null,
      }));
    });
  }

  /** How many contacts wait for the yearly check (no names). */
  reviewCount(db: Prisma.TransactionClient): Promise<number> {
    return db.contact.count({ where: { review_flagged_at: { not: null } } });
  }

  /** Contacts marked by the yearly check: admin session, AuditLog in the same transaction. */
  reviewList(db: RowsDb, session: PrivacySession | null | undefined): Promise<ContactReviewRow[]> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const entry = await tx.auditLog.create({
        data: { who, what: PARTICIPANTS_AUDIT, target: 'contacts:review', details: {} },
      });
      const rows = await tx.contact.findMany({
        where: { review_flagged_at: { not: null } },
        orderBy: { last_confirmed_at: 'asc' },
        select: {
          id: true,
          name: true,
          company: true,
          email: true,
          last_confirmed_at: true,
          review_flagged_at: true,
          _count: { select: { registrations: true } },
        },
      });
      await tx.auditLog.update({
        where: { id: entry.id },
        data: { details: { count: rows.length } },
      });
      return rows.map((c) => ({
        id: c.id,
        name: c.name,
        company: c.company,
        email: c.email,
        last_confirmed_at: c.last_confirmed_at.toISOString(),
        flagged_at: (c.review_flagged_at ?? c.last_confirmed_at).toISOString(),
        registrations: c._count.registrations,
      }));
    });
  }

  /** How many contacts belong to a client, and how many of them wait for the yearly check. */
  async clientCount(db: Prisma.TransactionClient, client: string) {
    const where = { client_id: client };
    return {
      total: await db.contact.count({ where }),
      review: await db.contact.count({ where: { ...where, review_flagged_at: { not: null } } }),
    };
  }

  /** Names and e-mail of one client's contacts (the client page, 2.17): admin session, AuditLog
   * in the same transaction, target the client. */
  clientList(
    db: RowsDb,
    client: string,
    session: PrivacySession | null | undefined,
  ): Promise<ClientContactRow[]> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const entry = await tx.auditLog.create({
        data: { who, what: PARTICIPANTS_AUDIT, target: `client:${client}`, details: {} },
      });
      const rows = await tx.contact.findMany({
        where: { client_id: client },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        select: {
          id: true,
          name: true,
          email: true,
          role_at_client: true,
          invite_consent_version: true,
          last_confirmed_at: true,
          review_flagged_at: true,
          registrations: {
            orderBy: { seminar: { starts_at: 'desc' } },
            select: { seminar: { select: { id: true, topic_nn: true, starts_at: true } } },
          },
        },
      });
      await tx.auditLog.update({
        where: { id: entry.id },
        data: { details: { count: rows.length } },
      });
      return rows.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        role: c.role_at_client,
        invite: c.invite_consent_version !== null,
        last_confirmed_at: c.last_confirmed_at.toISOString(),
        review: c.review_flagged_at !== null,
        seminars: c.registrations.map((r) => ({
          id: r.seminar.id,
          topic: r.seminar.topic_nn,
          starts_at: r.seminar.starts_at.toISOString(),
        })),
      }));
    });
  }

  /** «Fjern påmelding»: one registration of one seminar goes (AuditLog). A contact left with no
   * registration and no consent to invitations goes in the next daily run (`removeUnused`); with
   * that consent it stays until the yearly check or «Sletting». */
  removeRegistration(
    db: RowsDb,
    seminar: string,
    registration: string,
    session: PrivacySession | null | undefined,
  ): Promise<boolean> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const r = await tx.registration.deleteMany({
        where: { id: registration, seminar_id: seminar },
      });
      if (r.count)
        await tx.auditLog.create({
          data: {
            who,
            what: 'seminars.registration.remove',
            target: `seminar:${seminar}`,
            details: { registration },
          },
        });
      return r.count > 0;
    });
  }

  /** The admin has checked that relationship and consent still hold: a new year starts. */
  confirm(
    db: RowsDb,
    contact: string,
    session: PrivacySession | null | undefined,
    now = new Date(),
  ) {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      const r = await tx.contact.updateMany({
        where: { id: contact },
        data: { last_confirmed_at: now, review_flagged_at: null },
      });
      if (r.count)
        await tx.auditLog.create({
          data: { who, what: 'seminars.contact.confirm', target: `contact:${contact}` },
        });
      return r.count > 0;
    });
  }

  /** The yearly check over several contacts at once (wave B): fifty marked contacts were fifty
   * presses. Each one is still its own line in AuditLog, so the trail does not change. */
  confirmMany(
    db: RowsDb,
    contacts: readonly string[],
    session: PrivacySession | null | undefined,
    now = new Date(),
  ): Promise<number> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      let done = 0;
      for (const contact of [...new Set(contacts)]) {
        const r = await tx.contact.updateMany({
          where: { id: contact },
          data: { last_confirmed_at: now, review_flagged_at: null },
        });
        if (!r.count) continue;
        done += 1;
        await tx.auditLog.create({
          data: { who, what: 'seminars.contact.confirm', target: `contact:${contact}` },
        });
      }
      return done;
    });
  }

  /**
   * Vardahei enters the client's contact person itself (wave A, decision of Oleksandr 09.11),
   * instead of waiting for that person to fill in a seminar form. The contact is kept on the
   * relationship with the client, so `kept_by_admin` holds the daily job back; the yearly check
   * marks it like the rest. Never a consent to invitations: only the person gives that, on the
   * form. `false` when that e-mail is already known — the admin corrects the contact that exists.
   */
  async createForClient(
    db: RowsDb,
    p: { name: string; email: string; role: string | null; client: string; company: string },
    session: PrivacySession | null | undefined,
  ): Promise<boolean> {
    const who = auditWho(requireSession(session), true);
    return db.$transaction(async (tx) => {
      await lockEmail(tx, p.email);
      if (await tx.contact.findUnique({ where: { email: p.email }, select: { id: true } }))
        return false;
      const contact = await tx.contact.create({
        data: {
          name: p.name,
          email: p.email,
          company: p.company,
          client_id: p.client,
          role_at_client: p.role,
          kept_by_admin: true,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          who,
          what: 'seminars.contact.create',
          target: `contact:${contact.id}`,
          details: { client: p.client, role: p.role === null ? 'nei' : 'ja' },
        },
      });
      return true;
    });
  }

  /** Retention (daily job): registrations of seminars that ended before `cutoff`. */
  async expire(tx: Prisma.TransactionClient, cutoff: Date): Promise<number> {
    return (await tx.registration.deleteMany({ where: { seminar: { ends_at: { lt: cutoff } } } }))
      .count;
  }

  /** Retention (daily job, decision 16.10): a contact with no registration left and no consent to
   * invitations goes — after its last registration expired, or was removed by the admin. A contact
   * person Vardahei entered (`kept_by_admin`) is kept on the relationship with the client and stays.
   * Each one under the lock of its e-mail, checked again after the lock: a registration made at the
   * same moment either waits for the job or keeps its contact (the delete would cascade to it). */
  async removeUnused(tx: Prisma.TransactionClient): Promise<number> {
    const unused = {
      invite_consent_version: null,
      kept_by_admin: false,
      registrations: { none: {} },
    };
    const found = await tx.contact.findMany({ where: unused, select: { id: true, email: true } });
    let removed = 0;
    for (const c of found) {
      await lockEmail(tx, c.email);
      removed += (await tx.contact.deleteMany({ where: { id: c.id, ...unused } })).count;
    }
    return removed;
  }

  /** Retention (daily job): marks contacts confirmed before `cutoff` for the yearly check. */
  async flagReviews(tx: Prisma.TransactionClient, cutoff: Date, now: Date): Promise<number> {
    return (
      await tx.contact.updateMany({
        where: { review_flagged_at: null, last_confirmed_at: { lt: cutoff } },
        data: { review_flagged_at: now },
      })
    ).count;
  }

  /** Deletion on request (scope `participant`): the contact of one e-mail and its registrations.
   * Request and tombstone carry the contact id only; AuditLog has counts and the reason. */
  async forget(
    tx: Prisma.TransactionClient,
    email: string,
    who: string,
    reason: string,
    preview: DeletionPreview | null,
  ): Promise<ParticipantDeleteCounts> {
    await lockEmail(tx, email);
    const contacts = await tx.$queryRaw<{ id: string; rev: string }[]>`
      SELECT id, xmin::text AS rev FROM contact WHERE email = ${email} FOR UPDATE`;
    const contact = contacts[0];
    const rows = contact
      ? await tx.$queryRaw<{ id: string; rev: string }[]>`
      SELECT id, xmin::text AS rev FROM registration WHERE contact_id = ${contact.id}::uuid
      ORDER BY id FOR UPDATE`
      : [];
    preview?.include(contacts);
    preview?.include(rows);
    const registrations = rows.length;
    const counts = {
      contacts: contact ? 1 : 0,
      registrations,
      total: (contact ? 1 : 0) + registrations,
    };
    if (preview || !contact) return counts;
    const request = await tx.deletionRequest.create({
      data: { requested_by: who, reason, scope: 'participant', scope_ref: { contact: contact.id } },
    });
    await tx.participantTombstone.create({
      data: { request_id: request.id, contact_id: contact.id, registrations },
    });
    await tx.contact.delete({ where: { id: contact.id } });
    await tx.auditLog.create({
      data: {
        who,
        what: 'retention.forget',
        target: request.id,
        details: { scope: 'participant', reason, contacts: 1, registrations },
      },
    });
    return counts;
  }

  /** After a restore from an older copy: contacts deleted on request go again (with their
   * registrations). Returns the number of contacts removed. */
  async applyLedger(tx: Prisma.TransactionClient): Promise<number> {
    const ids = (await tx.participantTombstone.findMany({ select: { contact_id: true } })).map(
      (t) => t.contact_id,
    );
    if (ids.length === 0) return 0;
    return (await tx.contact.deleteMany({ where: { id: { in: ids } } })).count;
  }
}
