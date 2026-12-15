// Autosave and the work a tab keeps (verkstad-lagring.ts) when things take their time: a save that hangs, a page
// left and opened again meanwhile, a tab put away, a tab without room. Each of them lost text or stopped the
// saving without a word before 14.12.
import { act, lazy, Suspense, type ComponentType } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { activateSession, drafts } from '../src/draft-session.js';
import { Toasts } from '../src/shell.js';
import { VerkstadPage } from '../src/verkstad-page.js';
import { mount, settle } from './support.js';
import {
  $,
  byText,
  choose,
  hash,
  open,
  question,
  serve,
  show,
  shown,
  status,
  type,
  versions,
  wait,
  workshopTests,
} from './verkstad-support.js';

workshopTests();
beforeEach(() => activateSession('kari'));
const NAME = 'varde:verkstad:version';
const kept = () => drafts.getItem(NAME) ?? '';
const roleOf = (store: ReturnType<typeof versions>) =>
  store['version']!.content.questions[1]!.texts.text.nn;
const offer = (div: HTMLElement) => div.querySelector('.vk-varsel')?.textContent ?? '';
const closing = () => {
  const leaving = new Event('beforeunload', { cancelable: true });
  act(() => void window.dispatchEvent(leaving));
  return leaving.defaultPrevented;
};
/** The browser puts the tab away; a tablet may end it then without another word. */
const putAway = () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  hidden.mockRestore();
};

/** `serve`, but every save waits until the test lets it through. */
function held(store: ReturnType<typeof versions>) {
  serve(store);
  const reach = globalThis.fetch;
  const waiting: (() => void)[] = [];
  const sent: { content_hash: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== 'PUT') return reach(url, init);
      sent.push(JSON.parse(init.body as string) as { content_hash: string });
      return new Promise<Response>((done) => {
        waiting.push(() => void reach(url, init).then(done));
      });
    }),
  );
  const answer = async () => {
    waiting.shift()!();
    await wait(50);
  };
  return { sent, answer };
}
/** Work from an earlier visit, on the hash `on`: Q3 has another text. */
function earlier(store: ReturnType<typeof versions>, on = hash(0)) {
  const content = structuredClone(store['version']!.content);
  content.questions[2]!.texts.text.nn = 'Frå førre gong';
  drafts.setItem(NAME, JSON.stringify([{ content, at: '2026-10-17T10:05:00', hash: on }]));
}

it('typed on while a save is on its way, left, opened again: the rest is on offer and fits in', async () => {
  const store = versions();
  const api = held(store);
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Første del');
  await wait(800);
  expect(api.sent).toHaveLength(1);
  type(question(div), 'Første del og alt som kom etterpå');
  shown.view!.close();
  const again = show();
  await settle();
  expect(again.textContent).toContain('Hentar skjemaet');
  await api.answer();
  await settle();
  expect(roleOf(store)).toBe('Første del');
  expect(offer(again)).toContain('Det finst ulagra endringar');
  // It was written on the version that this save made, so there is nothing to choose between.
  expect(offer(again)).not.toContain('lagra på nytt sidan då');
  act(() => byText(again, 'Hent dei inn').click());
  await wait(800);
  await api.answer();
  expect(roleOf(store)).toBe('Første del og alt som kom etterpå');
  expect(again.querySelector('.vk-feilmelding')).toBeNull();
  expect(kept()).toBe('');
});

it('back from behind a page that was still loading, the workshop goes on saving', async () => {
  const store = versions();
  serve(store);
  const Other = lazy(() => new Promise<{ default: ComponentType }>(() => undefined));
  const Page = ({ at }: { at: 'verkstad' | 'other' }) => (
    <Toasts>
      <Suspense fallback={<p>Hentar sida …</p>}>
        {at === 'verkstad' ? <VerkstadPage id="version" /> : <Other />}
      </Suspense>
    </Toasts>
  );
  shown.view = mount(<Page at="verkstad" />, true);
  const { div, rerender } = shown.view;
  await vi.waitFor(async () => {
    await settle();
    expect(div.querySelector('.vk')).not.toBeNull();
  });
  rerender(<Page at="other" />);
  expect(div.textContent).toContain('Hentar sida');
  rerender(<Page at="verkstad" />);
  choose(div, 'R');
  type(question(div), 'Etter «Tilbake»');
  await wait(900);
  expect(status(div)).toMatch(/^Lagra kl\./);
  expect(roleOf(store)).toBe('Etter «Tilbake»');
});

it('what was typed while a save hangs is in the tab before the tab is put away', async () => {
  const store = versions();
  const api = held(store);
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Før');
  await wait(800);
  expect(api.sent).toHaveLength(1);
  type(question(div), 'Før, og ein time til med skriving');
  putAway();
  expect(kept()).toContain('ein time til');
  await api.answer();
  await wait(800);
  await api.answer();
  expect(roleOf(store)).toBe('Før, og ein time til med skriving');
  expect(kept()).toBe('');
});

it('what was typed after a conflict is in the tab before the tab is put away', async () => {
  serve(versions(), () => new Response(JSON.stringify({ message: 'Endra.' }), { status: 409 }));
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Før');
  await wait(800);
  expect(div.textContent).toContain('Utkastet er endra ein annan stad');
  type(question(div), 'Før, og ein time til med skriving');
  putAway();
  expect(kept()).toContain('ein time til');
});

it('kept work brought in while a save is on its way still goes through its own hash', async () => {
  const store = versions();
  earlier(store);
  const api = held(store);
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Skrive no');
  await wait(800);
  act(() => byText(div, 'Hent dei inn').click());
  await api.answer();
  await wait(800);
  await api.answer();
  // The kept work does not know of «Skrive no»: it is not written over without a word.
  expect(api.sent.map((put) => put.content_hash)).toEqual([hash(0), hash(0)]);
  expect(roleOf(store)).toBe('Skrive no');
  expect(div.textContent).toContain('Det du henta inn, er ikkje lagra enno');
  expect(kept()).toContain('Frå førre gong');
});

/** Opens «Gjer klar til publisering» on a draft that is ready, with a list of what the server was asked to do. */
async function ready() {
  const store = versions();
  const at = { at: '2026-10-17T10:00:00.000Z' };
  store['version']!.translation_acceptance = { nn: at, en: at };
  earlier(store);
  const { calls } = serve(store);
  const div = await open();
  act(() =>
    [...div.querySelectorAll('button')]
      .find((b) => b.textContent?.startsWith('Gjer klar til publisering'))!
      .click(),
  );
  const did = () =>
    calls.filter((c) => /publish$/.test(c.url) || c.method === 'DELETE').map((c) => c.url);
  return { div, did };
}

it('publishing waits until the person has chosen about kept work: after it the version is locked', async () => {
  const { div, did } = await ready();
  const publish = async () => {
    act(() => void $(div, '.hald').dispatchEvent(new Event('pointerdown', { bubbles: true })));
    await wait(1300);
  };
  await publish();
  expect($(div, '.vk-skuff [role="alert"]').textContent).toContain('Vel først om du vil hente inn');
  expect(did()).toEqual([]);
  expect(kept()).toContain('Frå førre gong');
  act(() => byText(div, 'Forkast').click());
  await publish();
  expect(did()).toEqual(['/api/admin/surveys/versions/version/publish']);
});

/** Another admin publishes the draft, with a text of their own in Q3. */
function publish(store: ReturnType<typeof versions>) {
  const v = structuredClone(store['version']!);
  v.content.questions[2]!.texts.text.nn = 'Frå den andre';
  store['version'] = { ...v, status: 'published', content_hash: hash(5) };
  store['ny'] = {
    ...structuredClone(v),
    id: 'ny',
    label: 'v3',
    version_no: 3,
    content_hash: hash(6),
  };
}
const conflict = 'Utkastet er endra ein annan stad';

it('kept work of a version that is published meanwhile goes along to the next draft', async () => {
  const store = versions();
  earlier(store);
  publish(store);
  const { calls } = serve(store);
  const div = await open();
  expect(div.textContent).toContain('v2 er publisert og låst');
  expect(offer(div)).toContain('Dei kom ikkje med då versjonen blei publisert');
  expect(offer(div)).not.toContain('Hent dei inn');
  act(() => byText(div, 'Ta dei med til utkast v3').click());
  await settle();
  // One draft per survey: the one that is open takes it.
  expect(calls.some((c) => c.url.endsWith('/drafts'))).toBe(false);
  expect(window.location.pathname).toBe('/admin/surveys/ny');
  // It moves when the draft is open, not on the way there.
  expect(kept()).toContain('Frå førre gong');
  shown.view!.close();
  const next = await open('ny');
  expect(offer(next)).toContain('Utkastet er lagra på nytt sidan då');
  expect(kept()).toBe('');
  act(() => byText(next, 'Hent dei inn').click());
  await wait(800);
  // The other one's text is not written over without a choice.
  expect(next.textContent).toContain('Utkastet er lagra på nytt etter at dette blei skrive');
  act(() => byText(next, 'Lagre mine over').click());
  await wait(100);
  expect(store['ny']!.content.questions[2]!.texts.text.nn).toBe('Frå førre gong');
  expect(next.querySelector('.vk-melding')).toBeNull();
  expect(drafts.getItem('varde:verkstad:ny')).toBeNull();
});

it('kept work in a published version can be thrown away, one copy at a time', async () => {
  const store = versions();
  earlier(store);
  const [first] = JSON.parse(kept()) as {
    content: { questions: { texts: { text: { nn: string } } }[] };
  }[];
  const older = structuredClone(first!);
  older.content.questions[2]!.texts.text.nn = 'Enno eldre';
  drafts.setItem(NAME, JSON.stringify([first, older]));
  publish(store);
  serve(store);
  const div = await open();
  expect(offer(div)).toContain('Det finst ei eldre utgåve òg');
  act(() => byText(div, 'Forkast').click());
  expect(offer(div)).not.toContain('Det finst ei eldre utgåve òg');
  expect([kept().includes('Frå førre gong'), kept().includes('Enno eldre')]).toEqual([false, true]);
  act(() => byText(div, 'Forkast').click());
  expect(div.querySelector('.vk-varsel')).toBeNull();
  expect(kept()).toBe('');
  expect(closing()).toBe(false);
});

it('«Lagre mine over» on a version that has been published keeps what is here for the next draft', async () => {
  const store = versions();
  serve(store);
  const div = await open();
  choose(div, 'R');
  publish(store);
  type(question(div), 'Mitt siste');
  await wait(800);
  expect(div.textContent).toContain(conflict);
  act(() => byText(div, 'Lagre mine over').click());
  await wait(50);
  expect(div.textContent).not.toContain(conflict);
  expect(div.textContent).toContain('v2 er publisert og låst');
  expect(byText(div, 'Ta dei med til utkast v3')).toBeTruthy();
  expect(kept()).toContain('Mitt siste');
  // The page shows the published version, not a mixture.
  choose(div, 'Q3');
  expect(question(div).value).toBe('Frå den andre');
});

it('«Hent det lagra utkastet» on a version that has been published: the earlier work is still on offer', async () => {
  const store = versions();
  earlier(store);
  serve(store);
  const div = await open();
  choose(div, 'R');
  publish(store);
  type(question(div), 'Mitt siste');
  await wait(800);
  act(() => byText(div, 'Hent det lagra utkastet').click());
  act(() => byText(div, 'Klikk igjen: endringane dine her blir borte').click());
  await wait(50);
  expect(div.textContent).toContain('v2 er publisert og låst');
  expect(offer(div)).toContain('Ta dei med til utkast v3');
  expect([kept().includes('Frå førre gong'), kept().includes('Mitt siste')]).toEqual([true, false]);
});

it('a choice after a conflict that gets no answer says so, and the notice stays', async () => {
  const store = versions();
  serve(store, () => new Response(JSON.stringify({ message: 'Endra.' }), { status: 409 }));
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Mitt');
  await wait(800);
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  act(() => byText(div, 'Lagre mine over').click());
  await settle();
  expect($(div, '.toast').textContent).toContain('Fekk ikkje kontakt med Varde');
  expect(div.textContent).toContain(conflict);
  act(() => byText(div, 'Hent det lagra utkastet').click());
  act(() => byText(div, 'Klikk igjen: endringane dine her blir borte').click());
  await settle();
  // Nothing is gone, and the next press asks again.
  expect(question(div).value).toBe('Mitt');
  expect(byText(div, 'Hent det lagra utkastet')).toBeTruthy();
});

it.each([
  [404, false],
  [500, true],
])('a save that gets %i: it is tried again by itself: %s', async (code, again) => {
  const store = versions();
  const { puts } = serve(store, () => new Response('{}', { status: code }));
  const div = await open();
  choose(div, 'R');
  const later = vi.spyOn(window, 'setTimeout');
  type(question(div), 'Skrive no');
  await wait(800);
  expect(puts()).toHaveLength(1);
  expect(later.mock.calls.some(([, ms]) => ms === 5000)).toBe(again);
  later.mockRestore();
  // A deleted draft lies in the trash: the page says so, and the text waits for it in the tab.
  expect(div.querySelector('.vk-feilmelding')?.textContent ?? '').toContain(
    again ? '' : 'Utkastet er sletta ein annan stad',
  );
  expect(div.querySelector('.vk-feilmelding') === null).toBe(again);
  shown.view!.close();
  await settle();
  serve(store);
  expect(offer(await open())).toContain('Hent dei inn');
});

it('no room in the tab and the session is over: the page stays, says how to go on and asks before closing', async () => {
  const { calls } = serve(versions());
  const div = await open();
  choose(div, 'R');
  await settle();
  // The first one to meet the end of the session is the check of the texts, before the pause is over.
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: {} });
    return Promise.resolve(new Response('{}', { status: 401 }));
  });
  calls.length = 0;
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, href: window.location.href, assign });
  window.dispatchEvent(new Event('keydown'));
  type(question(div), 'Ein heil dags arbeid');
  await wait(800);
  expect(calls.map((c) => c.method)).toEqual(['POST', 'PUT']);
  expect(assign).not.toHaveBeenCalled();
  expect($(div, '.vk-feilmelding').textContent).toBe(
    'Økta er avslutta. Logg inn i ei ny fane, så kan du lagre her etterpå.',
  );
  expect(closing()).toBe(true);
  // Left and opened again without a reload, it is still there.
  shown.view!.close();
  serve(versions());
  expect(offer(await open())).toContain('Det finst ulagra endringar');
  full.mockRestore();
});
