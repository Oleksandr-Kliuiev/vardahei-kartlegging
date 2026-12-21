// 2.23 data class `innsikt` on Postgres: a client's highlights go with `retention.forget` (scope client)
// with their count in AuditLog, a dry run only counts them, the ledger deletes a restored copy again, a
// handover lists them (references only), and another client's highlights are never touched.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { highlightsCsv } from '../../src/modules/insight/insight-retention.js';
import { DeletionLedger } from '../../src/modules/retention/ledger.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { caller, conversation, publishGuide, type Call } from './support.js';

let t: SeminarApp;
let call: Call;
let clientA: string, clientB: string;
let talkA: string, talkB: string;

beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  [clientA, clientB] = (await makeClients(t, ['Innsikt A', 'Innsikt B'])).map((c) => c.id) as [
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
      name: `Innsikt ${name} ${t.mark}`,
      held_on: '2026-11-20',
      ratings: { N2: 'manglar', N3: 'ivaretatt' },
      done: true,
    });
    if (client === clientA) talkA = made.id;
    else talkB = made.id;
  }
  for (const [client, talk] of [
    [clientA, talkA],
    [clientB, talkB],
  ] as const)
    for (const question of ['N2', 'N3']) {
      const r = await call('POST', `/api/admin/clients/${client}/highlights`, {
        kind: 'interview',
        ref: { interview: talk, question },
      });
      expect(r.statusCode, r.body).toBe(201);
    }
});

afterAll(async () => {
  await t.prisma.clientHighlight.deleteMany({ where: { client_id: { in: [clientA, clientB] } } });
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

describe('data class innsikt: handover, forget and the ledger (2.23)', () => {
  it('the handover lists the client’s highlights by reference, never another client’s', async () => {
    const text = await highlightsCsv(t.prisma, clientA);
    expect(text.startsWith('﻿Type;Nivå;Referanse;Merkt av;Dato\r\n')).toBe(true);
    expect(text.trim().split('\r\n')).toHaveLength(3);
    expect(text).toContain('Spørsmål i ein samtale;Må følgjast opp;');
    expect(text).toContain(`interview=${talkA} question=N2`);
    expect(text).not.toContain(talkB);
  });

  it('forget by client: a dry run counts, the real run deletes with the count in AuditLog, the ledger deletes a restored copy again', async () => {
    const forget = (dry_run: boolean, preview_id?: string) =>
      call('POST', '/api/admin/retention/forget', {
        scope: { scope: 'client', client: clientA },
        reason: 'Kunden ba om sletting (test)',
        dry_run,
        preview_id,
      });
    const preview = await forget(true);
    expect(preview.statusCode, preview.body).toBe(201);
    expect(preview.json<{ highlights: number; interviews: number; total: number }>()).toMatchObject(
      {
        highlights: 2,
        interviews: 1,
        total: 3,
      },
    );
    expect(await t.prisma.clientHighlight.count({ where: { client_id: clientA } })).toBe(2);
    const kept = await t.prisma.clientHighlight.findMany({ where: { client_id: clientA } });
    const done = await forget(false, preview.json<{ preview_id: string }>().preview_id);
    expect(done.json<{ highlights: number }>().highlights).toBe(2);
    expect(await t.prisma.clientHighlight.count({ where: { client_id: clientA } })).toBe(0);
    const request = await t.prisma.deletionRequest.findFirstOrThrow({
      where: {
        scope: 'client',
        scope_ref: { path: ['highlights'], array_contains: [kept[0]!.id] },
      },
    });
    expect(request.scope_ref).toMatchObject({ client: clientA });
    expect([...(request.scope_ref as { highlights: string[] }).highlights].sort()).toEqual(
      kept.map((h) => h.id).sort(),
    );
    const logged = await t.prisma.auditLog.findFirstOrThrow({
      where: { what: 'retention.forget', target: request.id },
    });
    expect(logged.details).toEqual({
      scope: 'client',
      reason: 'Kunden ba om sletting (test)',
      highlights: 2,
    });
    // A restore brings a row back; the ledger (as `ledger apply-db` runs it) takes it away again.
    const back = kept[0]!;
    await t.prisma.clientHighlight.create({
      data: {
        id: back.id,
        client_id: back.client_id,
        kind: back.kind,
        source: back.source,
        ref: back.ref as object,
        level: back.level,
        created_by: back.created_by,
      },
    });
    const gone = await t.app.get(DeletionLedger).apply();
    expect(gone).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.clientHighlight.count({ where: { id: back.id } })).toBe(0);
    // The other client's highlights are untouched.
    expect(await t.prisma.clientHighlight.count({ where: { client_id: clientB } })).toBe(2);
  });
});
