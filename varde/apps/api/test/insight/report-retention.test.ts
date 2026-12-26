// 2.24 data class `innsikt` on Postgres: a client's report and its items go with `retention.forget` (scope
// client) with their counts in AuditLog, a dry run only counts them, the ledger deletes a restored copy
// again, a handover lists the approved comments in rapport.csv (no draft, no note «Til oss»), and another
// client's report is never touched.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reportCsv, sentReportsCsv } from '../../src/modules/insight/report-retention.js';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { type ReportView } from './report-support.js';
import { caller, conversation, publishGuide, type Call } from './support.js';

let t: SeminarApp;
let call: Call;
let clientA: string, clientB: string;

const get = async (client: string) =>
  (await call('GET', `/api/admin/clients/${client}/report`)).json<ReportView>();

beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  [clientA, clientB] = (await makeClients(t, ['Rapport A', 'Rapport B'])).map((c) => c.id) as [
    string,
    string,
  ];
  const guide = await publishGuide(call, `Samtaleguide ${t.mark}`);
  for (const [client, name] of [
    [clientA, 'A'],
    [clientB, 'B'],
  ] as const) {
    const made = await conversation(call, {
      guide,
      client,
      name: `Rapport ${name} ${t.mark}`,
      held_on: '2026-11-20',
      ratings: { N2: 'manglar', N3: 'ivaretatt' },
      done: true,
    });
    for (const question of ['N2', 'N3']) {
      const r = await call('POST', `/api/admin/clients/${client}/highlights`, {
        kind: 'interview',
        ref: { interview: made.id, question },
      });
      expect(r.statusCode, r.body).toBe(201);
    }
    // A comment for the client and a note for us on each item.
    for (const i of (await get(client)).items) {
      for (const [field, value] of [
        ['comment', `Kommentar ${name} ${i.id}`],
        ['note', `Til oss ${name} ${i.id}`],
      ] as const) {
        const r = await call('PUT', `/api/admin/clients/${client}/report/items/${i.id}`, {
          field,
          value,
          expect: '',
        });
        expect(r.statusCode, r.body).toBe(200);
      }
    }
  }
}, 180_000);

afterAll(async () => {
  for (const c of [clientA, clientB]) {
    await t.prisma.clientReport.deleteMany({ where: { client_id: c } });
    await t.prisma.clientHighlight.deleteMany({ where: { client_id: c } });
  }
  await t.prisma.auditLog.deleteMany({
    where: {
      what: { startsWith: 'insight.' },
      target: { in: [`client:${clientA}`, `client:${clientB}`] },
    },
  });
  await t.prisma.interview.deleteMany({ where: { round: { name: { contains: t.mark } } } });
  await t.prisma.interviewRound.deleteMany({ where: { name: { contains: t.mark } } });
  await t.close();
});

describe('data class innsikt: the report in handover, forget and the ledger (2.24)', () => {
  it('the handover lists the approved comments only: no draft, no note «Til oss», never another client’s', async () => {
    const [first, second] = (await get(clientA)).items;
    const approved = await call(
      'POST',
      `/api/admin/clients/${clientA}/report/items/${first!.id}/approve`,
      { expect: first!.comment },
    );
    expect(approved.statusCode, approved.body).toBe(200);
    const text = await reportCsv(t.prisma, clientA);
    expect(
      text.startsWith(
        '\uFEFFHøgdepunkt;Nivå;Med;Område;Når;Tittel;Tilrådd oppfølging;Kommentar;Godkjend av;Godkjend\r\n',
      ),
    ).toBe(true);
    expect(text.trim().split('\r\n')).toHaveLength(2);
    expect(text).toContain(first!.comment);
    expect(text).toContain('Syntetisk admin');
    // The other item is a draft nobody approved, and the notes are Vardahei's own.
    expect(text).not.toContain(second!.comment);
    expect(text).not.toContain('Til oss');
    expect(text).not.toContain('Utkast');
    expect(text).not.toContain('Kommentar B');
  });

  it('a sent version is handed over as it was given; one that was only saved is not (2.41)', async () => {
    const url = (rest = '') => `/api/admin/clients/${clientB}/report${rest}`;
    const ok = async (...args: Parameters<Call>) => {
      const r = await call(...args);
      expect(r.statusCode, r.body).toBeLessThan(300);
      return r;
    };
    for (const i of (await get(clientB)).items)
      await ok('POST', url(`/items/${i.id}/approve`), { expect: i.comment });
    const { mark } = (await get(clientB)).report;
    await ok('PUT', url(), { field: 'read', value: true, expect: false, seen: mark });
    await ok('POST', url('/export'), { confirm: mark });
    const header = '\uFEFFVersjon;Lagra;Sendt;Del;Tittel;Tekst\r\n';
    expect(await sentReportsCsv(t.prisma, clientB)).toBe(header);
    await ok('PUT', url('/versions/1/sent'), { sent: true });
    const text = await sentReportsCsv(t.prisma, clientB);
    for (const i of (await get(clientB)).items) expect(text).toContain(i.comment);
    expect(text).toContain('Grunnlaget for rapporten');
    // Vardahei's notes, who sat in the conversation and what was said there are in no copy of the report.
    const kept = JSON.stringify(
      await t.prisma.clientReportExport.findMany({ where: { report: { client_id: clientB } } }),
    );
    for (const secret of ['Til oss', 'Kari Syntetisk', 'dagleg leiar']) {
      expect(text).not.toContain(secret);
      expect(kept).not.toContain(secret);
    }
    expect(await sentReportsCsv(t.prisma, clientA)).toBe(header);
  });

  it('forget by client: a dry run counts, the real run deletes the report with counts in AuditLog, the ledger deletes a restored copy again', async () => {
    const forget = (dry_run: boolean, preview_id?: string) =>
      call('POST', '/api/admin/retention/forget', {
        scope: { scope: 'client', client: clientA },
        reason: 'Kunden ba om sletting (test)',
        dry_run,
        preview_id,
      });
    const preview = await forget(true);
    expect(preview.statusCode, preview.body).toBe(201);
    expect(
      preview.json<{
        highlights: number;
        report_items: number;
        interviews: number;
        total: number;
      }>(),
    ).toMatchObject({
      highlights: 2,
      report_items: 2,
      interviews: 1,
      reports: 1,
      report_exports: 0,
      total: 6,
    });
    expect(await t.prisma.clientReport.count({ where: { client_id: clientA } })).toBe(1);
    const kept = await t.prisma.clientReport.findUniqueOrThrow({ where: { client_id: clientA } });
    const old = {
      report_id: kept.id,
      version: 0,
      parts: {},
      exported_at: new Date(),
      sheet: { format: 1, sheet: { title: 'Lagra ark' }, rounds: [], reviews: [] },
    };
    const versions = () => t.prisma.clientReportExport.count({ where: { report_id: kept.id } });
    await t.prisma.clientReportExport.create({ data: old });
    expect(
      (await forget(false, preview.json<{ preview_id: string }>().preview_id)).statusCode,
    ).toBe(409);
    expect(await versions()).toBe(1);
    const fresh = await forget(true);
    expect(fresh.json()).toMatchObject({
      reports: 1,
      report_items: 2,
      report_exports: 1,
      total: 7,
    });
    const done = await forget(false, fresh.json<{ preview_id: string }>().preview_id);
    expect(await versions()).toBe(0);
    expect(done.json<{ report_items: number }>().report_items).toBe(2);
    expect(await t.prisma.clientReport.count({ where: { client_id: clientA } })).toBe(0);
    expect(
      await t.prisma.clientReportItem.count({ where: { report: { client_id: clientA } } }),
    ).toBe(0);
    const request = await t.prisma.deletionRequest.findFirstOrThrow({
      where: { scope: 'client', scope_ref: { path: ['reports'], array_contains: [kept.id] } },
    });
    expect(request.scope_ref).toEqual({ scope: 'client', client: clientA, reports: [kept.id] });
    const logged = await t.prisma.auditLog.findFirstOrThrow({
      where: { what: 'retention.forget', target: request.id },
    });
    expect(logged.details).toEqual({
      scope: 'client',
      reason: 'Kunden ba om sletting (test)',
      reports: 1,
      report_items: 2,
      report_exports: 1,
    });
    // A restore brings the report back; the ledger (as `ledger apply-db` runs it) takes it away again.
    await t.prisma.clientReport.create({ data: { id: kept.id, client_id: clientA } });
    await t.prisma.clientReportExport.create({ data: old });
    expect((await forget(true)).json()).toMatchObject({
      reports: 1,
      report_items: 0,
      report_exports: 1,
      total: 2,
    });
    const gone = await t.app.get(DeletionLedger).apply();
    expect(await versions()).toBe(0);
    expect(gone).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.clientReport.count({ where: { id: kept.id } })).toBe(0);
    // The other client's report is untouched.
    expect((await get(clientB)).items).toHaveLength(2);
    // And so is the version it was sent.
    expect((await reportCsv(t.prisma, clientB)).trim().split('\r\n')).toHaveLength(3);
    expect(await sentReportsCsv(t.prisma, clientB)).toContain('Kommentar B');
  });
});
