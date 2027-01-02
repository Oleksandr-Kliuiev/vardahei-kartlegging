// What does not stay in an edited report (2.43): the texts of a finding that is deleted, by hand or with the
// conversation, the document or the review it came from; and pictures nobody has shown for a week. A version the client
// was given stays as it was given (report-versions.ts).
import { Prisma } from '@prisma/client';
import { forgotten, type State, stateOf } from './report-doc.js';

type Raw = Pick<Prisma.TransactionClient, '$queryRaw'>;
type Db = Raw & Pick<Prisma.TransactionClient, 'clientReport'>;

/** Deletes findings with `drop`, and what the reports they were in say of them. The reports are locked first, as every
 * save does. Without `clients`: every report, after a restore. */
export async function dropFindings<T>(
  tx: Db,
  clients: readonly string[] | null,
  drop: () => Promise<T>,
): Promise<T> {
  const which = clients
    ? Prisma.sql`WHERE client_id::text IN (${Prisma.join([...clients, ''])})`
    : Prisma.empty;
  await tx.$queryRaw`SELECT id FROM client_report ${which} ORDER BY id FOR UPDATE`;
  const out = await drop();
  const reports = await tx.clientReport.findMany({
    where: {
      ...(clients ? { client_id: { in: [...clients] } } : {}),
      OR: [{ doc: { not: Prisma.DbNull } }, { former_doc: { not: Prisma.DbNull } }],
    },
    select: { id: true, doc: true, former_doc: true, items: { select: { id: true } } },
  });
  for (const r of reports) {
    const items = new Set(r.items.map((i) => i.id));
    const [state, former] = [stateOf(r.doc), r.former_doc as { doc: Prisma.JsonValue } | null];
    const was = stateOf(former?.doc ?? null);
    const [doc, then] = [state && forgotten(state, items), was && forgotten(was, items)];
    if (!doc && !then) continue;
    const json = (s: State | object) => s as unknown as Prisma.InputJsonValue;
    await tx.clientReport.update({
      where: { id: r.id },
      data: {
        ...(doc ? { doc: json(doc) } : {}),
        ...(then ? { former_doc: json({ ...former, doc: then }) } : {}),
      },
    });
  }
  return out;
}

/** A picture that is taken out can be had again with «Angre» for a week; then it goes. One that a version, the
 * report before this one or a presentation of the client shows stays with it. */
export async function tidyImages(tx: Raw, report: string) {
  await tx.$queryRaw`
    WITH shown AS (
      SELECT i.id, EXISTS (
        SELECT 1 FROM client_report r WHERE r.id = i.report_id
          AND concat(r.doc::text, r.former_doc::text) LIKE '%' || i.id || '%'
      ) OR EXISTS (
        SELECT 1 FROM client_report_export e WHERE e.report_id = i.report_id
          AND e.sheet::text LIKE '%' || i.id || '%'
      ) OR EXISTS (
        SELECT 1 FROM client_deck d JOIN client_report r ON r.client_id = d.client_id
        WHERE r.id = i.report_id AND d.doc::text LIKE '%' || i.id || '%'
      ) AS used
      FROM client_report_image i WHERE i.report_id = ${report}::uuid
    )
    UPDATE client_report_image i
    SET unused_at = CASE WHEN shown.used THEN NULL ELSE coalesce(i.unused_at, now()) END
    FROM shown WHERE shown.id = i.id AND (shown.used OR i.unused_at IS NULL)
      AND (NOT shown.used OR i.unused_at IS NOT NULL)
    RETURNING i.id`;
  await tx.$queryRaw`
    DELETE FROM client_report_image
    WHERE report_id = ${report}::uuid AND unused_at < now() - interval '7 days' RETURNING id`;
}
