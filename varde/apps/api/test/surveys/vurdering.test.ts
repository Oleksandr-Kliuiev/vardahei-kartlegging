// «Korleis vi vurderer» (integration, 17.12): the page reads the points of the newest published version
// of every scored survey, the zone limits of its definition and k — what Varde counts with — and only
// for a signed-in admin.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MetricsService } from '../../src/modules/metrics/metrics.service.js';
import { SeedTemplatesService } from '../../src/modules/surveys/seed-templates.js';
import type { Vurdering } from '../../src/modules/surveys/vurdering.service.js';
import { SEED_DIR, seedContent } from '../support/seed-dir.js';
import { startApp, type TestApp } from '../support/auth-app.js';

let t: TestApp;
let cookie = '';
const oid = `test-vurdering-${randomUUID()}`;
const get = (withCookie: boolean) =>
  t.app
    .getHttpAdapter()
    .getInstance()
    .inject({
      method: 'GET',
      url: '/api/admin/vurdering',
      headers: withCookie ? { cookie: `__Host-varde_session=${encodeURIComponent(cookie)}` } : {},
    });

beforeAll(async () => {
  t = await startApp({ PUBLIC_URL: 'https://example.invalid' });
  await t.app.get(SeedTemplatesService).seedTemplates(SEED_DIR, 'test-vurdering');
  await t.app.get(MetricsService).seedMetrics(SEED_DIR);
  const session = await t.store.create({
    oid,
    name: 'Syntetisk Admin',
    via: 'entra',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  cookie = t.app.getHttpAdapter().getInstance().signCookie(session.sid);
});
afterAll(async () => {
  await t.app.close();
});

describe('korleis vi vurderer: points, zone limits and k as Varde counts (17.12)', () => {
  it('needs an admin session', async () => {
    expect((await get(false)).statusCode).toBe(401);
  });

  it('gives the scored security survey with its points, its zone limits and k', async () => {
    const r = await get(true);
    expect(r.statusCode).toBe(200);
    const body = r.json<Vurdering>();
    expect(body.k).toBe(3);
    expect(body.admin_k).toBeGreaterThanOrEqual(1);
    // KI has no points: only scored surveys are listed.
    expect(body.surveys.map((s) => s.key)).not.toContain('ki');
    const s = body.surveys.find((x) => x.key === 'tryggleik');
    expect(s).toBeDefined();
    expect(s!.zone).toEqual({
      person: { bounds: [1, 2, 3], compare: '>=' },
      aggregate: { bounds: [0.5, 1.5, 2.5], compare: '>' },
    });
    // Every point in the page is the point of the published version.
    const seeded = seedContent('tryggleik.2026-10-13').questions as {
      id: string;
      part: string;
      options?: { id: string; score?: number }[];
    }[];
    const expected = seeded
      .filter((q) => q.part === 'common' && q.options?.some((o) => typeof o.score === 'number'))
      .map((q) => ({
        id: q.id,
        scores: Object.fromEntries(q.options!.map((o) => [o.id, o.score])),
      }));
    expect(
      s!.scored.map((q) => ({
        id: q.id,
        scores: Object.fromEntries(q.options.map((o) => [o.id, o.score])),
      })),
    ).toEqual(expected);
    expect(s!.scored).toHaveLength(16);
    expect(s!.scored.find((q) => q.id === 'F4')!.options[0]).toMatchObject({
      label: 'Ja',
      score: 3,
    });
    expect(s!.unscored.map((q) => q.id)).toEqual(
      expect.arrayContaining(['F1', 'F2', 'F15', 'F20', 'F21', 'F22']),
    );
    expect(s!.leader_questions).toBeGreaterThan(0);
  });
});
