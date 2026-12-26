// 2.23 Kundeinnsikt on Postgres: the «Innsikt» view of a client (its latest released round read as the
// client report reads it, its latest finished conversation), «Høgdepunkt» on and off, the same mark twice,
// a second admin, every refusal of the server (another client's finding, a hidden theme, a round without a
// released result, a question without a rating, the kinds reserved for 2.25), AuditLog with ids only, and
// the negative test: no number of a group privacy hides ever leaves in the view. Eitt språk (2.28): the
// share of answers with high risk of the round and each theme, the dashboard's «kritisk andel», and
// whether a finding is a risk or an opportunity.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MetricsService } from '../../src/modules/metrics/metrics.service.js';
import { PrivacyService } from '../../src/modules/privacy/privacy.service.js';
import { RoundInsight } from '../../src/modules/reports/round-insight.js';
import { RoundsService } from '../../src/modules/rounds/rounds.service.js';
import { dashboardFixture, type DashboardFixture } from '../dashboard/fixture.js';
import { clients } from '../support/fixtures.js';
import { type Call, caller, conversation, publishGuide } from './support.js';

let f: DashboardFixture;
let call: Call;
let other: Record<string, string>;
let daco: { id: string; slug: string };
let guide: string;
const mark = `zzinnsikt${Date.now().toString(36)}`;

interface View {
  client: { id: string; name: string };
  k: number;
  round: {
    id: string;
    name: string;
    respondents: number | null;
    zone: { mean: number | null; zone: number | null; critical: number | null };
    themes: (
      | { id: string; source: string; hidden: true }
      | {
          id: string;
          source: string;
          hidden: false;
          mean: number;
          zone: number;
          critical: number | null;
          level: string;
        }
    )[];
    findings: {
      id: string;
      key: string;
      source: string;
      level: string;
      severity: string;
      text: string;
      tal: string;
    }[];
    hidden_groups: { id: string; label: string }[];
  } | null;
  round_pending: { name: string; open: boolean } | null;
  interview: {
    id: string;
    counts: Record<string, number>;
    questions: { id: string; rating: string; level: string; source: string }[];
  } | null;
  interview_pending: { name: string } | null;
  highlights: { id: string; kind: string; source: string; level: string; title: string | null }[];
}
const view = async (client: string, cookie?: Record<string, string>) => {
  const r = await call('GET', `/api/admin/clients/${client}/insight`, undefined, cookie);
  expect(r.statusCode, r.body).toBe(200);
  return { body: r.body, v: r.json<View>() };
};
const markIt = (client: string, body: unknown) =>
  call('POST', `/api/admin/clients/${client}/highlights`, body);
/** Highlights of the fixture's clients and their AuditLog rows: none before, none after. */
async function forgetFixture() {
  const ids = (
    await f.prisma.client.findMany({
      where: { slug: { in: clients().map((c) => c.slug) } },
      select: { id: true },
    })
  ).map((c) => c.id);
  await f.prisma.clientHighlight.deleteMany({ where: { client_id: { in: ids } } });
  await f.prisma.auditLog.deleteMany({
    where: { what: { startsWith: 'insight.' }, target: { in: ids.map((id) => `client:${id}`) } },
  });
}
const block = async (round: string, slug: string) => {
  const c = await f.prisma.client.findUniqueOrThrow({ where: { slug } });
  const r = await f.app.get(RoundInsight).block(round, { id: c.id, slug });
  if (r.status !== 'ok') throw new Error(`no block for ${slug}`);
  return r.block;
};

beforeAll(async () => {
  f = await dashboardFixture();
  // The highlights of the fixture's clients start empty whatever ran before on this database.
  await forgetFixture();
  call = caller(f.app, f.cookie);
  const second = await f.store.create({
    oid: 'test:innsikt-second',
    name: 'Andre admin',
    via: 'entra',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  other = {
    '__Host-varde_session': f.app.getHttpAdapter().getInstance().signCookie(second.sid),
  };
  daco = await f.prisma.client.findUniqueOrThrow({
    where: { slug: 'daco' },
    select: { id: true, slug: true },
  });
  guide = await publishGuide(call, `Samtaleguide ${mark}`);
}, 180_000);

afterAll(async () => {
  await forgetFixture();
  await f.prisma.interview.deleteMany({ where: { round: { name: { contains: mark } } } });
  await f.prisma.interviewRound.deleteMany({ where: { name: { contains: mark } } });
  await f.close();
});

describe('the view (2.23)', () => {
  it('reads the latest released round as the client report does, and says when nothing is there yet', async () => {
    const { v } = await view(daco.id);
    expect(v.client.id).toBe(daco.id);
    expect(v.k).toBe(3);
    expect(v.round).not.toBeNull();
    const same = await block(v.round!.id, 'daco');
    expect(v.round!.findings.map((x) => x.id)).toEqual(same.findings.map((x) => x.id));
    expect(v.round!.respondents).toBe(same.respondents);
    // The tryggleik round: themes as the report's questions, with the same numbers.
    const report = (
      await call(
        'GET',
        `/api/admin/round-clients/${(await f.prisma.roundClient.findFirstOrThrow({ where: { round_id: f.tryggleik, client_id: daco.id } })).id}/report`,
      )
    ).json<{
      zone: { mean: number | null; critical: number | null; zone: number | null } | null;
      questions: {
        id: string;
        mean: number | null;
        zone: number | null;
        critical: number | null;
      }[];
      findings: { key: string; severity: string }[];
    }>();
    const themes = (await block(f.tryggleik, 'daco')).themes;
    expect(themes.map((t) => [t.id, t.mean, t.zone, t.critical])).toEqual(
      report.questions.map((q) => [q.id, q.mean, q.zone, q.critical]),
    );
    // 2.28: «Svar med høg risiko» is the dashboard's «kritisk andel» (orange and red answers of all),
    // the same metric for the round and each theme; hidden with the rest of a hidden theme.
    const tb = await block(f.tryggleik, 'daco');
    expect(tb.zone).toEqual(report.zone);
    expect(tb.zone.critical).toEqual(expect.any(Number));
    const dash = (
      await call('GET', `/api/admin/dashboard?round=${f.tryggleik}&client=${daco.id}`)
    ).json<{
      zones: { critical: number | null; questions: { id: string; critical: number | null }[] };
    }>();
    expect(tb.zone.critical).toBe(dash.zones.critical);
    for (const t of tb.themes) {
      if (t.mean === null) continue;
      expect(t.critical, t.id).toBe(dash.zones.questions.find((q) => q.id === t.id)?.critical);
    }
    // A finding says whether it is a risk or an opportunity, as the client report has it.
    expect(tb.findings.length).toBeGreaterThan(0);
    for (const x of tb.findings) {
      expect(['risk', 'opportunity']).toContain(x.severity);
      const twin = report.findings.find((r) => r.key === x.key);
      if (twin) expect(x.severity).toBe(twin.severity);
    }
    // The view passes both on as the block has them.
    expect(v.round!.zone).toEqual(same.zone);
    expect(v.round!.findings.map((x) => [x.id, x.severity])).toEqual(
      same.findings.map((x) => [x.id, x.severity]),
    );
    expect(v.round!.themes.flatMap((t) => (t.hidden ? [] : [[t.id, t.critical]]))).toEqual(
      same.themes.flatMap((t) => (t.mean === null ? [] : [[t.id, t.critical]])),
    );
    expect(v.interview).toBeNull();
    // A client without any round: no block, nothing pending.
    const lone = await f.prisma.client.create({ data: { slug: `${mark}-ny`, name: 'Ny kunde' } });
    try {
      const empty = (await view(lone.id)).v;
      expect(empty).toMatchObject({
        round: null,
        round_pending: null,
        interview: null,
        highlights: [],
      });
    } finally {
      await f.prisma.client.delete({ where: { id: lone.id } });
    }
    expect(
      (await call('GET', `/api/admin/clients/${daco.id}/insight`, undefined, {})).statusCode,
    ).toBe(401);
    expect(
      (await call('GET', '/api/admin/clients/00000000-0000-4000-8000-000000000000/insight'))
        .statusCode,
    ).toBe(404);
  });

  it('never carries a number of a group privacy hides (negative test, every client)', async () => {
    const privacy = f.app.get(PrivacyService);
    const defs = (await f.app.get(MetricsService).definitionsFor(f.tryggleik)).filter(
      (d) => d.part === 'common',
    );
    let hiddenThemes = 0,
      hiddenGroups = 0;
    for (const c of clients()) {
      const b = await block(f.tryggleik, c.slug).catch(() => null);
      if (!b) continue;
      const cells = await privacy.ownCells(f.tryggleik, c.slug, defs);
      for (const t of b.themes) {
        const cell = cells.find(
          (x) => x.metric_key === `tryggleik.mean_score.${t.id}` && x.group === 'all',
        );
        if (cell && !cell.suppressed) continue;
        expect([t.mean, t.zone, t.critical], `${c.slug} ${t.id}`).toEqual([null, null, null]);
        hiddenThemes++;
      }
      hiddenGroups += b.hidden_groups.length;
      for (const g of b.hidden_groups) expect(Object.keys(g).sort()).toEqual(['id', 'label']);
    }
    expect(hiddenThemes).toBeGreaterThan(0);
    expect(hiddenGroups).toBeGreaterThan(0);
    // The client below k: the view has no number of the round at all.
    const small = await f.prisma.client.findUniqueOrThrow({ where: { slug: 'tharaso' } });
    const { v } = await view(small.id);
    if (v.round) {
      expect(v.round.respondents).toBeNull();
      expect(v.round.zone).toEqual({ mean: null, zone: null, critical: null });
      expect(v.round.findings).toEqual([]);
      for (const t of v.round.themes) {
        expect(t.hidden).toBe(true);
        expect(Object.keys(t).sort()).toEqual(['hidden', 'id', 'label', 'source']);
      }
    }
  });
});

describe('«Høgdepunkt» (2.23)', () => {
  it('marks a theme once, a second admin sees it, and unmarking removes it; AuditLog has ids only', async () => {
    const theme = (await block(f.tryggleik, 'daco')).themes.find((t) => t.zone !== null)!;
    const body = { kind: 'theme', ref: { round: f.tryggleik, theme: theme.id } };
    const first = await markIt(daco.id, body);
    expect(first.statusCode, first.body).toBe(201);
    const made = first.json<{ id: string; level: string; created: boolean }>();
    expect(made.created).toBe(true);
    expect(made.level).toBe(['ok', 'bor', 'bor', 'kritisk'][theme.zone!]);
    const again = (await markIt(daco.id, body)).json<{ id: string; created: boolean }>();
    expect(again).toMatchObject({ id: made.id, created: false });
    expect(await f.prisma.clientHighlight.count({ where: { client_id: daco.id } })).toBe(1);
    const seen = (await view(daco.id, other)).v.highlights;
    expect(seen.map((h) => [h.id, h.kind, h.source])).toEqual([
      [made.id, 'theme', `${f.tryggleik}:${theme.id}`],
    ]);
    expect(seen[0]!.title).toContain(theme.label);
    const logs = await f.prisma.auditLog.findMany({
      where: { what: 'insight.highlight.create', target: `client:${daco.id}` },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.target).toBe(`client:${daco.id}`);
    expect(logs[0]!.details).toEqual({
      highlight: made.id,
      kind: 'theme',
      ref: { round: f.tryggleik, theme: theme.id },
      level: made.level,
    });
    expect(JSON.stringify(logs[0])).not.toContain(theme.label);
    const off = await call('DELETE', `/api/admin/clients/${daco.id}/highlights/${made.id}`);
    expect(off.statusCode, off.body).toBe(200);
    expect((await view(daco.id, other)).v.highlights).toEqual([]);
    const gone = await f.prisma.auditLog.findFirstOrThrow({
      where: { what: 'insight.highlight.delete', target: `client:${daco.id}` },
    });
    expect(gone.details).toEqual({ highlight: made.id, kind: 'theme' });
    expect(
      (await call('DELETE', `/api/admin/clients/${daco.id}/highlights/${made.id}`)).statusCode,
    ).toBe(404);
  });

  it('marks a saved finding of the client at its level; another client’s finding is refused', async () => {
    const own = (await block(f.tryggleik, 'daco')).findings[0]!;
    const r = await markIt(daco.id, { kind: 'finding', ref: { finding: own.id } });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json<{ level: string }>().level).toBe(own.level === 'high' ? 'kritisk' : 'bor');
    const { v } = await view(daco.id);
    expect(v.highlights.find((h) => h.source === own.id)?.title).toBe(`${own.tal} ${own.text}`);
    const foreign = clients().find((c) => c.slug !== 'daco' && c.slug !== 'tharaso')!;
    const theirs = (await block(f.tryggleik, foreign.slug)).findings[0]!;
    const refused = await markIt(daco.id, { kind: 'finding', ref: { finding: theirs.id } });
    expect(refused.statusCode).toBe(404);
    expect(refused.json<{ message: string }>().message).toBe(
      'Funnet finst ikkje for denne kunden.',
    );
  });

  it('refuses a hidden theme, a round without a released result and the kinds of 2.25', async () => {
    let refusedHidden = 0;
    for (const c of clients()) {
      const b = await block(f.tryggleik, c.slug).catch(() => null);
      const hidden = b?.themes.find((t) => t.zone === null);
      if (!b || !hidden) continue;
      const client = await f.prisma.client.findUniqueOrThrow({ where: { slug: c.slug } });
      const r = await markIt(client.id, {
        kind: 'theme',
        ref: { round: f.tryggleik, theme: hidden.id },
      });
      expect(r.statusCode, `${c.slug} ${hidden.id}`).toBe(400);
      expect(r.json<{ message: string }>().message).toMatch(/^Temaet er skjult: færre enn 3 svar/);
      refusedHidden++;
    }
    expect(refusedHidden).toBeGreaterThan(0);
    expect(
      await f.prisma.clientHighlight.count({ where: { kind: 'theme', client_id: daco.id } }),
    ).toBe(0);
    // An open round of the client: answers may come, numbers are not released.
    const rounds = f.app.get(RoundsService);
    const version = await f.prisma.templateVersion.findFirstOrThrow({
      where: { template: { key: 'tryggleik' }, label: '2026-10-13', status: 'published' },
    });
    const open = await rounds.create(
      { name: `${mark}-open`, template_version_id: version.id },
      'test:innsikt',
    );
    try {
      // A round the client is not in.
      expect(
        (await markIt(daco.id, { kind: 'theme', ref: { round: open.id, theme: 'F12' } }))
          .statusCode,
      ).toBe(404);
      const rc = await rounds.addClient(
        open.id,
        { client_id: daco.id, deadline: '2099-06-01' },
        'test:innsikt',
      );
      await rounds.openClient(rc.id, 'test:innsikt');
      const r = await markIt(daco.id, { kind: 'theme', ref: { round: open.id, theme: 'F12' } });
      expect(r.statusCode).toBe(400);
      expect(r.json<{ message: string }>().message).toBe(
        'Runden har ingen publiserte tal for kunden enno.',
      );
      // The view says the numbers come when the round is closed and released.
      expect((await view(daco.id)).v.round_pending).toEqual({ name: `${mark}-open`, open: true });
    } finally {
      await f.prisma.progressEvent.deleteMany({ where: { round_client: { round_id: open.id } } });
      await f.prisma.roundClient.deleteMany({ where: { round_id: open.id } });
      await f.prisma.round.delete({ where: { id: open.id } });
    }
    for (const kind of ['document', 'manual']) {
      const r = await markIt(daco.id, { kind, ref: { document: daco.id } });
      expect(r.statusCode).toBe(400);
      expect(r.json<{ message: string }>().message).toBe(
        'Marker utdrag i dokumentet, og skriv eigne punkt i rapporten.',
      );
    }
    expect(
      (await markIt(daco.id, { kind: 'theme', ref: { round: 'x', theme: 'F1' } })).statusCode,
    ).toBe(400);
  });

  it('marks a rated question of a finished conversation; unrated, unfinished and foreign ones are refused', async () => {
    const unfinished = await conversation(call, {
      guide,
      client: daco.id,
      name: `Vår ${mark}`,
      held_on: '2026-11-01',
      ratings: { N2: 'manglar' },
      done: false,
    });
    const notDone = await markIt(daco.id, {
      kind: 'interview',
      ref: { interview: unfinished.id, question: 'N2' },
    });
    expect(notDone.statusCode).toBe(400);
    expect(notDone.json<{ message: string }>().message).toBe('Samtalen er ikkje fullført.');
    const talk = await conversation(call, {
      guide,
      client: daco.id,
      name: `Haust ${mark}`,
      held_on: '2026-11-18',
      ratings: { N2: 'manglar', N3: 'forbetring', N4: 'ivaretatt', N5: 'ikkje_aktuelt' },
      done: true,
    });
    const { v, body } = await view(daco.id);
    expect(v.interview?.id).toBe(talk.id);
    expect(v.interview?.counts).toMatchObject({
      manglar: 1,
      forbetring: 1,
      ivaretatt: 1,
      ikkje_aktuelt: 1,
    });
    expect(v.interview?.questions.map((q) => [q.id, q.level])).toEqual([
      ['N2', 'kritisk'],
      ['N3', 'bor'],
      ['N4', 'ok'],
    ]);
    // What was said and who said it stay in Samtalar.
    expect(body).not.toContain('ZZSVARTEKST');
    expect(body).not.toContain('Kari Syntetisk');
    const r = await markIt(daco.id, {
      kind: 'interview',
      ref: { interview: talk.id, question: 'N2' },
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json<{ level: string }>().level).toBe('kritisk');
    for (const question of ['N5', 'N9']) {
      const x = await markIt(daco.id, { kind: 'interview', ref: { interview: talk.id, question } });
      expect(x.statusCode).toBe(400);
      expect(x.json<{ message: string }>().message).toBe('Spørsmålet har inga vurdering.');
    }
    const foreign = await f.prisma.client.findUniqueOrThrow({ where: { slug: 'tharaso' } });
    const x = await markIt(foreign.id, {
      kind: 'interview',
      ref: { interview: talk.id, question: 'N2' },
    });
    expect(x.statusCode).toBe(404);
    const titles = (await view(daco.id, other)).v.highlights.map((h) => [h.kind, h.title !== null]);
    expect(titles).toEqual([
      ['finding', true],
      ['interview', true],
    ]);
  });
});
