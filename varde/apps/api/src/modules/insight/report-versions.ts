import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type ClientReportExport, Prisma } from '@prisma/client';
import { SECTIONS } from './report-input.js';
import type { Sheet } from './report-sheet.js';

/** `kept`: the sheet is the one that was saved, though the world around it has moved on (`stands`). */
type Print = { mark: string; sheet: Sheet; kept?: boolean };

/** What is kept of a saved version (2.41, decision of 24.12): the sheet the client was given, and what was known
 * by then, for the next report to compare with. `format` is for a sheet that will look otherwise some day. */
export interface Kept {
  format: 1;
  sheet: Sheet;
  /** The latest round of each survey, and the done technical reviews. */
  rounds: string[];
  reviews: string[];
}
export const keptOf = (json: Prisma.JsonValue | null): Kept | null =>
  (json as { format?: unknown } | null)?.format === 1 ? (json as unknown as Kept) : null;

/** What a sheet says of the world around the report, which goes on after it is saved: what became of the report
 * before, and what comes next. */
export const around = ({ samandrag, tal, endring, vidare }: Sheet) => ({
  samandrag,
  tal,
  endring,
  vidare,
});
/** The rest of it: what somebody chose and wrote, and what the sources say. */
function chosen(sheet: Sheet) {
  const { endring, vidare, tal, samandrag, ...rest } = JSON.parse(JSON.stringify(sheet)) as Sheet;
  const good = endring?.good;
  return {
    ...rest,
    // Whether the section is there is a choice.
    endring: !!endring,
    vidare: !!vidare,
    tal: tal && { ...tal, zone_before: null },
    samandrag:
      good && samandrag?.endsWith(good) ? samandrag.slice(0, -good.length).trim() : samandrag,
  };
}
/** Nobody has changed the report since it was saved: a measure that is done since, a later round or a new date in
 * the plan is news for the next report, and does not make this one another than the PDF the client has. */
export const stands = (now: Sheet, saved: Sheet) => isDeepStrictEqual(chosen(now), chosen(saved));

/** Of a version saved before sheets were kept: the points to follow up that were in it, written down when the
 * report was ended. Enough to say what became of them; not a sheet to open. */
export interface Noted {
  format: 0;
  points: { item: string; title: string }[];
}
export const notedOf = (json: Prisma.JsonValue | null): Noted | null =>
  (json as { format?: unknown } | null)?.format === 0 ? (json as unknown as Noted) : null;

function fingerprints(sheet: Sheet) {
  const digest = (value: unknown) =>
    createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const { title, meta, footer, sprak } = sheet;
  return {
    ramme: digest({ title, meta, footer, sprak }),
    ...(sheet.intro ? { intro: digest(sheet.intro) } : {}),
    ...Object.fromEntries(
      SECTIONS.flatMap((k) => (sheet[k] == null ? [] : [[k, digest(sheet[k])]])),
    ),
    ...(sheet.orden ? { bra: digest([sheet.bra, sheet.orden]) } : {}),
    // The control points (2.30) stand under «Nøkkeltal»: a change of them is a change there.
    ...(sheet.kontroll ? { tal: digest([sheet.tal, sheet.kontroll]) } : {}),
  };
}

// Compare any two versions in the UI with equality labels valid for this one response.
// Neither the historic section hashes nor the material they describe leave the server.
export function versionView(
  history: ClientReportExport[],
  number: number,
  print: Print,
  approved: boolean,
) {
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
  // Of the report being worked on: the last version of an ended one is not a version of this.
  const own = history.filter((v) => v.number === number);
  const current = approved && own[0]?.mark === print.mark ? own[0] : null;
  return {
    version: current?.version ?? null,
    previous_sent_at: current?.sent_at ? null : (own.find((v) => v.sent_at)?.sent_at ?? null),
    exported: current ? { by: current.exported_by, at: current.exported_at } : null,
    sent: current?.sent_at ? { by: current.sent_by, at: current.sent_at } : null,
    parts: parts(print.kept && own[0] ? own[0].parts : fingerprints(print.sheet)),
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
      parts: fingerprints(print.sheet),
    },
  });
}
