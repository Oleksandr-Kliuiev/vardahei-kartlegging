// «Rapport» tests (2.24): the shape of GET /report as the tests read it, the numbers of a text, the
// cleanup of the fixture clients' reports, highlights and their AuditLog, and the portal's «Eitt språk»
// setting put back after a test that changes it (2.29).
import type { Prisma } from '@prisma/client';
import type { DocNode } from '@varde/schema/report-doc';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { clients } from '../support/fixtures.js';

export async function cleanReports(prisma: PrismaService) {
  const ids = (
    await prisma.client.findMany({
      where: { slug: { in: clients().map((c) => c.slug) } },
      select: { id: true },
    })
  ).map((c) => c.id);
  await prisma.clientReport.deleteMany({ where: { client_id: { in: ids } } });
  await prisma.clientHighlight.deleteMany({ where: { client_id: { in: ids } } });
  await prisma.auditLog.deleteMany({
    where: { what: { startsWith: 'insight.' }, target: { in: ids.map((id) => `client:${id}`) } },
  });
}

export interface ReportItemView {
  id: string;
  highlight: string;
  kind: string;
  origin: string;
  level: 'kritisk' | 'bor' | 'ok';
  included: boolean;
  available: boolean;
  area: string;
  due: string | null;
  title: string;
  title_default: string | null;
  action: string;
  comment: string;
  note: string;
  status: 'tom' | 'utkast' | 'godkjend';
  stale: boolean;
  from: 'eige' | 'mal';
  length: 'kort' | 'lang' | null;
  approved: { by: string; at: string } | null;
}
export interface SheetBlockView {
  item: string;
  title: string;
  source: string;
  level: string;
  comment: string | null;
  draft: boolean;
}
export interface SheetView {
  title: string;
  meta: string;
  samandrag: string | null;
  tal: {
    zone: number | null;
    zone_label: string;
    zone_word: string;
    zone_note: string | null;
    respondents: number | null;
    follow: number;
  } | null;
  tiltak: { item: string; due: string; area: string; action: string }[] | null;
  funn: { area: string; title: string; blocks: SheetBlockView[] }[] | null;
  bra: SheetBlockView[] | null;
  endring?: {
    line: string;
    good: string | null;
    rows: { what: string; before: string; now: string; before_when: string; word: string }[];
    points: { title: string; became: string; now: string; where?: string; word: string }[];
    note: string | null;
  };
  orden?: string[];
  uvisst?: string[];
  vidare?: { text: string };
  grunnlag: string | null;
  footer: string[];
  print: boolean;
  sprak: { ordsett: string; kunde: string };
  /** The report as somebody has it (2.43). */
  doc: DocNode;
}
export interface ReportView {
  client: { id: string; name: string };
  report: {
    id: string;
    sections: Record<string, boolean>;
    tone: 'kort' | 'lang';
    read: { by: string; at: string } | null;
    mark: string;
    version: number | null;
    history: {
      version: number;
      number: number;
      kept: boolean;
      sent: { by: string } | null;
      parts: Record<string, number | null>;
    }[];
    parts: Record<string, number | null>;
    exported: { by: string; at: string } | null;
    sent: { by: string; at: string } | null;
    rev: number;
    number: number;
    has: { endring: boolean; uvisst: boolean };
  };
  items: ReportItemView[];
  sheet: SheetView;
  document: {
    doc: DocNode;
    hash: string;
    own: string[];
    moved: string[];
    gone: string[];
    news: boolean;
  };
}

/** «3», «6», «1,9»: every number a text writes. */
export const numbersIn = (text: string) => text.match(/\d+(?:,\d+)?/g) ?? [];

/** The portal's words and what the client gets as they are now: the returned function puts them back
 * and removes the AuditLog of the changes made since. */
export async function keepSprak(prisma: PrismaService) {
  const since = new Date();
  const before = await prisma.appSetting.findUnique({ where: { key: 'sprak' } });
  return async () => {
    if (before)
      await prisma.appSetting.upsert({
        where: { key: 'sprak' },
        create: {
          key: 'sprak',
          value: before.value as Prisma.InputJsonValue,
          updated_by: before.updated_by,
        },
        update: { value: before.value as Prisma.InputJsonValue, updated_by: before.updated_by },
      });
    else await prisma.appSetting.deleteMany({ where: { key: 'sprak' } });
    await prisma.auditLog.deleteMany({ where: { what: 'settings.sprak', at: { gte: since } } });
  };
}
