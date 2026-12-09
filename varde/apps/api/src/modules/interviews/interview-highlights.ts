// A highlight that points at a conversation goes with it (2.24, Kundeinnsikt): when the conversation is
// deleted or moved to another client, the mark on the first client's page and its item in the report go
// too — the comment there was written from that conversation («Konklusjon og tiltak»), and it is not
// this client's any more. The item goes with its highlight (ON DELETE CASCADE). A highlight's canonical
// `source` is `<interview>:<question>` (insight-input.ts).
import type { Prisma } from '@prisma/client';

export async function dropHighlights(
  tx: Pick<Prisma.TransactionClient, 'clientHighlight'>,
  interviews: readonly string[],
): Promise<number> {
  if (interviews.length === 0) return 0;
  const gone = await tx.clientHighlight.deleteMany({
    where: {
      kind: 'interview',
      OR: interviews.map((id) => ({ source: { startsWith: `${id}:` } })),
    },
  });
  return gone.count;
}
