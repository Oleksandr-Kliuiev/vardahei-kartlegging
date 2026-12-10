// 2.27 (integration): «Eitt språk» — the portal's words and what the client gets are one setting, audited;
// each person's points or words is that person's own, also audited; nothing else is accepted.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { startApp, type TestApp } from '../support/auth-app.js';

let t: TestApp, db: PrismaService;
let before: { value: Prisma.JsonValue; updated_by: string } | null = null;
const a = `test-sprak-a-${randomUUID()}`,
  b = `test-sprak-b-${randomUUID()}`;
const cookies = new Map<string, string>();

async function signIn(oid: string) {
  const session = await t.store.create({
    oid,
    name: 'Syntetisk Admin',
    via: 'entra',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  cookies.set(oid, t.app.getHttpAdapter().getInstance().signCookie(session.sid));
}
const call = (who: string, method: 'GET' | 'PUT', url: string, payload?: object) =>
  t.app
    .getHttpAdapter()
    .getInstance()
    .inject({
      method,
      url,
      ...(payload ? { payload } : {}),
      headers: { cookie: `__Host-varde_session=${encodeURIComponent(cookies.get(who) ?? '')}` },
    });

beforeAll(async () => {
  t = await startApp({ PUBLIC_URL: 'https://example.invalid' });
  db = t.app.get(PrismaService);
  await signIn(a);
  await signIn(b);
  before = await db.appSetting.findUnique({ where: { key: 'sprak' } });
  await db.appSetting.deleteMany({ where: { key: 'sprak' } });
});
afterAll(async () => {
  if (before)
    await db.appSetting.upsert({
      where: { key: 'sprak' },
      create: { key: 'sprak', value: before.value as Prisma.InputJsonValue, updated_by: before.updated_by },
      update: { value: before.value as Prisma.InputJsonValue, updated_by: before.updated_by },
    });
  else await db.appSetting.deleteMany({ where: { key: 'sprak' } });
  await db.appSetting.deleteMany({ where: { key: { in: [`visning:${a}`, `visning:${b}`] } } });
  await db.auditLog.deleteMany({ where: { who: { in: [a, b] } } });
  await t.app.close();
});

describe('eitt språk: words, what the client gets, and each person\'s points or words (2.27)', () => {
  it('without a saved setting: the words of «Innsikt» and points, for everyone', async () => {
    const r = await call(a, 'GET', '/api/admin/sprak');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ordsett: 'handling', kunde: 'poeng', saved: false, visning: 'poeng' });
  });

  it('the portal setting is saved once for all, audited, and refuses anything else', async () => {
    expect((await call(a, 'PUT', '/api/admin/sprak', { ordsett: 'raudt', kunde: 'poeng' })).statusCode).toBe(400);
    expect((await call(a, 'PUT', '/api/admin/sprak', { ordsett: 'farge', kunde: 'ord', x: 1 })).statusCode).toBe(400);
    const r = await call(a, 'PUT', '/api/admin/sprak', { ordsett: 'tilstand', kunde: 'ord' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ordsett: 'tilstand', kunde: 'ord', saved: true });
    // Another person reads the same words.
    expect((await call(b, 'GET', '/api/admin/sprak')).json()).toMatchObject({ ordsett: 'tilstand', kunde: 'ord' });
    expect(await db.auditLog.count({ where: { who: a, what: 'settings.sprak', target: 'app_setting:sprak' } })).toBe(1);
  });

  it('points or words is each person\'s own and is remembered', async () => {
    expect((await call(a, 'PUT', '/api/admin/sprak/visning', { visning: 'tal' })).statusCode).toBe(400);
    const r = await call(a, 'PUT', '/api/admin/sprak/visning', { visning: 'ord' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ visning: 'ord' });
    expect((await call(a, 'GET', '/api/admin/sprak')).json()).toMatchObject({ visning: 'ord' });
    expect((await call(b, 'GET', '/api/admin/sprak')).json()).toMatchObject({ visning: 'poeng' });
    expect(await db.auditLog.count({ where: { who: a, what: 'settings.visning', target: 'app_setting:visning' } })).toBe(1);
  });

  it('without a session nothing is read or written', async () => {
    const r = await t.app.getHttpAdapter().getInstance().inject({ method: 'GET', url: '/api/admin/sprak' });
    expect(r.statusCode).toBe(401);
  });
});
