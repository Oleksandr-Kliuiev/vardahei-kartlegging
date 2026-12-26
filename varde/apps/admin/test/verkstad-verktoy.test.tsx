// 2.44 on the page: what used to be JSON has a button — the menu of an answer, a text field, points, a finding, advice,
// a leader part, several questions at once and pasted text — and «Angre» brings back what was taken away.
import { act } from 'react';
import { expect, it } from 'vitest';
import type { Question } from '../../../packages/schema/src/template/question.js';
import {
  byText,
  open,
  pick,
  serve,
  type,
  versions,
  wait,
  workshopTests,
} from './verkstad-support.js';
import { settle } from './support.js';

workshopTests();

const q = (el: ParentNode, text: string) =>
  [...el.querySelectorAll<HTMLElement>('button')].find(
    (b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text,
  );
const press = async (text: string, root: ParentNode = document.body) => {
  const b = q(root, text);
  if (!b) throw new Error(`no button «${text}»`);
  await act(async () => {
    b.click();
    await Promise.resolve();
  });
  await settle();
};
const row = (div: ParentNode, id: string) => div.querySelector<HTMLElement>(`[data-sel="${id}"]`)!;
const click = async (div: ParentNode, id: string) => {
  await act(async () => {
    row(div, id).click();
    await Promise.resolve();
  });
  await settle();
};
/** The content the server was last sent. */
const sent = (calls: ReturnType<typeof serve>) => calls.puts().at(-1)!.body.content!;
const question = (calls: ReturnType<typeof serve>, id: string) =>
  sent(calls).questions.find((x) => x.id === id) as Extract<Question, { type: 'multi' }>;

it('an answer opens a text field, stands alone, gets points and becomes a finding', async () => {
  const calls = serve(versions());
  const div = await open();
  await click(div, 'Q3');
  await press('Fleire val', div);
  await press('Meir om svar 2');
  await press('Kan ikkje veljast saman med andre');
  await press('Meir om svar 2');
  await press('Opnar eit tekstfelt');
  expect(div.textContent).toContain('Ikkje saman med andre');
  await press('Eitt val', div);
  await press('Risikopoeng', div);
  const risk = div.querySelector('[aria-label="Risiko for Nei"]')!;
  await press('3', risk);
  await press('Lag funn av svara', div);
  await wait(1000);
  const saved = question(calls, 'Q3');
  // One answer only: nothing to stand alone among.
  expect(saved.exclusive_options).toBeUndefined();
  expect(saved.free_text!.when).toEqual(['nei']);
  expect(saved.options[1]!.score).toBe(3);
  // The answers with high risk are the ones it counts from the start.
  expect(saved.findings![0]).toMatchObject({ answers: ['nei'], medium: 0.15, high: 0.3 });
  expect(sent(calls).score_scale!.levels).toHaveLength(4);
  await press('Slett funnet', div);
  await wait(1000);
  expect(question(calls, 'Q3').findings).toBeUndefined();
});

it('Alt and the arrows move an answer, and the cursor goes with it', async () => {
  const calls = serve(versions());
  const div = await open();
  await click(div, 'Q3');
  const field = div.querySelector<HTMLInputElement>('[aria-label="Svar 2"]')!;
  field.focus();
  await act(async () => {
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    await Promise.resolve();
  });
  await wait(1000);
  expect(question(calls, 'Q3').options.map((o) => o.id)).toEqual(['nei', 'ja']);
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Svar 1');
});

it('advice goes to everybody, or to those who answered in a certain way', async () => {
  const calls = serve(versions());
  const div = await open();
  await act(async () => {
    byText(div, 'Råd på slutten').closest('button')!.click();
    await Promise.resolve();
  });
  await press('Nytt råd', div);
  await wait(1000);
  expect(sent(calls).tips[0]).toMatchObject({ when: { '==': ['alltid', 'alltid'] } });
  expect(sent(calls).max_tips).toBeGreaterThan(0);
  await press('Når …', div);
  pick(div.querySelector('[aria-label="Svar i vilkår 1"]')!, 'nei');
  await wait(1000);
  expect(sent(calls).tips[0]!.when).toEqual({ '==': [{ var: 'Q3' }, 'nei'] });
  await press('Slett råd 1', div);
  await wait(1000);
  expect(sent(calls).tips).toEqual([]);
});

it('a leader part starts with a question and a role that leads', async () => {
  const calls = serve(versions());
  const div = await open();
  await press('Leiardel', div);
  await wait(1000);
  const c = sent(calls);
  expect(c.questions.filter((x) => x.part === 'leader')).toHaveLength(1);
  expect(div.querySelector('h2')?.textContent).toContain('Berre for leiarar');
});

it('several questions go at once, and come back at once', async () => {
  const calls = serve(versions());
  const div = await open();
  const before = [...div.querySelectorAll('[data-sel]')].map((x) => x.getAttribute('data-sel'));
  await press('Vel fleire', div);
  await click(div, 'F1');
  await click(div, 'Q3');
  expect(div.textContent).toContain('2 valde');
  await press('Slett', div.querySelector('.vk-fleire-handling')!);
  expect(row(div, 'F1')).toBeNull();
  expect(row(div, 'Q3')).toBeNull();
  await wait(1000);
  expect(sent(calls).questions).toHaveLength(1);
  await press('Angre');
  expect([...div.querySelectorAll('[data-sel]')].map((x) => x.getAttribute('data-sel'))).toEqual(
    before,
  );
});

it('a pasted text becomes questions after the chosen one', async () => {
  const calls = serve(versions());
  const div = await open();
  await click(div, 'Q3');
  await press('Hent', row(div, 'Q3').closest('.vk-seksjon')!);
  await press('Lim inn', div);
  type(div.querySelector('.vk-lim')!, 'Kven ringer du?\n- Sjefen\n- Vardahei IT\n\nKva elles?');
  await press('Legg inn 2 spørsmål', div);
  await wait(1000);
  const texts = sent(calls).questions.map((x) => x.texts.text.nn);
  expect(texts.slice(-2)).toEqual(['Kven ringer du?', 'Kva elles?']);
});

it('a condition that reads a later question says that nobody gets it', async () => {
  const store = versions();
  const c = store.version!.content;
  c.questions[0]!.visible_if = { '==': [{ var: 'Q3' }, 'ja'] };
  serve(store);
  const div = await open();
  await click(div, 'F1');
  expect(div.textContent).toContain('Vilkåret spør etter Q3, som kjem etter dette.');
});
