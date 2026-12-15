// The way to the survey's next draft, and what the tab keeps for it, when somebody else is at work on the same
// survey: the list on the page is old then. Before 14.12 the work was moved before anybody knew where to.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { activateSession, drafts } from '../src/draft-session.js';
import {
  at,
  earlier,
  go,
  hashOf,
  kept,
  offer,
  panel,
  ready,
  server,
  slot,
  toast,
  trouble,
  visit,
} from './verkstad-server.js';
import {
  $,
  byText,
  choose,
  question,
  shown,
  type,
  wait,
  workshopTests,
} from './verkstad-support.js';

workshopTests();
beforeEach(() => activateSession('kari'));

const carry = async (div: HTMLElement) => {
  act(() =>
    [...div.querySelectorAll('button')]
      .find((b) => b.textContent.startsWith('Ta dei med'))!
      .click(),
  );
  await ready();
  await ready();
};

it('the other admin has already started the next draft: the person gets there, and the work with them', async () => {
  const api = server();
  earlier(api, 'version', 'Mitt');
  const div = await visit('version');
  api.next();
  await carry(div);
  expect([at(), api.made()]).toEqual(['/v3', 0]);
  expect(toast(div)).toContain('Utkast v3 var alt starta ein annan stad. Her er det.');
  expect(offer(div)).toContain('Hent dei inn');
  expect([kept('version'), kept('v3')]).toEqual([[], ['Mitt']]);
  act(() => byText(div, 'Hent dei inn').click());
  await wait(900);
  expect(api.store['v3']!.content.questions[1]!.texts.text.nn).toBe('Mitt');
  expect(kept('v3')).toEqual([]);
});

it.each([
  ['deleted', 'sletta', 'v4'],
  ['published', 'publisert', 'v4'],
])('the next draft has been %s meanwhile: that is said, and nothing moves', async (_, how, no) => {
  const api = server();
  const v3 = api.next();
  earlier(api, 'version', 'Mitt');
  const div = await visit('version');
  if (how === 'sletta') v3.gone = true;
  else v3.status = 'published';
  await carry(div);
  expect([at(), api.made(), kept('version')]).toEqual(['/version', 0, ['Mitt']]);
  expect(toast(div)).toContain(`Utkast v3 er ${how} ein annan stad.`);
  // The way on is a draft of one's own, and the page knows it now.
  await carry(div);
  expect([at(), api.made()]).toEqual([`/${no}`, 1]);
  expect(offer(div)).toContain('Hent dei inn');
  expect(kept(no)).toEqual(['Mitt']);
});

it('«no, stay» at the question about a comment: no draft is made, and the work stays here', async () => {
  const api = server();
  earlier(api, 'version', 'Mitt');
  const div = await visit('version');
  choose(div, 'R');
  type($<HTMLTextAreaElement>(div, '.vk-kommentarar textarea'), 'Halvskriven');
  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  await carry(div);
  expect([ask.mock.calls.length, at(), api.made()]).toEqual([1, '/version', 0]);
  expect(kept('version')).toEqual(['Mitt']);
  // Asked once, also when the answer is yes.
  ask.mockReturnValue(true);
  await carry(div);
  expect([ask.mock.calls.length, at(), api.made()]).toEqual([2, '/v3', 1]);
  expect(kept('v3')).toEqual(['Mitt']);
});

it('two presses in a row make one draft', async () => {
  const api = server();
  const div = await visit('version');
  const button = byText(div, 'Lag utkast v3');
  act(() => {
    button.click();
    button.click();
  });
  await ready();
  expect([api.made(), at()]).toEqual([1, '/v3']);
  expect(toast(div)).toBe('');
});

it('an answer that comes after the person has left takes them nowhere', async () => {
  const api = server();
  earlier(api, 'version', 'Mitt');
  const div = await visit('version');
  const answer = api.hold(/^POST .*drafts$/);
  await carry(div);
  await go('/admin/surveys');
  answer();
  await ready();
  expect([at(), api.made()]).toEqual(['', 1]);
  expect(kept('version')).toEqual(['Mitt']);
  await go('/admin/surveys/v3');
  expect(offer(div)).toContain('Hent dei inn');
});

it.each([
  ['comes through', undefined],
  ['fails', 500],
])(
  'the last save of the next draft is still on its way and %s: no text is lost',
  async (_, code) => {
    const api = server();
    api.next();
    earlier(api, 'version', 'Mitt');
    const div = await visit('v3');
    // The draft finds the work by itself, also when nobody has been at v2 to take it along.
    expect(offer(div)).toContain('Hent dei inn');
    expect([kept('version'), kept('v3')]).toEqual([[], ['Mitt']]);
    choose(div, 'R');
    const answer = api.hold(/^PUT /);
    type(question(div), 'Skrive i v3');
    await wait(800);
    earlier(api, 'version', 'Meir frå v2', '11:00');
    await go('/admin/surveys/version');
    await carry(div);
    expect(div.textContent).toContain('Hentar skjemaet');
    if (code) api.refuse(/^PUT /, code);
    answer();
    await ready();
    await ready();
    expect(kept('version')).toEqual([]);
    expect(kept('v3')).toEqual([...(code ? ['Skrive i v3'] : []), 'Meir frå v2', 'Mitt']);
    expect(api.store['v3']!.content.questions[1]!.texts.text.nn).toBe(
      code ? 'Rolle?' : 'Skrive i v3',
    );
  },
);

it('the last save of a version that is published meanwhile answers when the next draft has the work', async () => {
  const api = server();
  const v2 = api.store['version']!;
  v2.status = 'draft';
  const div = await visit('version');
  choose(div, 'R');
  const answer = api.hold(/^PUT /);
  type(question(div), 'Mitt');
  await wait(800);
  v2.status = 'published';
  api.next();
  await go('/admin/surveys/v3');
  expect([kept('version'), kept('v3')]).toEqual([[], ['Mitt']]);
  answer();
  await ready();
  // One copy: the earlier visit does not put its own back.
  expect([kept('version'), kept('v3')]).toEqual([[], ['Mitt']]);
});

it('a draft deleted while the person has gone on to another page takes them nowhere', async () => {
  const api = server();
  api.next();
  const div = await visit('v3');
  panel(div);
  act(() => byText(div, 'Slett utkastet').click());
  const answer = api.hold(/^DELETE /);
  act(() => byText(div, 'Slett utkastet v3').click());
  await ready();
  await go('/admin/surveys');
  answer();
  await ready();
  expect(toast(div)).toContain('Utkastet v3 er flytta til papirkorga.');
  expect(at()).toBe('');
});

it('work still on offer in a draft the person deletes is on offer in the next one', async () => {
  const api = server();
  api.next();
  earlier(api, 'version', 'Mitt');
  const div = await visit('v3');
  expect(offer(div)).toContain('Hent dei inn');
  panel(div);
  act(() => byText(div, 'Slett utkastet').click());
  act(() => byText(div, 'Slett utkastet v3').click());
  await ready();
  await ready();
  expect([at(), offer(div)]).toEqual(['/version', '']);
  act(() => byText(div, 'Lag utkast v4').click());
  await ready();
  await ready();
  expect(offer(div)).toContain('Hent dei inn');
  expect([at(), kept('v3'), kept('v4')]).toEqual(['/v4', [], ['Mitt']]);
});

it('work in a draft somebody has deleted: the address says where it is, and the next draft has it', async () => {
  const api = server();
  const v3 = api.next();
  const div = await visit('v3');
  choose(div, 'R');
  v3.gone = true;
  type(question(div), 'Mitt');
  await wait(800);
  await ready();
  expect(trouble(div)).toContain('eller lagar eit nytt');
  // The page asks the server again now and then; the text stays on the screen all the same.
  await act(() => shown.view!.client.invalidateQueries({ queryKey: ['surveys'] }));
  await ready();
  expect(question(div).value).toBe('Mitt');
  await go('/admin/surveys');
  await go('/admin/surveys/v3');
  expect(div.querySelector('.vk')).toBeNull();
  expect(div.textContent).toContain('ligg framleis i denne fana');
  const ways = [...div.querySelectorAll('.del a')].map((a) => [
    a.textContent,
    a.getAttribute('href'),
  ]);
  expect(ways).toEqual([
    ['Alle skjema', '/admin/surveys'],
    ['Papirkorg', '/admin/surveys/papirkorg'],
  ]);
  await go('/admin/surveys/version');
  act(() => byText(div, 'Lag utkast v4').click());
  await ready();
  await ready();
  expect(at()).toBe('/v4');
  expect(offer(div)).toContain('Hent dei inn');
  expect([kept('v3'), kept('v4')]).toEqual([[], ['Mitt']]);
});

it('a draft takes nothing from other surveys', async () => {
  const api = server();
  api.next();
  earlier(api, 'version', 'Mitt');
  const other = structuredClone(api.store['base']!.content);
  other.key = 'noko-anna';
  const work = [{ content: other, at: '2026-12-14T09:00:00.000Z', hash: hashOf(other) }];
  drafts.setItem(slot('annan'), JSON.stringify(work));
  await visit('v3');
  expect(kept('v3')).toEqual(['Mitt']);
  expect(JSON.parse(drafts.getItem(slot('annan'))!)).toEqual(work);
});
