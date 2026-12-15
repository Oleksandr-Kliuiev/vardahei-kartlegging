// What is written in the workshop and is not with the server yet, when something else happens to the draft:
// kept work is brought in, a refused save is taken back, somebody else saves, publishes or deletes, an answer
// gets lost. Before 15.12 each of these lost text, offered the wrong one or said something untrue.
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { activateSession, drafts, pauseSession } from '../src/draft-session.js';
import {
  at,
  closing,
  earlier,
  go,
  inPanel,
  kept,
  offer,
  panel,
  ready,
  roleOf,
  server,
  slot,
  toast,
  trouble,
  visit,
  withRole,
  type Server,
} from './verkstad-server.js';
import {
  $,
  byText,
  choose,
  question,
  shown,
  status,
  type,
  wait,
  workshopTests,
} from './verkstad-support.js';

workshopTests();
beforeEach(() => {
  // A save that a test leaves hanging is of an earlier session for the next one.
  pauseSession();
  activateSession('kari');
});

const press = (div: HTMLElement, name: string) => act(() => byText(div, name).click());
const undo = (div: HTMLElement) => act(() => $(div, 'button[aria-label^="Angre"]').click());
/** The draft v3 is open with the question R on the screen. */
async function inDraft(prepare: (api: Server) => void = () => undefined) {
  const api = server();
  const v3 = api.next();
  prepare(api);
  const div = await visit('v3');
  choose(div, 'R');
  return { api, v3, div };
}
/** Somebody else saves another text in R. */
const other = (api: Server, text = 'Frå den andre', id = 'v3') =>
  api.write(api.store[id]!, withRole(api, id, text));
const PUT = /^PUT /;

it('kept work that is brought in changes places with text that is not saved yet', async () => {
  const { api, div } = await inDraft((s) => earlier(s, 'v3', 'Frå førre gong'));
  type(question(div), 'Nett skrive');
  press(div, 'Hent dei inn');
  expect(question(div).value).toBe('Frå førre gong');
  expect(toast(div)).toContain('Det du skreiv her nettopp, er teke vare på.');
  expect(kept('v3')).toEqual(['Frå førre gong', 'Nett skrive']);
  await wait(900);
  expect([roleOf(api, 'v3'), kept('v3')]).toEqual(['Frå førre gong', ['Nett skrive']]);
  // And back again. What gives way now is with the server, so there is nothing to keep of it.
  press(div, 'Hent dei inn');
  expect([question(div).value, kept('v3')]).toEqual(['Nett skrive', ['Nett skrive']]);
  expect(offer(div)).toBe('');
  await wait(900);
  expect(trouble(div)).toContain('Det du henta inn, er ikkje lagra enno: vel kva som skal gjelde.');
  press(div, 'Lagre mine over');
  await ready();
  expect([roleOf(api, 'v3'), kept('v3'), trouble(div)]).toEqual(['Nett skrive', [], '']);
});

it('text whose save is on its way while kept work is brought in is not offered once the server has it', async () => {
  const { api, div } = await inDraft((s) => earlier(s, 'v3', 'Frå førre gong'));
  const answer = api.hold(PUT);
  type(question(div), 'Nett skrive');
  await wait(800);
  press(div, 'Hent dei inn');
  expect(offer(div)).toContain('Hent dei inn');
  answer();
  await ready();
  expect([roleOf(api, 'v3'), offer(div)]).toEqual(['Nett skrive', '']);
});

it.each([
  ['after the answer', false],
  ['while it is on its way', true],
])('a refused save that is taken back %s leaves nothing behind', async (_, early) => {
  const { api, div } = await inDraft();
  const answer = api.hold(PUT);
  api.refuse(PUT, 400);
  type(question(div), '');
  await wait(800);
  if (!early) {
    answer();
    await ready();
    expect(status(div)).toContain('Ikkje lagra');
    expect(kept('v3')).toEqual(['']);
  }
  undo(div);
  answer();
  await ready();
  expect([status(div), kept('v3'), closing()]).toEqual(['Alt er lagra', [], false]);
  await wait(900);
  expect([status(div), api.count(PUT)]).toEqual(['Alt er lagra', 1]);
  await go('/admin/surveys');
  await go('/admin/surveys/v3');
  expect(offer(div)).toBe('');
});

it('outdated work that is brought in and undone: the draft goes on as if nothing had happened', async () => {
  const { api, div } = await inDraft((s) => {
    earlier(s, 'v3', 'Frå førre gong');
    other(s);
  });
  expect(offer(div)).toContain('Utkastet er lagra på nytt sidan då');
  press(div, 'Hent dei inn');
  await wait(900);
  expect(trouble(div)).toContain('Utkastet er lagra på nytt etter at dette blei skrive.');
  undo(div);
  await ready();
  expect([question(div).value, trouble(div), status(div)]).toEqual([
    'Frå den andre',
    '',
    'Alt er lagra',
  ]);
  type(question(div), 'Frå den andre, med meir');
  await wait(900);
  expect([roleOf(api, 'v3'), trouble(div)]).toEqual(['Frå den andre, med meir', '']);
  expect(kept('v3')).toEqual([]);
});

it('a conflict says what is here: own text, or nothing when it is taken back', async () => {
  const { api, div } = await inDraft();
  other(api);
  type(question(div), 'Mitt');
  await wait(900);
  expect(trouble(div)).toContain('Endringane dine her er ikkje lagra, men dei er ikkje borte.');
  undo(div);
  await ready();
  expect(trouble(div)).toBe(
    'Utkastet er endra ein annan stad sidan du opna det.Hent det lagra utkastet',
  );
  expect(closing()).toBe(false);
  // Nothing here to lose: no second press.
  press(div, 'Hent det lagra utkastet');
  await ready();
  expect([question(div).value, trouble(div)]).toEqual(['Frå den andre', '']);
});

it('somebody else saves between the approval and the answer: their text is not written over', async () => {
  const { api, div } = await inDraft();
  panel(div);
  await ready();
  const answer = api.hold(/^GET .*versions\/v3$/);
  press(div, 'Eg har lese korrektur');
  await ready();
  other(api);
  answer();
  await ready();
  expect(inPanel(div)).toContain('Utkastet er endra ein annan stad. Her er det slik det er no');
  expect(toast(div)).not.toContain('merkt som gjort');
  type(question(div), `${question(div).value}, med meir`);
  await wait(900);
  expect([roleOf(api, 'v3'), trouble(div)]).toEqual(['Frå den andre, med meir', '']);
});

const publish = async (div: HTMLElement) => {
  act(() => void $(div, '.hald').dispatchEvent(new Event('pointerdown', { bubbles: true })));
  await wait(1300);
  await ready();
};
/** The draft is approved in both languages, and the panel is open. */
async function approved(prepare: (api: Server) => void = () => undefined) {
  const there = await inDraft(prepare);
  panel(there.div);
  await ready();
  press(there.div, 'Eg har lese korrektur');
  await ready();
  press(there.div, 'Godkjenn English');
  await ready();
  return there;
}

it.each([
  ['publishing', publish],
  [
    'deleting',
    async (div: HTMLElement) => {
      press(div, 'Slett utkastet');
      press(div, 'Slett utkastet v3');
      await ready();
    },
  ],
])('%s a draft somebody else has saved: the page shows what there is now', async (_, step) => {
  const { api, v3, div } = await approved();
  other(api);
  await step(div);
  expect(inPanel(div)).toContain('Utkastet er endra ein annan stad. Her er det slik det er no');
  expect([question(div).value, v3.status, v3.gone, at()]).toEqual([
    'Frå den andre',
    'draft',
    undefined,
    '/v3',
  ]);
});

it('deleting a draft somebody else has saved, with text here that is not: the person chooses', async () => {
  const { api, v3, div } = await approved();
  other(api);
  type(question(div), 'Mitt');
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect([v3.gone, kept('v3')]).toEqual([undefined, ['Mitt']]);
  expect(inPanel(div)).toBe(
    'Utkastet er endra ein annan stad. Lukk panelet og vel kva som skal gjelde.',
  );
  expect(trouble(div)).toContain('Lagre mine over');
});

it('a draft somebody else has published already: the page says so and is locked', async () => {
  const { v3, div } = await approved();
  v3.status = 'published';
  await publish(div);
  expect(toast(div)).toContain('v3 er alt publisert ein annan stad.');
  expect(div.textContent).toContain('v3 er publisert og låst');
});

it('published, but the next answer does not come: the page does not say it failed', async () => {
  const { api, v3, div } = await approved();
  api.refuse(/^GET .*versions\/v3$/, 500);
  await publish(div);
  expect([v3.status, inPanel(div)]).toEqual(['published', '']);
  expect(div.textContent).toContain('v3 er publisert og låst');
});

it('the panel stays while publishing is on its way: nothing is written then that the published version wipes', async () => {
  const { api, v3, div } = await approved();
  const answer = api.hold(/^POST .*\/publish$/);
  await publish(div);
  const escape = () =>
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  escape();
  const shut = $(div, '.vk-skuff [aria-label="Lukk"]');
  expect(shut.getAttribute('aria-disabled')).toBe('true');
  act(() => shut.click());
  act(() => $(div, '.vk-slor').click());
  expect([v3.status, !!div.querySelector('.vk-skuff')]).toEqual(['draft', true]);
  answer();
  await ready();
  expect([v3.status, div.textContent]).toEqual([
    'published',
    expect.stringContaining('v3 er publisert'),
  ]);
  escape();
  expect(div.querySelector('.vk-skuff')).toBeNull();
});

it('«Angre» goes with the page it belongs to', async () => {
  const { div } = await inDraft();
  const remove = () => {
    choose(div, 'Q3');
    press(div, 'Slett spørsmålet');
  };
  remove();
  expect(toast(div)).toContain('Q3 er sletta');
  await go('/admin/surveys');
  expect(toast(div)).toBe('');
});

it('JSON being written waits at its question, and says when the question has changed', async () => {
  const { api, div } = await inDraft();
  const json = () => $<HTMLTextAreaElement>(div, '.vk-json');
  const open = () => $<HTMLDetailsElement>(div, '.vk-teknisk').open;
  const other = 'Innhaldet er endra etter at du byrja på denne teksten.';
  choose(div, 'Q3');
  expect(open()).toBe(false);
  const text = json().value.replace('Tek de backup?', 'Frå JSON');
  type(json(), text);
  choose(div, 'R');
  expect([json().value.includes('Rolle?'), open()]).toEqual([true, false]);
  choose(div, 'Q3');
  expect([json().value, open()]).toEqual([text, true]);
  expect(div.textContent).not.toContain(other);
  type(question(div), 'Skrive i feltet');
  expect(div.textContent).toContain(other);
  press(div, 'Bruk JSON');
  expect(question(div).value).toBe('Frå JSON');
  await wait(900);
  expect(api.store['v3']!.content.questions[2]!.texts.text.nn).toBe('Frå JSON');
  choose(div, 'R');
  choose(div, 'Q3');
  expect([open(), closing()]).toEqual([false, false]);
});

/** Text typed in v3 after something has happened to the draft there. */
async function typedAfter(what: (api: Server) => void, prepare?: (api: Server) => void) {
  const there = await inDraft(prepare);
  what(there.api);
  type(question(there.div), 'Mitt');
  await wait(900);
  await ready();
  return there;
}
const trash = (api: Server) => void (api.store['v3']!.gone = true);
const alone = (api: Server) => {
  delete api.store['base'];
  delete api.store['version'];
};
const nothing = (api: Server) => void delete api.store['v3'];
const lead = 'Utkastet er sletta ein annan stad, så det siste du skreiv her, er ikkje lagra.';

it.each([
  [
    'lies in the trash',
    trash,
    undefined,
    'Hentar du utkastet attende frå papirkorga, eller lagar eit nytt, får du',
  ],
  ['is gone for good', nothing, undefined, 'Lagar du eit nytt utkast, får du'],
  [
    'has got a successor',
    (api: Server) => {
      trash(api);
      api.next();
    },
    undefined,
    'Skjemaet har eit utkast no. Opnar du det, får du',
  ],
  [
    'was all there was of the survey',
    trash,
    alone,
    'Hentar du skjemaet attende frå papirkorga, får du',
  ],
] as const)(
  'a deleted draft that %s: the notice names the way that exists',
  async (_, what, prepare, way) => {
    const { div } = await typedAfter(what, prepare);
    expect(trouble(div)).toBe(`${lead} ${way} tilbod om å hente det inn.`);
    expect(kept('v3')).toEqual(['Mitt']);
  },
);

const gone = 'Heile skjemaet er sletta for godt, så no finst teksten berre i denne fana.';

it('the whole survey is gone: a new one is made of the text, with nothing left behind', async () => {
  const { api, div } = await typedAfter(nothing, alone);
  expect(trouble(div)).toContain(`${lead} ${gone}`);
  press(div, 'Lag eit nytt skjema av teksten');
  await ready();
  await ready();
  expect([at(), question(div).value, offer(div)]).toEqual(['/nytt', 'Mitt', '']);
  await wait(900);
  expect([roleOf(api, 'nytt'), api.store['nytt']!.content.key]).toEqual(['Mitt', 'nytt-skjema']);
  expect(api.store['nytt']!.content.questions).toHaveLength(3);
  expect([kept('v3'), kept('nytt'), closing()]).toEqual([[], [], false]);
});

it('the whole survey is gone, and the text with it: the person is asked about nothing more', async () => {
  const { div } = await typedAfter(nothing, alone);
  press(div, 'Forkast');
  await ready();
  expect([at(), kept('v3'), closing(), trouble(div)]).toEqual(['', [], false, '']);
  expect(div.querySelector('.vk-melding')).toBeNull();
});

it('text whose survey is gone has its place in the library, and can become a new survey there too', async () => {
  const { div } = await typedAfter(nothing, alone);
  await go('/admin/surveys');
  expect(offer(div)).toContain(`Det du skreiv sist i «Test», blei ikkje lagra. ${gone}`);
  press(div, 'Lag eit nytt skjema av teksten');
  await ready();
  await ready();
  expect([at(), kept('v3')]).toEqual(['/nytt', []]);
  choose(div, 'R');
  expect(question(div).value).toBe('Mitt');
  await wait(900);
  await go('/admin/surveys');
  expect(offer(div)).toBe('');
});

it('the library says nothing about text of a survey that is still there: its next draft has it', async () => {
  const { div } = await typedAfter(trash);
  await go('/admin/surveys');
  expect([offer(div), kept('v3')]).toEqual(['', ['Mitt']]);
});

it('a new survey with the key of a deleted one is not offered its text', async () => {
  const api = server();
  const v3 = api.next();
  earlier(api, 'v3', 'Mitt');
  nothing(api);
  const twin = structuredClone(v3);
  api.store['tvilling'] = { ...twin, id: 'tvilling', template_id: 'ny-mal' };
  const div = await visit('tvilling');
  expect([offer(div), kept('v3'), kept('tvilling')]).toEqual(['', ['Mitt'], []]);
  // Work from before 15.12 does not say which survey it is from, and goes by the key as it did.
  const [work] = JSON.parse(drafts.getItem(slot('v3'))!) as { survey?: string }[];
  delete work!.survey;
  drafts.setItem(slot('v3'), JSON.stringify([work]));
  shown.view!.close();
  expect(offer(await visit('tvilling'))).toContain('Hent dei inn');
});

it.each([
  ['as it was', 'Mitt', 'Mitt'],
  ['with more', 'Mitt', 'Mitt, med meir'],
  ['taken back', 'Mitt', 'Rolle?'],
])(
  'a save that arrived, but whose answer was lost, is no conflict: the text %s',
  async (_, sent, then) => {
    const { api, div } = await inDraft();
    const back = api.refuse(PUT, 0, true);
    type(question(div), sent);
    await wait(800);
    expect([roleOf(api, 'v3'), status(div)]).toEqual([sent, 'Ikkje lagra · Prøv igjen']);
    back();
    if (then !== sent) type(question(div), then);
    else press(div, 'Prøv igjen');
    await wait(900);
    expect([roleOf(api, 'v3'), trouble(div), kept('v3')]).toEqual([then, '', []]);
    expect(status(div)).toMatch(/^Lagra kl\./);
  },
);

it('a save that never arrived, and text taken back: nothing is sent, and the approvals stand', async () => {
  const { api, v3, div } = await approved();
  const back = api.refuse(PUT, 0);
  type(question(div), 'Mitt');
  await wait(800);
  back();
  undo(div);
  await wait(900);
  expect([status(div).replace(/[\d.]+$/, ''), kept('v3')]).toEqual(['Lagra kl. ', []]);
  expect([api.count(PUT), Object.keys(v3.translation_acceptance)]).toEqual([1, ['nn', 'en']]);
});

it('somebody else has saved after a save whose answer was lost: that is a conflict', async () => {
  const { api, div } = await inDraft();
  const back = api.refuse(PUT, 0, true);
  type(question(div), 'Mitt');
  await wait(800);
  other(api);
  back();
  press(div, 'Prøv igjen');
  await ready();
  expect(trouble(div)).toContain('Utkastet er endra ein annan stad sidan du opna det.');
  expect([roleOf(api, 'v3'), kept('v3')]).toEqual(['Frå den andre', ['Mitt']]);
});

it('a save that hangs is given up after half a minute, and the next one goes', async () => {
  const { api, div } = await inDraft();
  api.hold(PUT);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  type(question(div), 'Mitt');
  await pass(800);
  expect(api.count(PUT)).toBe(1);
  type(question(div), 'Mitt, med meir');
  await pass(29_000);
  expect([api.count(PUT), status(div)]).toEqual([1, 'Lagrar …']);
  await pass(1_000);
  expect(api.count(PUT)).toBeGreaterThan(1);
  vi.useRealTimers();
});

it('a draft that cannot be saved can be deleted', async () => {
  const { api, v3, div } = await inDraft();
  api.refuse(PUT, 400);
  type(question(div), '');
  await wait(900);
  panel(div);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect([v3.gone, at()]).toEqual([true, '/version']);
  expect(toast(div)).toContain('Utkastet v3 er flytta til papirkorga.');
});

it('a draft somebody else has deleted: that is said, and the page leads to the surveys', async () => {
  const { api, div } = await inDraft();
  panel(div);
  trash(api);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect(toast(div)).toContain('Utkastet var alt sletta ein annan stad.');
  expect(at()).toBe('');
});

it('a draft whose save got no answer can be deleted: the save was there after all', async () => {
  const { api, v3, div } = await inDraft();
  const back = api.refuse(PUT, 0, true);
  type(question(div), 'Mitt');
  await wait(900);
  back();
  panel(div);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect([v3.gone, at(), toast(div)]).toEqual([
    true,
    '/version',
    'Utkastet v3 er flytta til papirkorga.',
  ]);
});

it('a save that meets another version with nobody to ask about it is tried again, not called a conflict', async () => {
  const { api, div } = await inDraft();
  const lost = api.refuse(PUT, 0, true);
  type(question(div), 'Mitt');
  await wait(900);
  lost();
  const blind = api.refuse(/^GET .*versions\/v3$/, 0);
  type(question(div), 'Mitt, med meir');
  await wait(900);
  expect([trouble(div), status(div)]).toEqual(['', 'Ikkje lagra · Prøv igjen']);
  blind();
  press(div, 'Prøv igjen');
  await ready();
  expect([roleOf(api, 'v3'), trouble(div), kept('v3')]).toEqual(['Mitt, med meir', '', []]);
});

it('without an answer from the server the workshop does not open from the copy of an earlier visit', async () => {
  const { api, div } = await inDraft();
  await go('/admin/surveys');
  other(api);
  const blind = api.refuse(/^GET .*versions\/v3$/, 0);
  await go('/admin/surveys/v3');
  expect([div.querySelector('.vk'), div.textContent]).toEqual([
    null,
    expect.stringContaining('Fekk ikkje kontakt med Varde'),
  ]);
  blind();
  // The network is back: the browser says so, and the page asks again by itself.
  act(() => void window.dispatchEvent(new Event('offline')));
  act(() => void window.dispatchEvent(new Event('online')));
  await ready();
  choose(div, 'R');
  expect(question(div).value).toBe('Frå den andre');
});

it('a step meets a save whose answer was lost, and the first question about it gets no answer: no conflict', async () => {
  const { api, v3, div } = await inDraft();
  const back = api.refuse(PUT, 0, true);
  type(question(div), 'Mitt');
  await wait(900);
  back();
  // The step's own save does not get through, and its first question about the draft gets no answer.
  const down = api.refuse(PUT, 0);
  api.refuse(/^GET .*versions\/v3$/, 0, false, 1);
  panel(div);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect(v3.gone).toBeFalsy();
  expect(div.textContent).toContain('Fekk ikkje svar frå Varde. Prøv igjen.');
  expect(div.textContent).not.toContain('endra ein annan stad');
  down();
  press(div, 'Slett utkastet v3');
  await ready();
  expect([v3.gone, at(), toast(div)]).toEqual([
    true,
    '/version',
    'Utkastet v3 er flytta til papirkorga.',
  ]);
});

it('kept work brought in, its save without an answer, and taken back again: no conflict with nobody', async () => {
  const { api, div } = await inDraft((s) => earlier(s, 'v3', 'Frå førre gong'));
  const back = api.refuse(PUT, 0, true);
  press(div, 'Hent dei inn');
  await wait(800);
  expect([roleOf(api, 'v3'), status(div)]).toEqual(['Frå førre gong', 'Ikkje lagra · Prøv igjen']);
  back();
  undo(div);
  expect(question(div).value).toBe('Rolle?');
  await wait(900);
  // What the server has is this page's own save: the text that went before it is saved over it.
  expect([trouble(div), roleOf(api, 'v3'), kept('v3')]).toEqual(['', 'Rolle?', []]);
  expect(status(div)).toContain('Lagra kl.');
});

it('a step after a save without an answer, when neither question about the draft gets one: no conflict', async () => {
  const { api, v3, div } = await inDraft();
  const back = api.refuse(PUT, 0, true);
  type(question(div), 'Mitt');
  await wait(900);
  back();
  // The step's own save does not get through, and neither of its two questions about the draft gets an answer.
  const down = api.refuse(PUT, 0);
  api.refuse(/^GET .*versions\/v3$/, 0, false, 2);
  panel(div);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await ready();
  expect(v3.gone).toBeFalsy();
  expect(div.textContent).toContain('Fekk ikkje svar frå Varde. Prøv igjen.');
  expect(div.textContent).not.toMatch(/endra ein annan stad|Ein annan har endra/);
  expect(trouble(div)).toBe('');
  down();
  press(div, 'Slett utkastet v3');
  await ready();
  expect([v3.gone, at(), toast(div)]).toEqual([
    true,
    '/version',
    'Utkastet v3 er flytta til papirkorga.',
  ]);
});

it('kept work brought in after a save without an answer still asks: the draft is newer than it', async () => {
  const { api, div } = await inDraft((s) => earlier(s, 'v3', 'Frå førre gong'));
  const back = api.refuse(PUT, 0, true);
  type(question(div), 'Nett skrive');
  await wait(900);
  back();
  expect(roleOf(api, 'v3')).toBe('Nett skrive');
  press(div, 'Hent dei inn');
  await wait(900);
  // As when the save had got its answer: the kept work was written before it, and is not saved over it unasked.
  expect(trouble(div)).toContain('Det du henta inn, er ikkje lagra enno: vel kva som skal gjelde.');
  expect([roleOf(api, 'v3'), kept('v3')]).toEqual([
    'Nett skrive',
    ['Frå førre gong', 'Nett skrive'],
  ]);
});

it('a copy in the tab that says the same as the draft is not kept, and not offered', async () => {
  const { div } = await inDraft((s) => earlier(s, 'v3', 'Rolle?'));
  expect([kept('v3'), offer(div), status(div)]).toEqual([[], '', 'Alt er lagra']);
});

it('a step that was on its way when the person left writes nothing in the tab after the next visit has read it', async () => {
  const { api, div } = await inDraft();
  other(api);
  type(question(div), 'Mitt');
  await wait(900);
  expect(kept('v3')).toEqual(['Mitt']);
  const answer = api.hold(/^DELETE /);
  panel(div);
  press(div, 'Slett utkastet');
  press(div, 'Slett utkastet v3');
  await go('/admin/surveys');
  await go('/admin/surveys/v3');
  press(div, 'Hent dei inn');
  await wait(900);
  press(div, 'Lagre mine over');
  await ready();
  expect([roleOf(api, 'v3'), kept('v3')]).toEqual(['Mitt', []]);
  // The step of the visit that is over meets the save of this one.
  answer();
  await ready();
  expect([kept('v3'), status(div)]).toEqual([[], expect.stringMatching(/^Lagra kl\./)]);
});
