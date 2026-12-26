import { BadRequestException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { targetNames } from './audit-names.js';
import { clientFields } from './clients.service.js';
import { PrivacyService } from '../modules/privacy/privacy.service.js';
import { namesOf } from '../modules/auth/people.js';
import { versionFacts, withTitle } from '../modules/surveys/version-facts.js';

// Only known area keys enter the query. Events outside the three named
// groups (retention, reads and exports) belong to Personvern. A part of Varde that is not named here lands
// there too: conversations, reviews and plans did until 23.12, and hid what the filter is for.
const areas = {
  rundar: [
    'rounds.',
    'clients.',
    'interviews.',
    'tech.review.',
    'tech.finding.',
    'plan.',
    'activity.',
    'insight.',
  ],
  skjema: ['surveys.', 'findings.', 'settings.', 'tech.list.'],
  seminar: ['seminars.'],
};
/** Somebody read or took out what people have said: Personvern too, whatever part of Varde it was in. */
const READS = ['interviews.export', 'insight.document.read', 'insight.report.read'];
function auditFilter(key: string) {
  if (key === 'alle') return {};
  if (key === 'personvern')
    return {
      OR: [
        { what: { in: READS } },
        {
          NOT: {
            OR: Object.values(areas)
              .flat()
              .map((startsWith) => ({ what: { startsWith } })),
          },
        },
      ],
    };
  if (key === 'rundar' || key === 'skjema' || key === 'seminar') {
    return { OR: areas[key].map((startsWith) => ({ what: { startsWith } })) };
  }
  throw new BadRequestException('Ukjent område.');
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
  ) {}

  clients() {
    // The technical client of seminar live polls (3.4) is nobody's customer: never listed.
    return this.prisma.client.findMany({
      where: { kind: 'client' },
      orderBy: { name: 'asc' },
      select: clientFields,
    });
  }

  /** Published versions to start a round from: when it was published and how many questions it asks.
   * Conversation guides (2.20) are never sent out in a round; «Samtalar» lists them itself. */
  async versions() {
    const rows = await this.prisma.templateVersion.findMany({
      where: { status: 'published', template: { audience: { not: 'interview' } } },
      orderBy: [{ template_id: 'asc' }, { version_no: 'desc' }],
      select: versionFacts,
    });
    return rows.map(withTitle);
  }

  /** Rounds with their clients; `released` says a client report can be made (5.1). */
  async rounds() {
    // Live polls belong to their seminar (3.4): not in the lists of rounds, insight or reports.
    const rounds = await this.prisma.round.findMany({
      where: { type: { not: 'live' } },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        name: true,
        // regular, post_seminar (3.8: «Etter» of a seminar) or external_import.
        type: true,
        status: true,
        template_version_id: true,
        // When it was made, opened and closed (2.17: «I dag» and the round page).
        created_at: true,
        opened_at: true,
        closed_at: true,
        round_clients: {
          orderBy: { client: { name: 'asc' } },
          select: {
            id: true,
            client_id: true,
            status: true,
            deadline: true,
            // What went out by hand, and when (2.18).
            invitation_sent_at: true,
            reminder_sent_at: true,
            report_sent_at: true,
            client: { select: { name: true } },
          },
        },
      },
    });
    const ids = rounds.map((r) => r.id);
    const [released, visible, answered] = await Promise.all([
      this.privacy.releasedRoundClients(ids),
      this.privacy.releasedRoundClients(ids, true),
      this.privacy.roundsWithAnswers(ids),
    ]);
    // `has_data`: at least one answer in the round (the dashboard opens on the newest such round).
    return rounds.map((r) => ({
      ...r,
      has_data: answered.has(r.id),
      round_clients: r.round_clients.map((rc) => ({
        ...rc,
        released: released.has(rc.id),
        report_has_results: visible.has(rc.id),
      })),
    }));
  }

  /**
   * The journal, newest first, with the name of who did it (2.17). `round` keeps the entries of one
   * round and its clients (the round page); details never leave the database.
   */
  async audit(raw = '40', round?: string, area?: string, before?: string) {
    if (before !== undefined && (!area || !z.uuid().safeParse(before).success))
      throw new BadRequestException('Ukjend hending.');
    const limit = z.coerce.number().int().min(1).max(200).safeParse(raw);
    if (!limit.success) throw new BadRequestException('Vel mellom 1 og 200 hendingar.');
    let targets: string[] | undefined;
    if (round !== undefined) {
      if (!z.uuid().safeParse(round).success) throw new BadRequestException('Ukjend runde.');
      const clients = await this.prisma.roundClient.findMany({
        where: { round_id: round },
        select: { id: true },
      });
      targets = [`round:${round}`, ...clients.map((c) => `round_client:${c.id}`)];
    }
    const rows = await this.prisma.auditLog.findMany({
      where: { ...auditFilter(area ?? 'alle'), ...(targets ? { target: { in: targets } } : {}) },
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      take: limit.data + (area === undefined ? 0 : 1),
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      select: { id: true, who: true, what: true, at: true, target: true },
    });
    const more = rows.length > limit.data;
    const entries = rows.slice(0, limit.data);
    const [names, about] = await Promise.all([
      namesOf(
        this.prisma,
        entries.map((r) => r.who),
      ),
      targetNames(
        this.prisma,
        entries.map((r) => r.target),
      ),
    ]);
    const items = entries.map(({ who, what, at, target }) => ({
      who,
      what,
      at,
      target,
      who_name: names[who] ?? who,
      ...(target && about[target] ? { target_name: about[target] } : {}),
    }));
    // Existing consumers keep the plain array. The journal opts in to pages.
    return area === undefined ? items : { items, next: more ? entries.at(-1)!.id : null };
  }
}
