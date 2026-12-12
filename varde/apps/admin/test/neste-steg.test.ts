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
  const rounds = [
    {
      id: 'r',
      status: 'open',
      name: 'Runde',
      round_clients: [{ client_id: 'demo', status: 'open', invitation_sent_at: null }],
    },
  ] as Round[];
  expect(nextStep({ ...base, rounds })?.to).toBe('/admin/rounds/r');
  const talks = [{ status: 'in_progress', id: 't', round: { name: 'Runde' } }] as ClientInterview[];
  expect(nextStep({ ...base, rounds, talks })?.to).toBe('/admin/samtalar/t');
});
