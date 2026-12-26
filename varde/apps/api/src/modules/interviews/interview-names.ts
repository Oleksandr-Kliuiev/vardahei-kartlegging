// The names a line of the journal is told by: the client and the round of a conversation, and a round of
// conversations. Never who sat there, what was answered or what was noted.
import type { PrismaService } from '../../prisma/prisma.service.js';

/** Names by the target of the journal, `interview:<id>` or `interview_round:<id>`; others are left alone. */
export async function conversationNames(
  prisma: PrismaService,
  targets: readonly string[],
): Promise<Record<string, string>> {
  const of = (kind: string) =>
    targets.flatMap((t) => (t.startsWith(`${kind}:`) ? [t.slice(kind.length + 1)] : []));
  const talks = of('interview'),
    rounds = of('interview_round');
  const [held, named] = await Promise.all([
    talks.length
      ? prisma.interview.findMany({
          where: { id: { in: talks } },
          select: {
            id: true,
            client: { select: { name: true } },
            round: { select: { name: true } },
          },
        })
      : [],
    rounds.length
      ? prisma.interviewRound.findMany({
          where: { id: { in: rounds } },
          select: { id: true, name: true },
        })
      : [],
  ]);
  return Object.fromEntries([
    ...held.map((r) => [`interview:${r.id}`, `${r.client.name} · ${r.round.name}`]),
    ...named.map((r) => [`interview_round:${r.id}`, r.name]),
  ]) as Record<string, string>;
}
