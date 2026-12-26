// A highlight that points at a conversation goes with it (2.24, Kundeinnsikt): when the conversation is
// deleted or moved to another client, the mark on the first client's page and its item in the report go
// too — the comment there was written from that conversation («Konklusjon og tiltak»), and it is not
// this client's any more. The item goes with its highlight (ON DELETE CASCADE). A highlight's canonical
// `source` is `<interview>:<question>` (insight-input.ts). What the edited report says of it goes too (2.43).
import type { Prisma } from '@prisma/client';
import { dropFindings } from '../insight/report-doc-tidy.js';

export async function dropHighlights(
  tx: Pick<Prisma.TransactionClient, 'clientHighlight' | 'clientReport' | '$queryRaw'>,
  interviews: readonly string[],
): Promise<number> {
  if (interviews.length === 0) return 0;
  const where = {
    kind: 'interview',
    OR: interviews.map((id) => ({ source: { startsWith: `${id}:` } })),
  };
  const of = await tx.clientHighlight.findMany({
    where,
    distinct: ['client_id'],
    select: { client_id: true },
  });
  if (!of.length) return 0;
  const clients = of.map((h) => h.client_id);
  const gone = await dropFindings(tx, clients, () => tx.clientHighlight.deleteMany({ where }));
  return gone.count;
}
