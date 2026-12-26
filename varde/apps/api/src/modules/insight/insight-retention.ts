// Data class `innsikt` (2.23, ADR-017): a client's highlights live as long as the client's answers and go
// with them on the client's request (`retention.forget`, scope client) or are handed over with them
// (`retention.handover`). A deletion is a DeletionRequest (scope client) whose `scope_ref` lists the
// highlight ids: `deletion_request` is in the ledger export, so a restore deletes them again.
// The pattern of interviews/interview-retention.ts.
import type { Prisma } from '@prisma/client';
import type { DeletionPreview } from '../retention/deletion-preview.js';
import { csv } from '../exports/csv.js';

type Db = Pick<Prisma.TransactionClient, 'clientHighlight' | 'deletionRequest'>;

/** Deletes every highlight of the client, with its own `retention.forget` row in AuditLog (a count
 * only); a dry run only counts. */
export async function forgetHighlights(
  tx: Db & Pick<Prisma.TransactionClient, 'auditLog' | '$queryRaw'>,
  client: string,
  who: string,
  reason: string,
  preview: DeletionPreview | null,
): Promise<number> {
  // Without a client, Prisma would read `client_id: undefined` as no filter at all.
  if (!client) throw new Error('forgetHighlights needs a client');
  // Locked as they are read: a mark made meanwhile waits, so the ledger lists exactly what goes.
  const rows = await tx.$queryRaw<{ id: string; rev: string }[]>`
    SELECT id, xmin::text AS rev FROM client_highlight WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  preview?.include(rows);
  const ids = rows.map((r) => r.id);
  if (preview || ids.length === 0) return ids.length;
  const request = await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason,
      scope: 'client',
      scope_ref: { scope: 'client', client, highlights: ids },
    },
  });
  await tx.clientHighlight.deleteMany({ where: { id: { in: ids } } });
  await tx.auditLog.create({
    data: {
      who,
      what: 'retention.forget',
      target: request.id,
      details: { scope: 'client', reason, highlights: ids.length },
    },
  });
  return ids.length;
}

/** After a restore: highlights deleted on request are deleted again. */
export async function applyHighlightLedger(tx: Db): Promise<number> {
  const requests = await tx.deletionRequest.findMany({
    where: { scope: 'client' },
    select: { scope_ref: true },
  });
  const ids = requests.flatMap((r) => {
    const list = (r.scope_ref as { highlights?: unknown } | null)?.highlights;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  });
  if (ids.length === 0) return 0;
  return (await tx.clientHighlight.deleteMany({ where: { id: { in: ids } } })).count;
}

const KIND: Record<string, string> = {
  theme: 'Tema i ein runde',
  finding: 'Funn i ein runde',
  interview: 'Spørsmål i ein samtale',
  document: 'Utdrag frå eit dokument',
  manual: 'Eige punkt i rapporten',
  tech: 'Funn i ein teknisk gjennomgang',
};
const LEVEL: Record<string, string> = {
  kritisk: 'Må følgjast opp',
  bor: 'Bør rettast',
  ok: 'I orden',
};

/** The ids of a reference in a fixed order (Postgres keeps JSONB keys in its own order). */
const ORDER = ['round', 'theme', 'finding', 'interview', 'question', 'document', 'tech'];
function reference(ref: Prisma.JsonValue): string {
  const entries = Object.entries((ref ?? {}) as Record<string, unknown>);
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  return entries
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(' ');
}

/** `hogdepunkt.csv` of a handover: what Vardahei marked as important, with the reference it keeps (the
 * ids of the round, theme, finding or conversation question; their contents are in the other files). */
export async function highlightsCsv(db: Pick<Db, 'clientHighlight'>, client: string) {
  const rows = await db.clientHighlight.findMany({
    where: { client_id: client },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  return csv(
    ['Type', 'Nivå', 'Referanse', 'Merkt av', 'Dato'],
    rows.map((h) => [
      KIND[h.kind] ?? h.kind,
      LEVEL[h.level] ?? h.level,
      reference(h.ref),
      h.created_by,
      h.created_at.toISOString().slice(0, 10),
    ]),
  );
}
