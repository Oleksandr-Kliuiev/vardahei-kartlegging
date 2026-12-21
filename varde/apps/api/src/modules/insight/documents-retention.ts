import { type Prisma } from '@prisma/client';
import type { DeletionPreview } from '../retention/deletion-preview.js';
import { type ZipWriter, TextReader } from '@zip.js/zip.js';
import { csv } from '../exports/csv.js';
import { eraseUploads, PIECE } from './documents.service.js';

type Db = Prisma.TransactionClient;
export async function forgetDocuments(
  tx: Db,
  client: string,
  who: string,
  reason: string,
  preview: DeletionPreview | null,
) {
  if (!client) throw new Error('Client required');
  const rows = await tx.$queryRaw<{ id: string; rev: string }[]>`
    SELECT id, xmin::text AS rev FROM client_document WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  preview?.include(rows);
  if (!preview) eraseUploads(client);
  const ids = rows.map((r) => r.id);
  if (preview || !ids.length) return ids.length;
  const request = await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason,
      scope: 'client',
      scope_ref: { scope: 'client', client, documents: ids },
    },
  });
  await tx.clientDocument.deleteMany({ where: { client_id: client, id: { in: ids } } });
  await tx.auditLog.create({
    data: {
      who,
      what: 'retention.forget',
      target: request.id,
      details: { scope: 'client', documents: ids.length },
    },
  });
  return ids.length;
}

/** Applies both a full forget and a single document removal after restore.
 * The composite foreign key also removes dependent highlights and report items. */
export async function applyDocumentLedger(tx: Db) {
  const deletions = await tx.deletionRequest.findMany({
    where: { scope: 'client' },
    select: { scope_ref: true },
  });
  let count = 0;
  for (const r of deletions) {
    const ref = r.scope_ref as { client?: unknown; documents?: unknown } | null;
    if (!ref || typeof ref.client !== 'string' || !Array.isArray(ref.documents)) continue;
    const ids = ref.documents.filter((id: unknown): id is string => typeof id === 'string');
    if (ids.length)
      count += (
        await tx.clientDocument.deleteMany({ where: { client_id: ref.client, id: { in: ids } } })
      ).count;
  }
  return count;
}

/** A stored original, read by pieces as fast as it is taken. */
function original(db: Pick<Db, '$queryRaw'>, id: string) {
  let from = 1;
  return new ReadableStream<Uint8Array>(
    {
      async pull(out) {
        const [row] = await db.$queryRaw<
          { part: Uint8Array }[]
        >`SELECT substring(bytes FROM ${from}::int FOR ${PIECE}::int) AS part FROM client_document WHERE id = ${id}::uuid`;
        if (!row) throw new Error('The document was deleted while it was being handed over');
        if (row.part.length) out.enqueue(row.part);
        from += row.part.length;
        if (row.part.length < PIECE) out.close();
      },
    },
    { highWaterMark: 0 },
  );
}

// Stable paths contain no user-provided names. Returns how many there are, so that the archive's
// LES-MEG can say it.
export async function handoverDocuments(
  db: Pick<Db, 'clientDocument' | '$queryRaw'>,
  client: string,
  zip: ZipWriter<unknown>,
): Promise<number> {
  const docs = await db.clientDocument.findMany({
    where: { client_id: client },
    select: { id: true, name: true, format: true },
    orderBy: { id: 'asc' },
  });
  if (!docs.length) return 0;
  for (const { id, format } of docs) {
    const { text } = await db.clientDocument.findFirstOrThrow({
      where: { id, client_id: client },
      select: { text: true },
    });
    await zip.add('dokument/' + id + '.' + format, { readable: original(db, id) });
    await zip.add('dokument/' + id + '.txt', new TextReader(text));
  }
  await zip.add(
    'dokument.csv',
    new TextReader(
      csv(
        ['Dokument', 'Filnamn', 'Type'],
        docs.map((d) => [d.id, d.name, d.format]),
      ),
    ),
  );
  return docs.length;
}
