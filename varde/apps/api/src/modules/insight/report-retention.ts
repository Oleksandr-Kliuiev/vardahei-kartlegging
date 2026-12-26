// Data class `innsikt` (2.24, ADR-017): a client's report and its items (the comments for the client, the
// notes for Vardahei) live as long as the client's answers and go with them on the client's request
// (`retention.forget`, scope client). A handover (`retention.handover`, rapport.csv) gives the client the
// approved comments only: drafts and the notes «Til oss» are Vardahei's own and stay. The versions that were
// saved (2.41: with the sheet as the client was given it) go and are handed over in the same way.
// A deletion is a DeletionRequest (scope client) whose `scope_ref` lists the report ids: `deletion_request`
// is in the ledger export, so a restore deletes them (and their items) again. The pattern of
// insight-retention.ts; it runs before the highlights go, so the items are still there to count.
import type { Prisma } from '@prisma/client';
import type { DeletionPreview } from '../retention/deletion-preview.js';
import { csv } from '../exports/csv.js';
import { NAAR, OMR } from './report-input.js';
import { keptOf } from './report-versions.js';

type Db = Pick<Prisma.TransactionClient, 'clientReport' | 'clientReportItem' | 'deletionRequest'>;

/** Deletes the client's report with its items, with its own `retention.forget` row in AuditLog (counts
 * only). The history and report count even when the report has no items. */
export async function forgetReport(
  tx: Db & Pick<Prisma.TransactionClient, 'auditLog' | '$queryRaw'>,
  client: string,
  who: string,
  reason: string,
  preview: DeletionPreview | null,
) {
  // Without a client, Prisma would read `client_id: undefined` as no filter at all.
  if (!client) throw new Error('forgetReport needs a client');
  // Locked as they are read: a save made meanwhile waits, so the ledger lists exactly what goes.
  const reports = await tx.$queryRaw<{ id: string; rev: string }[]>`
    SELECT id, xmin::text AS rev FROM client_report WHERE client_id = ${client}::uuid ORDER BY id FOR UPDATE`;
  const ids = reports.map((r) => r.id);
  const items = await tx.$queryRaw<unknown[]>`
    SELECT i.id, i.xmin::text AS rev FROM client_report_item i
    JOIN client_report r ON r.id = i.report_id WHERE r.client_id = ${client}::uuid ORDER BY i.id FOR UPDATE OF i`;
  const history = await tx.$queryRaw<unknown[]>`
    SELECT e.report_id, e.version, e.xmin::text AS rev FROM client_report_export e
    JOIN client_report r ON r.id = e.report_id WHERE r.client_id = ${client}::uuid
    ORDER BY e.report_id, e.version FOR UPDATE OF e`;
  preview?.include(reports);
  preview?.include(items);
  preview?.include(history);
  const counts = {
    reports: ids.length,
    report_items: items.length,
    report_exports: history.length,
  };
  if (preview || !ids.length) return counts;
  const request = await tx.deletionRequest.create({
    data: {
      requested_by: who,
      reason,
      scope: 'client',
      scope_ref: { scope: 'client', client, reports: ids },
    },
  });
  await tx.clientReport.deleteMany({ where: { id: { in: ids } } });
  await tx.auditLog.create({
    data: {
      who,
      what: 'retention.forget',
      target: request.id,
      details: { scope: 'client', reason, ...counts },
    },
  });
  return counts;
}

/** After a restore: reports deleted on request are deleted again (their items with them). */
export async function applyReportLedger(tx: Db): Promise<number> {
  const requests = await tx.deletionRequest.findMany({
    where: { scope: 'client' },
    select: { scope_ref: true },
  });
  const ids = requests.flatMap((r) => {
    const list = (r.scope_ref as { reports?: unknown } | null)?.reports;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  });
  if (ids.length === 0) return 0;
  return (await tx.clientReport.deleteMany({ where: { id: { in: ids } } })).count;
}

const LEVEL: Record<string, string> = {
  kritisk: 'Må følgjast opp',
  bor: 'Bør rettast',
  ok: 'I orden',
};

/** `rapport.csv` of a handover: what Vardahei has approved for the client about each highlight (the
 * highlight's reference is in hogdepunkt.csv; a title left to its source is empty here). A handover is
 * given to the client, so it holds what a report may hold and no more: comments that are approved —
 * never a draft, a comment nobody has read, or the note «Til oss», which is Vardahei's own. */
export async function reportCsv(db: Pick<Db, 'clientReportItem'>, client: string) {
  const rows = await db.clientReportItem.findMany({
    where: { report: { client_id: client }, comment_status: 'godkjend' },
    include: { highlight: { select: { kind: true, source: true, level: true, created_at: true } } },
    orderBy: [{ highlight: { created_at: 'asc' } }, { id: 'asc' }],
  });
  return csv(
    [
      'Høgdepunkt',
      'Nivå',
      'Med',
      'Område',
      'Når',
      'Tittel',
      'Tilrådd oppfølging',
      'Kommentar',
      'Godkjend av',
      'Godkjend',
    ],
    rows.map((r) => [
      `${r.highlight.kind}:${r.highlight.source}`,
      LEVEL[r.highlight.level] ?? r.highlight.level,
      r.included ? 'Ja' : 'Nei',
      OMR[r.area as keyof typeof OMR] ?? r.area,
      r.due ? (NAAR[r.due as keyof typeof NAAR] ?? r.due) : '',
      r.title ?? '',
      r.action,
      r.comment,
      r.approved_by ?? '',
      r.approved_at?.toISOString().slice(0, 10) ?? '',
    ]),
  );
}

/** `sende-rapportar.csv` of a handover: every version of the report that was sent, as the client was given it, a
 * row per text. A version that was only saved is no document of the client's. */
export async function sentReportsCsv(
  db: Pick<Prisma.TransactionClient, 'clientReportExport'>,
  client: string,
) {
  const versions = await db.clientReportExport.findMany({
    where: { report: { client_id: client }, sent_at: { not: null } },
    orderBy: { version: 'asc' },
  });
  const rows = versions.flatMap((v) => {
    const sheet = keptOf(v.sheet)?.sheet;
    const at = [
      String(v.version),
      v.exported_at.toISOString().slice(0, 10),
      v.sent_at!.toISOString().slice(0, 10),
    ];
    // One from before sheets were kept: that it was sent is still a fact.
    if (!sheet) return [[...at, '', '', '']];
    const row = (part: string, title: string, text: string) => [...at, part, title, text];
    return [
      row('Tittel', sheet.title, sheet.meta),
      ...(sheet.intro ? [row('Innleiing', '', sheet.intro)] : []),
      ...(sheet.samandrag ? [row('Samandrag', '', sheet.samandrag)] : []),
      ...(sheet.tal
        ? [
            row(
              'Nøkkeltal',
              sheet.tal.zone_label,
              [sheet.tal.zone_word, sheet.tal.zone_note].filter(Boolean).join(' · '),
            ),
            ...(sheet.tal.respondents === null
              ? []
              : [row('Nøkkeltal', 'Svar frå tilsette', String(sheet.tal.respondents))]),
            row('Nøkkeltal', 'Punkt å følgje opp', String(sheet.tal.follow)),
          ]
        : []),
      ...(sheet.kontroll ?? []).map((k) =>
        row(
          'Dette kontrollerte vi',
          k.area,
          `I orden: ${k.ok}. Avvik: ${k.avvik}. Ikkje kontrollert: ${k.ukjent}.`,
        ),
      ),
      ...(sheet.endring
        ? [
            row('Sidan førre rapport', '', sheet.endring.line),
            ...sheet.endring.rows.map((r) =>
              row(
                'Sidan førre rapport',
                r.what,
                `${r.before} (${r.before_when}), no ${r.now} (${r.now_when}): ${r.word}`,
              ),
            ),
            ...(sheet.endring.note ? [row('Sidan førre rapport', '', sheet.endring.note)] : []),
            ...sheet.endring.points.map((p) =>
              row(
                'Sidan førre rapport',
                p.title,
                [p.word, p.now, p.where && `«${p.where}»`].filter(Boolean).join(' · '),
              ),
            ),
          ]
        : []),
      ...(sheet.tiltak ?? []).map((t) =>
        row('Prioriterte tiltak', `${t.due} · ${t.area}`, t.action),
      ),
      ...(sheet.funn ?? []).flatMap((g) =>
        g.blocks.map((b) => row(g.title, b.title, b.comment ?? '')),
      ),
      ...(sheet.bra ?? []).map((b) => row('Dette fungerer bra', b.title, b.comment ?? '')),
      ...(sheet.orden ?? []).map((t) => row('Dette fungerer bra', '', t)),
      ...(sheet.uvisst ?? []).map((t) => row('Ikkje kontrollert', '', t)),
      ...(sheet.vidare ? [row('Vegen vidare', '', sheet.vidare.text)] : []),
      ...(sheet.grunnlag ? [row('Grunnlaget for rapporten', '', sheet.grunnlag)] : []),
    ];
  });
  return csv(['Versjon', 'Lagra', 'Sendt', 'Del', 'Tittel', 'Tekst'], rows);
}
