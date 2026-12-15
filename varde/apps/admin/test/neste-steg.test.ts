import { expect, it } from 'vitest';
import { nextStep } from '../src/neste-steg.js';
import type { Report } from '../src/rapport-models.js';
import type { ClientInterview } from '../src/samtale-models.js';
import type { Round } from '../src/models.js';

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
  expect(nextStep({ ...base, rounds })?.to).toBe('/admin/rounds/r/utsending?vald=rc');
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
    to: '/admin/rounds/r/utsending?kunde=rc&tekst=invitasjon',
  });
  // An answer, a mark or a reminder says that the invitation has arrived.
  const follow = { title: 'Følg med på svara', to: '/admin/rounds/r/utsending?vald=rc' };
  expect(step({}, 3)).toMatchObject(follow);
  expect(step({}, 3)?.detail).toContain('3 svar');
  expect(step({ invitation_sent_at: '2026-12-01' }, 0)).toMatchObject(follow);
  expect(step({ reminder_sent_at: '2026-12-01' }, 0)).toMatchObject(follow);
  // The number of answers is not known: nothing is claimed about the invitation.
  expect(step({})).toMatchObject(follow);
  expect(step({ deadline: day(-1) }, 3)).toMatchObject({
    title: 'Steng for svar eller flytt fristen',
    to: '/admin/rounds/r/utsending?vald=rc',
  });
  for (const over of [{}, { status: 'draft' }])
    expect(step({ status: 'draft' }, undefined, over)?.title).toBe('Opne for svar');
  expect(step({ status: 'closed' }, 3)).toBeNull();
});
