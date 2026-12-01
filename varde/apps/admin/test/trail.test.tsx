import { afterEach, expect, it } from 'vitest';
import { ClientTrails } from '../src/overview.js';
import { mount } from './support.js';
import type { Progress, Round } from '../src/models.js';

let view: ReturnType<typeof mount>;
afterEach(() => view.close());

const round = (): Round => ({
  id: 'round',
  name: 'Runde',
  status: 'open',
  template_version_id: 'version',
  round_clients: [
    {
      id: 'rc',
      client_id: 'client',
      client: { name: 'Syntetisk kunde' },
      status: 'open',
      deadline: null,
    },
  ],
});
const progress = (answers: number) =>
  ({
    round_client_id: 'rc',
    responses_total: answers,
    last_response_day: null,
    in_progress: { suppressed: true },
    abandoned: { suppressed: true },
    started: { suppressed: true },
    median_duration_s: { suppressed: true },
    stopped: {},
  }) as unknown as Progress;
const left = () =>
  parseFloat(view.div.querySelector<HTMLElement>('.mini-gaar')!.style.left.replace('%', ''));

it('a round of one client: the first answers already reach the top (01.12)', () => {
  view = mount(<ClientTrails round={round()} clients={[progress(14)]} />, true);
  expect(view.div.querySelectorAll('.p.on')).toHaveLength(14);
  expect(view.div.querySelectorAll('.p:not(.on)')).toHaveLength(0);
  expect(left()).toBeGreaterThan(95);
  expect(view.div.querySelector('.spor-tal b')?.textContent).toBe('14 svar');
  expect(view.div.textContent).not.toMatch(/tilsette|%| av \d/);
  expect(view.div.textContent).toContain('Kunden med flest svar står på toppen');
});

const two = (): Round => {
  const r = round();
  r.round_clients.push({ ...r.round_clients[0]!, id: 'rc2', client: { name: 'Andre kunde' } });
  return r;
};
const of = (id: string, answers: number) => ({ ...progress(answers), round_client_id: id });
const hikers = () =>
  [...view.div.querySelectorAll<HTMLElement>('.mini-gaar')].map((h) => parseFloat(h.style.left));

it('the leader stands at the top and the others as far as their answers reach beside it', () => {
  view = mount(<ClientTrails round={two()} clients={[of('rc', 20), of('rc2', 5)]} />, true);
  const [rows1, rows2] = [...view.div.querySelectorAll('.spor-rad')];
  expect(rows1!.querySelectorAll('.p')).toHaveLength(20);
  expect(rows1!.querySelectorAll('.p.on')).toHaveLength(20);
  expect(rows2!.querySelectorAll('.p')).toHaveLength(20);
  expect(rows2!.querySelectorAll('.p.on')).toHaveLength(5);
  const [a, b] = hikers();
  expect(a).toBeGreaterThan(95);
  expect(b).toBeGreaterThan(15);
  expect(b).toBeLessThan(25);
});

it('stands at the start with no answers; a big leader makes a dot stand for several answers', () => {
  view = mount(<ClientTrails round={two()} clients={[of('rc', 0), of('rc2', 0)]} />, true);
  expect(view.div.querySelectorAll('.p')).toHaveLength(0);
  expect(Math.max(...hikers())).toBeLessThan(5);
  view.close();
  view = mount(<ClientTrails round={two()} clients={[of('rc', 200), of('rc2', 100)]} />, true);
  const [rows1, rows2] = [...view.div.querySelectorAll('.spor-rad')];
  expect(rows1!.querySelectorAll('.p.on')).toHaveLength(50);
  expect(rows2!.querySelectorAll('.p.on')).toHaveLength(25);
  expect(view.div.textContent).toContain('Kvar prikk står for fleire svar.');
});
