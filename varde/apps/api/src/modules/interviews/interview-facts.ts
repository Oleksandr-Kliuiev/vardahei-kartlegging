// When conversations were held, for what is planned for a client (2.32, «Opplegg»): the day and the state
// only. Who sat there and what was said never leave this module this way.
import type { Prisma } from '@prisma/client';

export interface InterviewFact {
  client: string;
  day: string | null;
  status: string;
}
export async function interviewFacts(
  db: Pick<Prisma.TransactionClient, 'interview'>,
  clients: readonly string[],
): Promise<InterviewFact[]> {
  const rows = await db.interview.findMany({
    where: { client_id: { in: [...clients] } },
    select: { client_id: true, held_on: true, done_at: true, status: true },
  });
  return rows.map((r) => ({
    client: r.client_id,
    day: (r.held_on ?? r.done_at)?.toISOString().slice(0, 10) ?? null,
    status: r.status,
  }));
}
