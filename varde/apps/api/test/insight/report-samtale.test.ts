// 2.24 the boundary «samtale → client report» (decision of 08.12), negative tests on Postgres: a finished
// conversation carries marker strings in the answer, the own note, the interviewee's name and role, the
// summary, the agreed steps and the conversation's note. Marked as a highlight, its question reaches the
// report only as the guide's question, the rating word and what an admin approved; none of the markers is
// in the sheet response, the builder's items, the draft response, the export, AuditLog or rapport.csv.
// The draft is built from the rating, «Konklusjon og tiltak» and the chosen catalogue actions, in both
// lengths; the guide's criterion for the rating is a note for Vardahei, not a line the client reads (09.12); Samandrag and Grunnlaget say «ein samtale med leiinga» and its day, never a role.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reportCsv } from '../../src/modules/insight/report-retention.js';
import { makeClients, seminarApp, type SeminarApp } from '../support/seminars.js';
import { keepSprak, type ReportView } from './report-support.js';
import { type Call, caller, publishGuide } from './support.js';

let t: SeminarApp;
let call: Call;
let client: string;
let talk: string;
let action: { id: string; name: string; description: string };
let restoreSprak: () => Promise<void>;
const M = {
  answer: 'ZZSVAR-ordrett',
  note: 'ZZNOTAT-eige',
  name: 'ZZNAMN Kari',
  role: 'ZZROLLE resepsjonssjef',
  summary: 'ZZSAMANDRAG-samtale',
  agreed: 'ZZAVTALT-vidare',
  talkNote: 'ZZINTERNT-samtale',
  otherConclusion: 'ZZANNA-konklusjon på eit anna spørsmål',
  otherAnswer: 'ZZANNA-svar på eit anna spørsmål',
};
const MARKERS = Object.values(M);
const CONCLUSION = 'Lag ei beredskapsliste på éi side for brot på internett og straum.';
/** «Manglar når …» of N2 in the guide a new conversation guide starts from. */
const CRITERION = 'Ingen har ansvaret, eller ingen veit kven som har det.';

const expectNoMarkers = (text: string, where: string) => {
  for (const m of MARKERS) expect(text, `${where}: ${m}`).not.toContain(m);
};
const base = () => `/api/admin/clients/${client}/report`;
const get = async () => {
  const r = await call('GET', base());
  expect(r.statusCode, r.body).toBe(200);
  return { body: r.body, view: r.json<ReportView>() };
};

beforeAll(async () => {
  t = await seminarApp();
  call = caller(t.app, t.cookie);
  // The words of «Handling», the portal's default (2.29).
  restoreSprak = await keepSprak(t.prisma);
  expect(
    (await call('PUT', '/api/admin/sprak', { ordsett: 'handling', kunde: 'poeng' })).statusCode,
  ).toBe(200);
  [client] = (await makeClients(t, ['Rapport samtale'])).map((c) => c.id) as [string];
  const made = await call('POST', '/api/admin/actions', {
    name: `Beredskapsplan ${t.mark}`,
    description: 'Ein kort plan for kven som gjer kva når nettet eller straumen er borte.',
    seminar_topic: 'Beredskap',
  });
  expect(made.statusCode, made.body).toBe(201);
  action = {
    id: made.json<{ id: string }>().id,
    name: `Beredskapsplan ${t.mark}`,
    description: 'Ein kort plan for kven som gjer kva når nettet eller straumen er borte.',
  };
  const guide = await publishGuide(call, `Samtaleguide ${t.mark}`);
  const round = await call('POST', '/api/admin/interview-rounds', {
    name: `Rapport samtale ${t.mark}`,
    template_version_id: guide,
    clients: [client],
  });
  expect(round.statusCode, round.body).toBe(201);
  talk = (
    await call('GET', `/api/admin/interview-rounds/${round.json<{ id: string }>().id}`)
  ).json<{ interviews: { id: string }[] }>().interviews[0]!.id;
  const started = await call('POST', `/api/admin/interviews/${talk}/start`, {
    held_on: '2026-11-18',
    interviewees: [{ role: M.role, name: M.name }],
    interviewers: ['Syntetisk'],
  });
  expect(started.statusCode, started.body).toBe(201);
  const answer = async (field: string, value: string | null) => {
    const r = await call('PUT', `/api/admin/interviews/${talk}/answers/N2`, {
      field,
      value,
      expect: field === 'rating' ? null : '',
    });
    expect(r.statusCode, `${field}: ${r.body}`).toBe(200);
  };
  // Another question of the same conversation, not marked: nothing of it may reach the report.
  for (const [field, value] of [
    ['rating', 'forbetring'],
    ['action', M.otherConclusion],
    ['answer', M.otherAnswer],
  ] as const) {
    const r = await call('PUT', `/api/admin/interviews/${talk}/answers/N3`, {
      field,
      value,
      expect: field === 'rating' ? null : '',
    });
    expect(r.statusCode, `N3 ${field}: ${r.body}`).toBe(200);
  }
  await answer('rating', 'manglar');
  await answer('answer', M.answer);
  await answer('note', M.note);
  await answer('action', CONCLUSION);
  await answer('actions', action.id);
  for (const [field, value] of [
    ['summary', M.summary],
    ['agreed', M.agreed],
    ['note', M.talkNote],
  ] as const) {
    const r = await call('PUT', `/api/admin/interviews/${talk}/fields`, {
      field,
      value,
      expect: '',
    });
    expect(r.statusCode, r.body).toBe(200);
  }
  expect((await call('POST', `/api/admin/interviews/${talk}/done`)).statusCode).toBe(201);
  const marked = await call('POST', `/api/admin/clients/${client}/highlights`, {
    kind: 'interview',
    ref: { interview: talk, question: 'N2' },
  });
  expect(marked.statusCode, marked.body).toBe(201);
}, 180_000);

afterAll(async () => {
  await t.prisma.clientReport.deleteMany({ where: { client_id: client } });
  await t.prisma.clientHighlight.deleteMany({ where: { client_id: client } });
  await t.prisma.auditLog.deleteMany({
    where: { what: { startsWith: 'insight.' }, target: `client:${client}` },
  });
  await t.prisma.interview.deleteMany({ where: { round: { name: { contains: t.mark } } } });
  await t.prisma.interviewRound.deleteMany({ where: { name: { contains: t.mark } } });
  await t.prisma.action.deleteMany({ where: { name: { contains: t.mark } } });
  await restoreSprak();
  await t.close();
});

describe('samtale → client report (2.24, decision of 08.12)', () => {
  it('the report of a marked question shows the guide’s question and nothing private', async () => {
    const { body, view } = await get();
    expectNoMarkers(body, 'GET /report');
    const item = view.items[0]!;
    expect(item).toMatchObject({ kind: 'interview', origin: 'samtale', level: 'kritisk' });
    expect(item.title).toBe(item.title_default);
    expect(item.title.length).toBeGreaterThan(5);
    expect(view.sheet.samandrag).toBe(
      `Rapporten byggjer på ein samtale med leiinga. 1 punkt må følgjast opp. Det viktigaste først: ${item.title.replace(/[.!?]$/, '')}.`,
    );
    expect(view.sheet.grunnlag).toBe('Ein samtale med leiinga 18. november 2026.');
    expect(view.sheet.funn![0]!.blocks[0]!.source).toBe('Samtale med leiinga · Må følgjast opp');
  });

  it('drafts from the rating, «Konklusjon og tiltak» and the chosen catalogue actions only, in both lengths', async () => {
    const short = `I samtalen med leiinga vart dette vurdert som «Må følgjast opp». ${CONCLUSION}`;
    const r1 = await call('POST', `${base()}/items/${(await get()).view.items[0]!.id}/draft`, {
      expect: '',
    });
    expect(r1.statusCode, r1.body).toBe(200);
    expectNoMarkers(r1.body, 'draft');
    expect(r1.json()).toMatchObject({
      comment: short,
      action: `${action.name}.`,
      note: `Kriterium i guiden: «${CRITERION.replace(/\.$/, '')}» · Seminartema: «Beredskap»`,
      length: 'kort',
    });
    const r2 = await call('POST', `${base()}/items/${(await get()).view.items[0]!.id}/draft`, {
      expect: short,
    });
    expectNoMarkers(r2.body, 'draft (lang)');
    // «Utfyllande» adds what the chosen action is; the guide's criterion stays in the note for Vardahei.
    expect(r2.json<{ comment: string }>().comment).toBe(
      `I samtalen med leiinga vart dette vurdert som «Må følgjast opp». ${CONCLUSION} ${action.name}: ${action.description}`,
    );
    const all = await call('POST', `${base()}/draft`);
    expectNoMarkers(all.body, 'draft all');
  });

  it('approved and exported, nothing private is on the sheet, in AuditLog or in rapport.csv', async () => {
    const { view } = await get();
    const item = view.items[0]!;
    expect(
      (await call('POST', `${base()}/items/${item.id}/approve`, { expect: item.comment }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await call('PUT', base(), {
          field: 'read',
          value: true,
          expect: false,
          seen: (await get()).view.report.mark,
        })
      ).statusCode,
    ).toBe(200);
    const out = await call('POST', `${base()}/export`);
    expect(out.statusCode, out.body).toBe(200);
    expectNoMarkers(out.body, 'export');
    expect(out.body).toContain(CONCLUSION);
    const confirmed = await call('POST', `${base()}/export`, {
      confirm: out.json<{ mark: string }>().mark,
    });
    expect(confirmed.statusCode).toBe(200);
    expectNoMarkers(confirmed.body, 'saved PDF');
    const after = await get();
    expectNoMarkers(after.body, 'GET /report after export');
    const audit = await t.prisma.auditLog.findMany({ where: { target: `client:${client}` } });
    expect(audit.map((a) => a.what).sort()).toEqual([
      'insight.highlight.create',
      'insight.report.approve',
      'insight.report.draft',
      'insight.report.draft',
      'insight.report.export',
      'insight.report.print',
      'insight.report.read',
    ]);
    expectNoMarkers(JSON.stringify(audit), 'AuditLog');
    expect(JSON.stringify(audit)).not.toContain(CONCLUSION);
    const text = await reportCsv(t.prisma, client);
    expectNoMarkers(text, 'rapport.csv');
    expect(text).toContain(CONCLUSION);
  });
});
