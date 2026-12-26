import { expect, it } from 'vitest';
import { nextStep } from '../src/neste-steg.js';
import type { Report } from '../src/rapport-models.js';
import type { ClientInterview } from '../src/samtale-models.js';
import type { Round } from '../src/models.js';
import type { Opplegg } from '../src/opplegg-models.js';
import type { Plan, ReviewHead } from '../src/tiltak-models.js';

const base = { client: 'demo', talks: [], rounds: [] };
const waiting = { title: 'Referat', under: 'Oppfølging', to: '/admin/samtalar/1/referat' };
const saved = { by: 'Syntetisk', at: '2026-12-12' };
const item = {
  available: true,
  included: true,
  level: 'bor',
  status: 'godkjend',
  comment: 'Sjekk',
  highlight: 'a',
};
function report(over = {}, items: object[] = [item]) {
  return { report: { sections: { funn: true, bra: false }, ...over }, items } as unknown as Report;
}

it('links directly to the first missing or stale active comment, without repeating internal text', () => {
  const next = nextStep({
    ...base,
    waiting,
    report: report({}, [
      { ...item, level: 'ok', comment: '' },
      { ...item, available: false, comment: '' },
      { ...item, status: 'utkast' },
      { ...item, highlight: 'b', comment: '', note: 'intern' },
    ]),
  });
  expect(next?.to).toBe('/admin/clients/demo/rapport?punkt=b');
  expect(JSON.stringify(next)).not.toContain('intern');
  expect(
    nextStep({ ...base, report: report({}, [{ ...item, status: 'utkast', stale: true }]) })?.title,
  ).toBe('Kjelda har endra seg');
});

it('asks nothing more about a report that is read through with something missing', () => {
  const step = (over: object) =>
    nextStep({ ...base, report: report(over, [{ ...item, comment: '' }]) });
  expect(step({})?.title).toBe('Skriv ein kommentar til kunden');
  expect(step({ read: saved })?.action).toBe('Gå til PDF');
  expect(step({ exported: saved, version: 1 })?.action).toBe('Sjekk sendinga');
  // Suggestions nobody has looked at are read with the rest of the report, not one by one.
  expect(nextStep({ ...base, report: report({}, [{ ...item, status: 'utkast' }]) })?.to).toContain(
    '?steg=les',
  );
});

it('distinguishes read-through, export and actual manual delivery', () => {
  const step = (over: object) => nextStep({ ...base, waiting, report: report(over) });
  expect(step({})?.to).toContain('?steg=les');
  expect(step({ read: saved })?.action).toBe('Gå til PDF');
  expect(step({ exported: saved, version: 3 })?.detail).toContain('versjon 3');
  expect(step({ sent: saved, exported: saved })?.to).toBe(waiting.to);
  expect(nextStep({ ...base, report: report({ sent: saved }) })).toBeNull();
});

it('picks a real destination for a new client, an open round and a pending interview', () => {
  expect(nextStep(base)?.to).toBe('/admin/clients/demo/dokument');
  const rounds = [round({})];
  expect(nextStep({ ...base, rounds })?.to).toBe('/admin/rounds/r/kundar?vald=rc');
  const talks = [{ status: 'in_progress', id: 't', round: { name: 'Runde' } }] as ClientInterview[];
  expect(nextStep({ ...base, rounds, talks })?.to).toBe('/admin/samtalar/t');
});

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const round = (rc: object, over: object = {}) =>
  ({
    id: 'r',
    status: 'open',
    name: 'Runde',
    round_clients: [{ id: 'rc', client_id: 'demo', status: 'open', deadline: day(5), ...rc }],
    ...over,
  }) as unknown as Round;

it('says the same about a round as «I dag», and opens the client in it', () => {
  const step = (rc: object, n?: number, over?: object) =>
    nextStep({
      ...base,
      rounds: [round(rc, over)],
      answers: new Map(n === undefined ? [] : [['rc', n]]),
    });
  expect(step({}, 0)).toMatchObject({
    title: 'Sjekk invitasjonen',
    to: '/admin/rounds/r/kundar?vald=rc&gjer=invitasjon',
  });
  // An answer, a mark or a reminder says that the invitation has arrived.
  const follow = { title: 'Følg med på svara', to: '/admin/rounds/r/kundar?vald=rc' };
  expect(step({}, 3)).toMatchObject(follow);
  expect(step({}, 3)?.detail).toContain('3 svar');
  expect(step({ invitation_sent_at: '2026-12-01' }, 0)).toMatchObject(follow);
  expect(step({ reminder_sent_at: '2026-12-01' }, 0)).toMatchObject(follow);
  // The number of answers is not known: nothing is claimed about the invitation.
  expect(step({})).toMatchObject(follow);
  expect(step({ deadline: day(-1) }, 3)).toMatchObject({
    title: 'Steng for svar eller flytt fristen',
    to: '/admin/rounds/r/kundar?vald=rc',
  });
  for (const over of [{}, { status: 'draft' }])
    expect(step({ status: 'draft' }, undefined, over)?.title).toBe('Opne for svar');
  expect(step({ status: 'closed' }, 3)).toBeNull();
});

it('goes on from the technical review to the plan, and a late measure comes first', () => {
  const review = (over: object) =>
    ({
      id: 'g',
      name: 'Synfaring',
      status: 'done',
      findings: { hog: 1, middels: 0, lag: 0 },
      ...over,
    }) as unknown as ReviewHead;
  const plan = (progress: object, over: object = {}) =>
    ({
      plan: { agreed_on: null, next_review_on: null },
      progress: { total: 0, done: 0, doing: 0, open: 0, overdue: 0, ...progress },
      actions: [],
      candidates: [],
      ...over,
    }) as unknown as Plan;
  const sent = report({ sent: saved });
  const step = (over: object) => nextStep({ ...base, ...over });
  expect(step({ reviews: [review({ status: 'draft' })] })).toMatchObject({
    title: 'Gjer ferdig den tekniske gjennomgangen',
    to: '/admin/clients/demo/teknisk?gjennomgang=g',
  });
  expect(step({ reviews: [review({})], open: 3 })).toMatchObject({
    title: 'Gå gjennom funna',
    to: '/admin/clients/demo/funn',
  });
  // The report has something of it: from there the plan is next.
  expect(
    step({ reviews: [review({})], report: sent, plan: plan({}, { candidates: [{}, {}] }) }),
  ).toMatchObject({ title: 'Lag tiltaksplanen', detail: '2 tilrådingar er klare for planen.' });
  const going = { total: 4, done: 1, open: 3 };
  expect(step({ report: sent, plan: plan(going) })?.title).toBe('Avtal planen med kunden');
  const agreed = { agreed_on: '2026-12-20', next_review_on: null };
  expect(step({ report: sent, plan: plan(going, { plan: agreed }) })?.title).toBe(
    'Avtal neste statusmøte',
  );
  expect(step({ report: sent, plan: plan({ total: 4, done: 4 }, { plan: agreed }) })).toBeNull();
  expect(step({ report: report({}), waiting, plan: plan({ ...going, overdue: 1 }) })).toMatchObject(
    {
      title: 'Følg opp tiltaka som er over fristen',
      to: '/admin/clients/demo/tiltaksplan',
    },
  );
});

it('asks a client that only gets surveys for nothing but the survey', () => {
  const activity = (over: object) => ({
    id: 'o',
    kind: 'runde',
    title: 'Undersøking blant tilsette',
    template: null,
    every_months: 6,
    last: '2026-06-20',
    next: '2026-12-20',
    state: 'planned',
    ...over,
  });
  const opplegg = (...activities: object[]) => ({ activities, other: [] }) as unknown as Opplegg;
  const answered = [round({ status: 'closed' }, { status: 'closed', has_data: true })];
  const done = {
    id: 'g',
    name: 'Synfaring',
    status: 'done',
    findings: { hog: 1, middels: 0, lag: 0 },
  } as unknown as ReviewHead;
  const step = (o: Opplegg | undefined, over: object = {}) =>
    nextStep({ ...base, rounds: answered, opplegg: o, ...over });
  // What was found is offered whatever is planned, until somebody has decided about it.
  expect(step(opplegg(activity({})), { open: 2 })?.title).toBe('Gå gjennom funna');
  expect(step(undefined)).toBeNull();
  expect(step(opplegg(activity({})))).toBeNull();
  expect(step(opplegg(activity({})), { reviews: [done] })).toBeNull();
  // The report is not asked for, but what the review advises is.
  const plan = { candidates: [{}], actions: [], progress: { total: 0 } } as unknown as Plan;
  expect(step(opplegg(activity({})), { reviews: [done], plan })?.title).toBe('Lag tiltaksplanen');
  const late = step(opplegg(activity({ state: 'late' })));
  expect(late).toMatchObject({
    title: 'Tid for: Undersøking blant tilsette',
    action: 'Start runde',
  });
  expect(late!.to).toMatch(/^\/admin\/rounds\?ny=1&kundar=demo&namn=/);
  // An open round past its deadline is more urgent than something of its own that is late.
  const open = [round({ deadline: day(-1) })];
  const own = opplegg(activity({ kind: 'anna', title: 'Øving', state: 'late' }));
  expect(step(own, { rounds: open })?.title).toBe('Steng for svar eller flytt fristen');
  // Something Varde has no place for leads to the plan of the client itself.
  expect(step(opplegg(activity({ kind: 'anna', title: 'Øving', state: 'soon' })))?.to).toBe(
    '/admin/clients/demo#kunde-opplegg',
  );
});
