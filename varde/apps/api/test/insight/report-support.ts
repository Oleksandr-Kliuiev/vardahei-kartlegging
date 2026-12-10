// «Rapport» tests (2.24): the shape of GET /report as the tests read it, the numbers of a text, and the
// cleanup of the fixture clients' reports, highlights and their AuditLog.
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
    zone_word: string;
    respondents: number | null;
    follow: number;
  } | null;
  tiltak: { item: string; due: string; area: string; action: string }[] | null;
  funn: { area: string; title: string; blocks: SheetBlockView[] }[] | null;
  bra: SheetBlockView[] | null;
  grunnlag: string | null;
  footer: string[];
  print: boolean;
}
export interface ReportView {
  client: { id: string; name: string };
  report: {
    id: string;
    sections: Record<string, boolean>;
    tone: 'kort' | 'lang';
    read: { by: string; at: string } | null;
    mark: string;
    exported: { by: string; at: string } | null;
    sent: { by: string; at: string } | null;
    rev: number;
  };
  items: ReportItemView[];
  sheet: SheetView;
}

/** «3», «6», «1,9»: every number a text writes. */
export const numbersIn = (text: string) => text.match(/\d+(?:,\d+)?/g) ?? [];
