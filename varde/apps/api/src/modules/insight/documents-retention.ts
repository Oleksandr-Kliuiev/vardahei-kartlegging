import { type Prisma } from '@prisma/client';
import { type ZipWriter, Uint8ArrayReader, TextReader } from '@zip.js/zip.js';
import { csv } from '../exports/csv.js';

type Db = Prisma.TransactionClient;
export async function forgetDocuments(
  tx: Db,
  client: string,
  who: string,
  reason: string,
  dry: boolean,
) {
  if (!client) throw new Error('Client required');
  const ids = (
    await tx.clientDocument.findMany({ where: { client_id: client }, select: { id: true } })
  ).map((r) => r.id);
  if (dry || !ids.length) return ids.length;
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

// Stable paths contain no user-provided names. Read one original at a time.
export async function handoverDocuments(
  db: Pick<Db, 'clientDocument'>,
  client: string,
  zip: ZipWriter<Uint8Array>,
) {
  const docs = await db.clientDocument.findMany({
    where: { client_id: client },
    select: { id: true, name: true, format: true },
    orderBy: { id: 'asc' },
  });
  if (!docs.length) return;
  for (const { id, format } of docs) {
    const doc = await db.clientDocument.findFirstOrThrow({
      where: { id, client_id: client },
      select: { bytes: true, text: true },
    });
    await zip.add('dokument/' + id + '.' + format, new Uint8ArrayReader(doc.bytes));
    await zip.add('dokument/' + id + '.txt', new TextReader(doc.text));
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
}
