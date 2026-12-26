import { createHash } from 'node:crypto';
import { type ClientReportExport, Prisma } from '@prisma/client';
import { canonical, type DocNode, keyOf, partOf } from '@varde/schema/report-doc';
import { SECTIONS } from './report-input.js';
import type { Sheet } from './report-sheet.js';

type Print = { mark: string; sheet: Sheet & { doc: DocNode } };

/** What is kept of a saved version (2.41, decision of 24.12): the sheet the client was given, and what was known
 * by then, for the next report to compare with. `format` is for a sheet that will look otherwise some day. */
export interface Kept {
  format: 1;
  /** `doc`: the report as it was printed (2.43); a version from before it was a document has the sheet alone. */
  sheet: Sheet & { doc?: DocNode };
  /** The latest round of each survey, and the done technical reviews. */
  rounds: string[];
  reviews: string[];
}
export const keptOf = (json: Prisma.JsonValue | null): Kept | null =>
  (json as { format?: unknown } | null)?.format === 1 ? (json as unknown as Kept) : null;

/** Of a version saved before sheets were kept: the points to follow up that were in it, written down when the
 * report was ended. Enough to say what became of them; not a sheet to open. */
export interface Noted {
  format: 0;
  points: { item: string; title: string }[];
}
export const notedOf = (json: Prisma.JsonValue | null): Noted | null =>
  (json as { format?: unknown } | null)?.format === 0 ? (json as unknown as Noted) : null;

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** The fingerprint a report had before it was a document: of the sheet as it was composed. */
export const legacyMark = (sheet: Sheet) => digest(sheet).slice(0, 32);

/** What the parts of the report say, so two versions can be compared part by part. `format`: one from before 24.12
 * was counted in another way, and is not compared with these. */
const PARTS = 2;
function fingerprints(doc: DocNode) {
  const known = new Set<string>(['ramme', ...SECTIONS]);
  const parts = new Map<string, string[]>();
  const order: string[] = [];
  for (const n of doc.content ?? []) {
    const part = partOf(keyOf(n) ?? '');
    const name = known.has(part) ? part : 'eige';
    parts.set(name, [...(parts.get(name) ?? []), canonical(n)]);
    if (name !== 'eige' && order.at(-1) !== name) order.push(name);
  }
  return {
    format: PARTS,
    ...Object.fromEntries([...parts].map(([k, said]) => [k, digest(said)])),
    rekkje: digest(order),
  };
}

// Compare any two versions in the UI with equality labels valid for this one response.
// Neither the historic section hashes nor the material they describe leave the server.
export function versionView(history: ClientReportExport[], number: number, print: Print) {
  const labels = new Map<string, number>();
  function parts(json: Prisma.JsonValue) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
    const { format, ...rest } = json;
    if (format !== PARTS) return null;
    return Object.fromEntries(
      Object.entries(rest).map(([part, hash]) => {
        if (typeof hash !== 'string') return [part, null];
        if (!labels.has(hash)) labels.set(hash, labels.size + 1);
        return [part, labels.get(hash)];
      }),
    );
  }
  // Of the report being worked on: the last version of an ended one is not a version of this.
  const own = history.filter((v) => v.number === number);
  const current = own[0]?.mark === print.mark ? own[0] : null;
  return {
    version: current?.version ?? null,
    previous_sent_at: current?.sent_at ? null : (own.find((v) => v.sent_at)?.sent_at ?? null),
    exported: current ? { by: current.exported_by, at: current.exported_at } : null,
    sent: current?.sent_at ? { by: current.sent_by, at: current.sent_at } : null,
    parts: parts(fingerprints(print.sheet.doc)),
    history: history.map((v) => ({
      version: v.version,
      number: v.number,
      /** The sheet is kept: it can be opened and printed again. */
      kept: keptOf(v.sheet) !== null,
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
  report: { number: number; rounds: string[]; reviews: string[] },
) {
  const { number, rounds, reviews } = report;
  const kept: Kept = { format: 1, sheet: print.sheet, rounds, reviews };
  const sheet = kept as unknown as Prisma.InputJsonValue;
  const previous = await latestVersion(tx, report_id);
  if (previous?.mark === print.mark && previous.number === number) {
    // Saved before sheets were kept, and still the same: it is kept from now on.
    if (!keptOf(previous.sheet))
      await tx.clientReportExport.update({
        where: { report_id_version: { report_id, version: previous.version } },
        data: { sheet },
      });
    return previous;
  }
  // A version replaced before it was sent was never the client's: its texts go (the row stays).
  await tx.clientReportExport.updateMany({
    where: { report_id, number, sent_at: null },
    data: { sheet: Prisma.DbNull },
  });
  const exported_at = new Date();
  const version = (previous?.version ?? 0) + 1;
  const data = { exported_at, exported_by: by, sent_at: null, sent_by: null };
  await tx.clientReport.update({
    where: { id: report_id },
    data: { ...data, exported_mark: print.mark, sent_mark: null },
  });
  return tx.clientReportExport.create({
    data: {
      ...data,
      report_id,
      version,
      number,
      sheet,
      mark: print.mark,
      parts: fingerprints(print.sheet.doc),
    },
  });
}
