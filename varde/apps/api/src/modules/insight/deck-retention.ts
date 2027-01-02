// Data class `innsikt` (2.47, ADR-017): the presentations of a client go with its answers on request
// (`retention.forget`, scope client), and again after a restore: the DeletionRequest lists their ids and is in the
// ledger export. A handover has none of them: like the drafts of the report they are Vardahei's own work, and what was
// given to the client is the report (report-retention.ts). The pattern of documents-retention.ts.
import type { Prisma } from '@prisma/client';
import type { DeletionPreview } from '../retention/deletion-preview.js';

type Db = Prisma.TransactionClient;
export async function forgetDecks(
  tx: Db,
  client: string,
  who: string,
  reason: string,
  preview: DeletionPreview | null,
): Promise<number> {
  if (!client) throw new Error('Client required');
  const rows = await tx.$queryRaw<{ id: string; rev: string }[]>`
    SELECT id, xmin::text AS rev FROM client_deck WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  preview?.include(rows);
  const ids = rows.map((r) => r.id);
  if (preview || !ids.length) return ids.length;
  const request = await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason,
      scope: 'client',
      scope_ref: { scope: 'client', client, decks: ids },
    },
  });
  await tx.clientDeck.deleteMany({ where: { client_id: client, id: { in: ids } } });
  await tx.auditLog.create({
    data: {
      who,
      what: 'retention.forget',
      target: request.id,
      details: { scope: 'client', decks: ids.length },
    },
  });
  return ids.length;
}

/** After a restore: presentations deleted on request are deleted again. */
export async function applyDeckLedger(tx: Db): Promise<number> {
  const requests = await tx.deletionRequest.findMany({
    where: { scope: 'client' },
    select: { scope_ref: true },
  });
  const ids = requests.flatMap((r) => {
    const list = (r.scope_ref as { decks?: unknown } | null)?.decks;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  });
  if (!ids.length) return 0;
  return (await tx.clientDeck.deleteMany({ where: { id: { in: ids } } })).count;
}
