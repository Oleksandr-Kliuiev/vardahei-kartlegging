import { createHash } from 'node:crypto';
import type { ClientReportExport, Prisma } from '@prisma/client';
import { SECTIONS } from './report-input.js';
import type { Sheet } from './report-sheet.js';

type Print = { mark: string; sheet: Sheet };

function fingerprints(sheet: Sheet) {
  const digest = (value: unknown) =>
    createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const { title, meta, footer, sprak } = sheet;
  return {
    ramme: digest({ title, meta, footer, sprak }),
    ...Object.fromEntries(SECTIONS.map((k) => [k, sheet[k] === null ? null : digest(sheet[k])])),
    // The control points (2.30) stand under «Nøkkeltal»: a change of them is a change there.
    ...(sheet.kontroll ? { tal: digest([sheet.tal, sheet.kontroll]) } : {}),
  };
}

// Compare any two versions in the UI with equality labels valid for this one response.
// Neither the historic section hashes nor the material they describe leave the server.
export function versionView(history: ClientReportExport[], print: Print, approved: boolean) {
  const labels = new Map<string, number>();
  function parts(json: Prisma.JsonValue) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
    return Object.fromEntries(
      Object.entries(json).map(([part, hash]) => {
        if (typeof hash !== 'string') return [part, null];
        if (!labels.has(hash)) labels.set(hash, labels.size + 1);
        return [part, labels.get(hash)];
      }),
    );
  }
  const current = approved && history[0]?.mark === print.mark ? history[0] : null;
  return {
    version: current?.version ?? null,
    previous_sent_at: current?.sent_at ? null : (history.find((v) => v.sent_at)?.sent_at ?? null),
    exported: current ? { by: current.exported_by, at: current.exported_at } : null,
    sent: current?.sent_at ? { by: current.sent_by, at: current.sent_at } : null,
    parts: parts(fingerprints(print.sheet)),
    history: history.map((v) => ({
      version: v.version,
      at: v.exported_at,
      by: v.exported_by,
      sent: v.sent_at ? { at: v.sent_at, by: v.sent_by } : null,
      parts: parts(v.parts),
    })),
  };
}

export function latestVersion(tx: Prisma.TransactionClient, report_id: string) {
  return tx.clientReportExport.findFirst({ where: { report_id }, orderBy: { version: 'desc' } });
}

// The caller holds the report lock. Reprinting identical content does not lose a sent mark.
export async function recordVersion(
  tx: Prisma.TransactionClient,
  report_id: string,
  print: Print,
  by: string,
) {
  const previous = await latestVersion(tx, report_id);
  if (previous?.mark === print.mark) return previous;
  const exported_at = new Date();
  const version = (previous?.version ?? 0) + 1;
  const data = { exported_at, exported_by: by, sent_at: null, sent_by: null };
  await tx.clientReport.update({
    where: { id: report_id },
    data: { ...data, exported_mark: print.mark, sent_mark: null },
  });
  return tx.clientReportExport.create({
    data: { ...data, report_id, version, mark: print.mark, parts: fingerprints(print.sheet) },
  });
}
