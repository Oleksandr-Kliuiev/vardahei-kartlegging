// 2.44 (integration): a survey made in the workshop from nothing gives the client a zone and findings, as the seeded
// ones do: points on its answers, a finding written at the question, a round, a release. A copy of a survey has no
// locks, and a locked question can be taken out of the survey it is locked in when somebody says so.
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TemplateContent } from '@varde/schema/template/template';
import { AggregateView } from '../../src/modules/dashboard/aggregate-view.js';
import { DashboardContext } from '../../src/modules/dashboard/dashboard-context.js';
import { RoundArchiveService } from '../../src/modules/exports/round-archive.service.js';
import { FindingsService } from '../../src/modules/findings/findings.service.js';
import { RuleVersions } from '../../src/modules/findings/rule-versions.service.js';
import { MetricsService } from '../../src/modules/metrics/metrics.service.js';
import { RoundInsight } from '../../src/modules/reports/round-insight.js';
import { EditorService } from '../../src/modules/surveys/editor.service.js';
import { dashboardFixture, type DashboardFixture } from '../dashboard/fixture.js';
import { insertResponse, withPg } from '../support/rounds.js';

let f: DashboardFixture, editor: EditorService;
const who = 'test:own-survey';
const rounds: string[] = [];
const made: string[] = [];
const say = (nn: string) => ({ nn, en: `${nn} (en)` });

/** A version of the survey: opened as a draft, changed, both languages approved, published. */
async function publish(
  draft: { id: string; content_hash: string; content: unknown },
  change: (c: TemplateContent) => TemplateContent,
  marks: Parameters<EditorService['publish']>[2] = {},
) {
  const content = change(structuredClone(draft.content) as TemplateContent);
  const saved = await editor.save(draft.id, { content_hash: draft.content_hash, content }, who);
  for (const lang of saved.required_languages)
    await editor.accept(draft.id, saved.content_hash, lang as 'nn' | 'en', who);
  await editor.publish(draft.id, saved.content_hash, marks, who);
  return draft.id;
}
const create = async (over: object = {}) => {
  const v = await editor.create(
    {
      title: `Eige skjema ${Math.random().toString(36).slice(2, 8)}`,
      audience: 'client_survey',
      identification: 'initials',
      required_languages: ['nn', 'en'],
      with_role_question: true,
      ...over,
    },
    who,
  );
  made.push(v.template_id);
  return v;
};
/** Six people at one client: `share` of them have no backup. */
async function roundOn(
  version: string,
  without: number,
  open = false,
  more: (n: number) => Record<string, unknown> = () => ({}),
) {
  const round = await f.prisma.round.create({
    data: {
      name: `Eige ${rounds.length}`,
      type: 'regular',
      status: 'open',
      identification: 'initials',
      template_version_id: version,
    },
  });
  rounds.push(round.id);
  const client = await f.prisma.client.findUniqueOrThrow({ where: { slug: 'daco' } });
  const rc = await f.prisma.roundClient.create({
    data: { round_id: round.id, client_id: client.id, status: 'open' },
  });
  await withPg(async (db) => {
    for (let n = 0; n < 6; n++) {
      const answers = { Q1: `ZX${n}`, Q2: 'kontor', Q3: n < without ? 'a2' : 'a1', ...more(n) };
      await insertResponse(db, {
        round_client_id: rc.id,
        role: 'kontor',
        respondent_key: answers.Q1,
        answers,
      });
    }
  });
  if (!open) {
    await f.prisma.round.update({
      where: { id: round.id },
      data: { status: 'closed', closed_at: new Date() },
    });
    await f.app.get(MetricsService).releaseRound(round.id, { type: 'auto', who: 'system' });
  }
  return { round: round.id, client: { id: client.id, slug: client.slug } };
}
const withFinding = (c: TemplateContent): TemplateContent => ({
  ...c,
  intro: {
    ...c.intro,
    title: say(c.intro.title.nn),
    contact: { name: 'A', phone: '1', email: 'a@example.invalid', hours: say('Alltid') },
    sender: say('Vardahei IT'),
  },
  invitation: {
    letter: say('Hei {lenkje}'),
    poster: { title: say('T'), text: say('T'), footer: say('T') },
  },
  questions: c.questions.map((q) =>
    q.id === 'Q3' && q.type === 'single'
      ? {
          ...q,
          texts: { ...q.texts, text: say('Har de backup?') },
          options: [
            { id: 'a1', texts: { text: say('Ja') }, score: 0 },
            { id: 'a2', texts: { text: say('Nei') }, score: 3 },
          ],
          findings: [
            {
              id: 'f1',
              answers: ['a2'],
              medium: 0.25,
              high: 0.6,
              min_count: 2,
              severity: 'risk' as const,
              texts: {
                text: say('Fleire har ikkje backup.'),
                action: say('Slå på backup for alle.'),
                why: say('Utan backup er filene borte for godt.'),
              },
            },
          ],
        }
      : q,
  ),
});

beforeAll(async () => {
  f = await dashboardFixture();
  editor = f.app.get(EditorService);
}, 180_000);
afterAll(async () => {
  for (const id of rounds) {
    await withPg((db) =>
      db.query(
        'DELETE FROM response WHERE round_client_id IN (SELECT id FROM round_client WHERE round_id=$1)',
        [id],
      ),
    );
    await f.prisma.roundClient.deleteMany({ where: { round_id: id } });
    await f.prisma.round.delete({ where: { id } });
  }
  for (const id of made)
    if (await f.prisma.surveyTemplate.findUnique({ where: { id } })) await editor.remove(id, who);
  await f.app.close();
});

describe('a survey made in the workshop (2.44)', () => {
  let survey: string, first: string;

  it('gives the client a zone, a theme and the finding written at the question', async () => {
    const v = await create();
    survey = v.template_id;
    first = await publish(v, withFinding);
    const { round, client } = await roundOn(first, 3);
    const view = await f.app.get(AggregateView).load(round, client.slug);
    // Three of six at 3 points: 1.5 on average is still yellow, half the answers carry high risk.
    expect(view.zones).toMatchObject({ mean: 1.5, zone: 1, critical: 0.5, n: 6 });
    expect(view.zones!.questions.map((q) => q.id)).toEqual(['Q3']);
    expect(view.findings.map((x) => [x.text, x.level, x.tal])).toEqual([
      ['Fleire har ikkje backup.', 'medium', '3 av 6'],
    ]);
    const got = await f.app.get(RoundInsight).block(round, client);
    expect(got.status).toBe('ok');
    if (got.status !== 'ok') return;
    expect(got.block.zone.zone).toBe(1);
    expect(got.block.themes).toMatchObject([{ id: 'Q3', mean: 1.5 }]);
    expect(got.block.findings).toMatchObject([
      {
        text: 'Fleire har ikkje backup.',
        client: {
          area: 'backup',
          action: 'Slå på backup for alle.',
          why: 'Utan backup er filene borte for godt.',
        },
      },
    ]);
  });

  it('the next version has its own findings, and leaves the rounds of the first alone', async () => {
    const draft = await editor.draft(survey, { copy_from: first }, who);
    const second = await publish(draft, (c) => ({
      ...c,
      questions: c.questions.map((q) =>
        q.findings ? { ...q, findings: [{ ...q.findings[0]!, medium: 0.9, high: 1 }] } : q,
      ),
    }));
    const service = f.app.get(FindingsService);
    const key = (await f.prisma.surveyTemplate.findUniqueOrThrow({ where: { id: survey } })).key;
    const old = await roundOn(first, 3, true);
    const now = await roundOn(second, 3, true);
    const rules = async (id: string) =>
      (await service.rulesFor({ id, status: 'open' }, key, 'aggregate')).map((r) => r.key);
    expect(await rules(old.round)).toEqual([`${key}.v1.q3.f1`]);
    expect(await rules(now.round)).toEqual([`${key}.v2.q3.f1`]);
    const found = async (id: string) =>
      (await f.app.get(AggregateView).load(id, old.client.slug)).findings.length;
    expect(await found(old.round)).toBe(1);
    expect(await found(now.round)).toBe(0);
    // They are written in the survey, so the rule editor neither lists nor opens them.
    expect(await f.app.get(RuleVersions).list(key, 'aggregate')).toEqual([]);
    await expect(f.app.get(RuleVersions).current(`${key}.v1.q3.f1`)).rejects.toThrow('skjemaet');
  });

  it('compares with a round of another version only where the question is unchanged', async () => {
    const insight = f.app.get(RoundInsight);
    const context = f.app.get(DashboardContext);
    const latest = async () =>
      f.prisma.templateVersion.findFirstOrThrow({
        where: { template_id: survey, status: 'published' },
        orderBy: { version_no: 'desc' },
      });
    const before = await roundOn((await latest()).id, 6);
    const finding = await f.prisma.finding.findFirstOrThrow({
      where: { round_id: before.round, client_id: before.client.id },
    });
    // The same question with other findings, then one with other words.
    const next = async (change: (q: TemplateContent['questions'][number]) => typeof q) => {
      const draft = await editor.draft(survey, { copy_from: (await latest()).id }, who);
      return publish(draft, (c) => ({
        ...c,
        questions: c.questions.map((q) => (q.id === 'Q3' ? change(q) : q)),
      }));
    };
    const same = await roundOn(await next((q) => ({ ...q, findings: undefined })), 0);
    expect(await insight.sameTheme(before.round, same.round, 'Q3')).toBe(true);
    // The later version does without the finding, yet its answers say what became of it.
    const asked = (round: string) => insight.askedAgain(round, before.client, [finding.id]);
    expect([...(await asked(same.round)).values()]).toEqual(['below']);
    const other = await roundOn(
      await next((q) => ({ ...q, texts: { ...q.texts, text: say('Har de testa backupen?') } })),
      0,
    );
    expect(await insight.sameTheme(same.round, other.round, 'Q3')).toBe(false);
    expect((await asked(other.round)).size).toBe(0);
    // «Svar per tilsett» sets a person's points beside the last round of the same version only.
    const scope = await context.load(other.round, 'daco');
    expect(await context.previous(scope)).toBeUndefined();
    const again = await roundOn((await latest()).id, 1);
    const found = await context.previous(await context.load(again.round, 'daco'));
    expect(found?.round.id).toBe(other.round);
  });

  it('counts a person once in a finding about several answers, and the archive carries it', async () => {
    const v = await create();
    const id = await publish(v, (c) => {
      const full = withFinding(c);
      const [first3] = full.questions.filter((q) => q.id === 'Q3');
      const picks = ['a1', 'a2', 'a3'].map((o) => ({ id: o, texts: { text: say(o) } }));
      return {
        ...full,
        questions: [
          ...full.questions,
          {
            id: 'Q4',
            type: 'multi',
            part: 'common',
            texts: { text: say('Kva manglar?') },
            options: picks,
            findings: [{ ...first3!.findings![0]!, answers: ['a1', 'a2'], medium: 0.5, high: 0.9 }],
          },
        ],
      };
    });
    // Four of six picked both: eight answers, four people.
    const { round, client } = await roundOn(id, 0, false, (n) => ({
      Q4: n < 4 ? ['a1', 'a2'] : ['a3'],
    }));
    const view = await f.app.get(AggregateView).load(round, client.slug);
    expect(view.findings.map((x) => [x.level, x.tal])).toEqual([['medium', '4 av 6']]);
    // The figure behind it is no question of its own on the screen.
    expect(view.questions.filter((q) => q.id === 'Q4')).toHaveLength(1);
    expect(view.questions.find((q) => q.id === 'Q4')!.series).toHaveLength(1);
    const body = await f.app.get(RoundArchiveService).body(round);
    expect(body.finding_rules.map((r) => r.key.split('.').slice(1).join('.'))).toEqual([
      'v1.q3.f1',
      'v1.q4.f1',
    ]);
    expect(body.finding_client_texts?.map((t) => t.why.nn)).toEqual([
      'Utan backup er filene borte for godt.',
      'Utan backup er filene borte for godt.',
    ]);
    // A round of the first version of another survey carries nothing of the later ones.
    const mine = await f.prisma.round.findFirstOrThrow({
      where: { template_version_id: first, status: 'closed' },
    });
    const old = await f.app.get(RoundArchiveService).body(mine.id);
    expect(old.finding_rules.every((r) => r.key.includes('.v1.'))).toBe(true);
  });

  it('a copy has no locks; without rounds it is deleted with its findings', async () => {
    const seeded = await f.prisma.templateVersion.findFirstOrThrow({
      where: { template: { key: 'tryggleik' }, status: 'published' },
      orderBy: { version_no: 'desc' },
    });
    const copy = await create({ copy_from: seeded.id });
    const content = copy.content as unknown as TemplateContent;
    expect(content.questions.some((q) => q.frozen || q.anchor_key)).toBe(false);
    const short = await publish(copy, (c) => ({
      ...c,
      intro: { ...c.intro, title: say('Kort kontroll') },
      questions: c.questions.filter((q) => q.part === 'common').slice(0, 8),
      leader_roles: [],
      tips: [],
    }));
    const { round, client } = await roundOn(short, 0);
    expect((await f.app.get(AggregateView).load(round, client.slug)).template).toBe(content.key);

    const v = await create();
    await publish(v, withFinding);
    const { key } = await f.prisma.surveyTemplate.findUniqueOrThrow({
      where: { id: v.template_id },
    });
    expect(await f.prisma.findingRule.count({ where: { key: { startsWith: `${key}.` } } })).toBe(1);
    await editor.remove(v.template_id, who);
    expect(await f.prisma.findingRule.count({ where: { key: { startsWith: `${key}.` } } })).toBe(0);
    expect(
      await f.prisma.findingClientText.count({ where: { rule_key: { startsWith: `${key}.` } } }),
    ).toBe(0);
  });

  it('a locked question goes when somebody says so, and the survey then counts a zone of its own', async () => {
    const template = await f.prisma.surveyTemplate.findUniqueOrThrow({
      where: { key: 'tryggleik' },
    });
    const last = await f.prisma.templateVersion.findFirstOrThrow({
      where: { template_id: template.id, status: 'published' },
      orderBy: { version_no: 'desc' },
    });
    const without = (c: TemplateContent) => ({
      ...c,
      questions: c.questions.filter((q) => q.id !== 'F6'),
      tips: c.tips.filter((t) => !JSON.stringify(t.when).includes('"F6"')),
    });
    const draft = await editor.draft(template.id, { copy_from: last.id }, who);
    try {
      await expect(publish(draft, without)).rejects.toThrow('F6 removed without a mark');
      const open = await editor.get(draft.id);
      const id = await publish(open, (c) => c, { F6: 'removed' });
      const defs = await f.app
        .get(MetricsService)
        .definitionsForVersion(await editor.get(id), 'tryggleik');
      const zone = defs.filter((d) => d.kind === 'zone');
      expect(zone).toHaveLength(1);
      expect(zone[0]!.key).toMatch(/^auto\./);
      expect(zone[0]!.questions.map((q) => q.key)).not.toContain('F6');
      expect((await editor.get(id)).frozen_changes).toEqual([{ id: 'F6', kind: 'removed' }]);
    } finally {
      // As the table owner: a published version is never deleted, and later files read «tryggleik» as seeded.
      await withPg(async (db) => {
        await db.query("SELECT set_config('varde.slett_skjema', 'on', false)");
        await db.query('DELETE FROM template_version WHERE id = $1', [draft.id]);
        await db.query('DELETE FROM metric_definition WHERE key LIKE $1', [
          `auto.${draft.id.replaceAll('-', '')}.%`,
        ]);
      });
    }
  });
});
