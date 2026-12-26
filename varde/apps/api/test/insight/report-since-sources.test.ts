// «Sidan førre rapport» from conversations and reviews (2.41), on Postgres; and what must never happen between two
// reports: an old approval that counts in the new one, a field saved in a report that is ended, a point that is
// gone from the comparison because it was taken over, an older review or another guide taken for news.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanPlans, plan, type PlanView, tech, type TechView } from '../plans/plans-support.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { type ReportView } from './report-support.js';
import { type Call, caller, conversation, publishGuide } from './support.js';

let t: SeminarApp, call: Call, talks: string, reviews: string;
beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  [talks, reviews] = (await makeClients(t, ['Samtalar', 'Synfaringar'])).map((c) => c.id) as [
    string,
    string,
  ];
}, 180_000);
afterAll(async () => {
  await cleanPlans(t, [talks, reviews]);
  await t.prisma.interview.deleteMany({ where: { round: { name: { contains: t.mark } } } });
  await t.prisma.interviewRound.deleteMany({ where: { name: { contains: t.mark } } });
  await t.close();
});

const ok = async <T>(...args: Parameters<Call>): Promise<T> => {
  const r = await call(...args);
  expect(r.statusCode, `${args[0]} ${args[1]}: ${r.body}`).toBeLessThan(300);
  return r.json<T>();
};
const url = (client: string, rest = '') => `/api/admin/clients/${client}/report${rest}`;
const get = (client: string) => ok<ReportView>('GET', url(client));
const points = async (client: string) => (await get(client)).sheet.endring!.points;
const start = (client: string, number: number) => ok('POST', url(client, '/new'), { number });
async function finish(client: string) {
  await ok('POST', url(client, '/draft'));
  for (const i of (await get(client)).items)
    if (i.included && i.status !== 'godkjend')
      await ok('POST', url(client, `/items/${i.id}/approve`), { expect: i.comment });
  const { mark } = (await get(client)).report;
  await ok('PUT', url(client), { field: 'read', value: true, expect: false, seen: mark });
  await ok('POST', url(client, '/export'), { confirm: mark });
}

describe('a question of a conversation', () => {
  it('is compared with the next conversation on the same guide, and with no other', async () => {
    const [guide, another] = [
      await publishGuide(call, `Guide A ${t.mark}`),
      await publishGuide(call, `Guide B ${t.mark}`),
    ];
    const talk = (held_on: string, on: string, rating: 'manglar' | 'forbetring' | 'ivaretatt') =>
      conversation(call, {
        guide: on,
        client: talks,
        name: `${held_on} ${t.mark}`,
        held_on,
        ratings: { N2: rating },
        done: true,
      });
    // In order once, before the conversation the report is of: no news of how it became.
    await talk('2026-01-10', guide, 'ivaretatt');
    const own = await talk('2026-03-10', guide, 'manglar');
    await ok('POST', `/api/admin/clients/${talks}/highlights`, {
      kind: 'interview',
      ref: { interview: own.id, question: 'N2' },
    });
    await finish(talks);
    await start(talks, 1);
    expect(await points(talks)).toMatchObject([{ became: 'ukjent', now: '' }]);
    // Another guide that happens to ask N2 as well.
    await talk('2026-06-10', another, 'ivaretatt');
    expect(await points(talks)).toMatchObject([{ became: 'ukjent' }]);
    // Nobody has asked that question again, so it can still be chosen for the new report.
    const rows = async () =>
      (
        await ok<{ rows: { key: string; ended?: boolean }[] }>(
          'GET',
          `/api/admin/clients/${talks}/findings`,
        )
      ).rows.filter((r) => r.key === `interview:${own.id}:N2`);
    expect(await rows()).toMatchObject([{ ended: true }]);
    await talk('2026-09-10', guide, 'forbetring');
    expect(await points(talks)).toMatchObject([
      { became: 'att', turn: 'betre', word: 'Betre, men står att' },
    ]);
    expect(await rows()).toEqual([]);
    await talk('2026-11-10', guide, 'ivaretatt');
    expect(await points(talks)).toMatchObject([
      { became: 'betre', now: 'Vurdert som «i orden» i samtalen 10. november 2026' },
    ]);
  }, 60_000);
});

describe('between two reports of technical reviews', () => {
  const review = async (
    name: string,
    held_on: string,
    findings: string[],
    state: 'ok' | 'avvik',
  ) => {
    const { id } = await ok<{ id: string }>('POST', tech(reviews), { name, held_on });
    for (const title of findings)
      await ok('POST', tech(reviews, `/${id}/findings`), {
        priority: 'hog',
        area: 'nett',
        title,
        place: '',
        detail: `Om ${title}.`,
        advice: `Rett ${title}.`,
      });
    await ok('PUT', tech(reviews, `/${id}/list`), {
      content: '# Nett\nGjestenettet er skilt',
      expect: '',
    });
    const { points: list } = await ok<TechView>('GET', tech(reviews, `/${id}`));
    await ok('PUT', tech(reviews, `/${id}`), { points: { [list[0]!.id]: state } });
    const { version } = await ok<TechView>('GET', tech(reviews, `/${id}`));
    await ok('POST', tech(reviews, `/${id}/done`), { version });
  };
  interface Row {
    key: string;
    title: string;
    level: string;
    advice: string;
    why: string;
    highlight: string | null;
    ref: object;
  }
  const take = async (titles: string[], text?: string) => {
    const { rows } = await ok<{ rows: Row[] }>('GET', `/api/admin/clients/${reviews}/findings`);
    return ok<{ added: number; unread: number }>(
      'POST',
      `/api/admin/clients/${reviews}/findings/measures`,
      {
        items: rows
          .filter((r) => titles.includes(r.title))
          .map((r) => ({
            ...(r.highlight ? { highlight: r.highlight } : { mark: { kind: 'tech', ref: r.ref } }),
            title: r.title,
            level: r.level,
            advice: r.advice,
            why: r.why,
            text: text ?? r.advice,
          })),
      },
    );
  };
  const item = async (title: string) => (await get(reviews)).items.find((i) => i.title === title)!;

  it('refuses what was written for the report that is ended', async () => {
    await review('April', '2026-04-10', ['nettet', 'skrivaren'], 'avvik');
    expect(await take(['nettet', 'skrivaren'])).toMatchObject({ added: 2, unread: 0 });
    const written = await item('nettet');
    await finish(reviews);
    // Saved before sheets were kept, as every report in production is.
    await t.prisma.clientReportExport.updateMany({
      where: { report: { client_id: reviews } },
      data: { sheet: { format: 0 } },
    });
    await start(reviews, 1);
    const refused = await call('PUT', url(reviews, `/items/${written.id}`), {
      field: 'comment',
      value: 'For seint.',
      expect: written.comment,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ ended: true });
    const body = { field: 'intro', value: 'Til den førre.', expect: '' };
    expect((await call('PUT', url(reviews, '?report=1'), body)).json()).toMatchObject({
      ended: true,
    });
    expect((await get(reviews)).report.intro).toBe('');
    expect((await call('PUT', url(reviews, '?report=2'), body)).statusCode).toBe(200);
    // There is no sheet of it to open.
    expect((await get(reviews)).report.history).toMatchObject([{ version: 1, kept: false }]);
    expect((await call('GET', url(reviews, '/versions/1'))).statusCode).toBe(404);
  });

  it('asks for a new reading of a point that is taken over, with the words written now', async () => {
    const before = (await ok<PlanView>('GET', plan(reviews))).actions;
    expect(await take(['nettet'], 'Del nettet i to.')).toMatchObject({ added: 0, unread: 1 });
    expect(await item('nettet')).toMatchObject({
      included: true,
      status: 'utkast',
      approved: null,
      action: 'Del nettet i to.',
    });
    // The measure that was agreed stands.
    expect((await ok<PlanView>('GET', plan(reviews))).actions).toEqual(before);
    // Taken over, it is still one of the points of the report before, and none of the new ones.
    const { endring } = (await get(reviews)).sheet;
    expect(endring!.points.map((p) => p.title).sort()).toEqual(['nettet', 'skrivaren']);
    expect(endring!.points.every((p) => p.became === 'att')).toBe(true);
    expect(endring!.line).not.toContain('nytt');
  });

  it('takes no older review for news, and a later one is', async () => {
    const rows = async () => (await get(reviews)).sheet.endring!.rows;
    await review('Februar, lagt inn seint', '2026-02-10', [], 'ok');
    expect(await rows()).toEqual([]);
    // The report of today knows the reviews of today: the day it was saved is moved back to May.
    await t.prisma.clientReportExport.updateMany({
      where: { report: { client_id: reviews } },
      data: { exported_at: new Date('2026-05-04T10:00:00Z') },
    });
    expect(await rows()).toEqual([]);
    await review('Oktober', '2026-10-10', [], 'ok');
    expect(await rows()).toMatchObject([
      { before: '0 av 1 i orden', before_when: 'Førre rapport', now: '1 av 1 i orden' },
    ]);
  });
});
