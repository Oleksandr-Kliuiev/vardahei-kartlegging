// 2.16: the library of surveys by title, «Nytt skjema» from a start for each kind, and «Innstillingar».
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsPage } from '../src/settings-page.js';
import { Toasts } from '../src/shell.js';
import { SurveysPage } from '../src/surveys-page.js';
import { mount, pending, settle } from './support.js';

let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  view = undefined;
  vi.unstubAllGlobals();
});
const library = [
  {
    id: 't1',
    key: 'tryggleik',
    audience: 'client_survey',
    title: 'IT-sikkerheit i kvardagen',
    question_count: 41,
    languages: ['nn', 'en'],
    rounds: 3,
    draft: { id: 'd1', version_no: 3, left: 2 },
    versions: [
      { id: 'd1', label: 'v3', version_no: 3, status: 'draft' },
      {
        id: 'p2',
        label: 'v2',
        version_no: 2,
        status: 'published',
        published_at: '2026-10-17T10:00:00Z',
      },
    ],
  },
  {
    id: 't2',
    key: 'ki',
    audience: 'seminar_after',
    title: 'Etter KI-seminaret',
    question_count: 4,
    languages: ['nn'],
    rounds: 0,
    draft: null,
    versions: [
      {
        id: 'p9',
        label: 'v1',
        version_no: 1,
        status: 'published',
        published_at: '2026-10-12T10:00:00Z',
      },
    ],
  },
];
function serve(answer: (url: string, method: string, body: unknown) => unknown) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body: unknown = init?.body ? JSON.parse(init.body as string) : undefined;
      calls.push({ url, method, body });
      const out = answer(url, method, body);
      return Promise.resolve(
        out instanceof Response ? out : new Response(JSON.stringify(out ?? {}), { status: 200 }),
      );
    }),
  );
  return calls;
}
const byText = (div: HTMLElement, text: string) =>
  [...div.querySelectorAll<HTMLElement>('button, label, a')].find(
    (b) => b.textContent?.trim() === text,
  )!;

it('the library names each survey, says what is left in its draft and opens the draft', async () => {
  serve(() => library);
  view = mount(<SurveysPage />, true);
  await settle();
  const cards = [...view.div.querySelectorAll<HTMLAnchorElement>('.bib-kort')];
  expect(cards.map((c) => c.querySelector('.bib-namn')!.textContent)).toEqual([
    'Etter KI-seminaret',
    'IT-sikkerheit i kvardagen',
  ]);
  expect(cards[1]!.textContent).toContain('41 spørsmål · Nynorsk, English · Brukt i 3 rundar');
  // The published version is what the clients answer, so it stays on the card beside the draft.
  expect(cards[1]!.textContent).toContain('Publisert v2');
  expect(cards[1]!.textContent).toContain('Utkast v32 ting att før publisering');
  expect(cards[1]!.getAttribute('href')).toBe('/admin/surveys/d1');
  expect(cards[0]!.textContent).toContain('Ikkje brukt i rundar');
  expect(cards[0]!.textContent).toContain('Publisert v1');
  act(() => cards[1]!.click());
  expect(location.pathname).toBe('/admin/surveys/d1');
});

it('the library is searched, the trash has its own address, and a card copies the survey', async () => {
  serve((url) => (url.endsWith('/trash') ? [] : library));
  view = mount(<SurveysPage />, true);
  await settle();
  const div = view.div;
  expect(div.querySelector('[role=status]')?.textContent).toBe('2 skjema');
  const search = div.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Reflect.set(Object.getPrototypeOf(search) as object, 'value', 'seminar', search);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(div.querySelector('.bib-tal')?.textContent).toBe('1 av 2 skjema');
  expect([...div.querySelectorAll('.bib-namn')].map((n) => n.textContent)).toEqual([
    'Etter KI-seminaret',
  ]);
  act(() => {
    Reflect.set(Object.getPrototypeOf(search) as object, 'value', 'finst ikkje', search);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(div.textContent).toContain('Ingen skjema passar');
  // The trash is reachable even when it is empty, by its own address.
  act(() => byText(div, 'Papirkorg').click());
  expect(location.pathname).toBe('/admin/surveys/papirkorg');
  // «Kopier skjemaet» opens «Nytt skjema» on that survey.
  act(() => {
    Reflect.set(Object.getPrototypeOf(search) as object, 'value', '', search);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => {
    div
      .querySelector<HTMLButtonElement>('[aria-label="Lag ein kopi av Etter KI-seminaret"]')!
      .click();
  });
  await settle();
  const copy = div.querySelector<HTMLInputElement>('input[value="copy"]')!;
  expect(copy.checked).toBe(true);
  expect(div.querySelector<HTMLSelectElement>('select')!.value).toBe('t2');
});

it('«Nytt skjema» makes a survey from a start, or a copy, and opens it', async () => {
  const calls = serve((url, method) => (method === 'POST' ? { id: 'ny-versjon' } : library));
  view = mount(<SurveysPage />, true);
  await settle();
  act(() => byText(view!.div, 'Nytt skjema').click());
  act(() =>
    byText(view!.div, 'Etter seminaretKort og utan namn, etter seminaret.')
      .querySelector('input')!
      .click(),
  );
  // «Rollespørsmål» (1fc076a) comes first now: find the English box by its words.
  act(() => byText(view!.div, 'Òg på engelsk').querySelector('input')!.click());
  const title = view.div.querySelector<HTMLInputElement>('input[name="title"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      title,
      'Etter haustseminaret',
    );
    title.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => {
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
    title: 'Etter haustseminaret',
    audience: 'seminar_after',
    identification: 'none',
    required_languages: ['nn', 'en'],
    with_role_question: true,
  });
  expect(location.pathname).toBe('/admin/surveys/ny-versjon');
  // A copy starts from the newest published version, under a title of its own.
  act(() =>
    byText(
      view!.div,
      'Kopi av eit skjemaStartar frå den nyaste publiserte versjonen av eit skjema du har.',
    )
      .querySelector('input')!
      .click(),
  );
  expect(view.div.querySelector<HTMLInputElement>('input[name="title"]')!.value).toBe(
    'Etter KI-seminaret (kopi)',
  );
  act(() => {
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(calls.filter((c) => c.method === 'POST').at(-1)!.body).toMatchObject({
    title: 'Etter KI-seminaret (kopi)',
    copy_from: 'p9',
  });
});

it('«Innstillingar» shows where the defaults come from and saves them', async () => {
  const defaults = {
    contact: {
      name: 'Vardahei IT',
      phone: '+47 000',
      email: 'post@example.invalid',
      hours: { nn: 'Kvardagar', en: 'Weekdays' },
    },
    sender: { nn: 'Gjengen', en: 'The team' },
    saved: false,
  };
  const calls = serve((url, method, body) =>
    method === 'PUT' ? { ...(body as object), saved: true } : defaults,
  );
  view = mount(
    <Toasts>
      <SettingsPage />
    </Toasts>,
    true,
  );
  await settle();
  expect(view.div.textContent).toContain('Henta frå det nyaste kundeskjemaet');
  const phone = view.div.querySelector<HTMLInputElement>('input[type="tel"]')!;
  expect(phone.value).toBe('+47 000');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      phone,
      '+47 111',
    );
    phone.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => {
    view!.div
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
  expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({
    contact: { ...defaults.contact, phone: '+47 111' },
    sender: defaults.sender,
  });
  expect(view.div.textContent).toContain('Nye skjema byrjar med dette.');
});

it('settings keep edits made while a previous save is on the way and warn on reload', async () => {
  const post = pending();
  const names: string[] = [];
  const defaults = {
    saved: false,
    contact: {
      name: 'Avsendar',
      phone: '12345678',
      email: 'test@example.invalid',
      hours: { nn: '9-16' },
    },
    sender: { nn: 'Firma' },
  };
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path !== '/api/admin/settings') return new Response('{}');
    if (init?.method === 'PUT') {
      const body = JSON.parse(init.body as string) as typeof defaults;
      names.push(body.contact.name);
      await post.wait;
      return new Response(JSON.stringify({ ...body, saved: true }));
    }
    return new Response(JSON.stringify(defaults));
  });
  view = mount(
    <Toasts>
      <SettingsPage />
    </Toasts>,
    true,
  );
  await settle();
  const name = view.div.querySelector<HTMLInputElement>('.inn-skjema input[type="text"]')!;
  const change = (v: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, v);
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const reload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const submit = () =>
    act(() => {
      view!.div
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  expect(reload()).toBe(true);
  change('A');
  submit();
  change('B');
  post.release();
  await settle();
  expect(name.value).toBe('B');
  expect(reload()).toBe(false);
  expect(view.div.textContent).toContain('Ikkje lagra');
  submit();
  await settle();
  expect(names).toEqual(['A', 'B']);
  expect(reload()).toBe(true);
});

it('«Endre namn» renames a survey in Varde without a new version and says what respondents read', async () => {
  let rows = library.map((s) => ({ ...s, name: null as string | null, content_title: s.title }));
  const calls = serve((url, method, body) => {
    if (method === 'PUT' && url === '/api/admin/surveys/t2/name') {
      const name = (body as { name: string }).name.trim() || null;
      rows = rows.map((s) => (s.id === 't2' ? { ...s, name, title: name ?? s.content_title } : s));
      return { name };
    }
    return rows;
  });
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  const pencil = view.div.querySelector<HTMLButtonElement>(
    'button[aria-label="Endre namn på Etter KI-seminaret"]',
  )!;
  act(() => pencil.click());
  const form = view.div.querySelector<HTMLFormElement>(
    'form[aria-label="Endre namn på Etter KI-seminaret"]',
  )!;
  expect(form.textContent).toContain('Ingen ny versjon.');
  expect(form.textContent).toContain('Dei som svarar, ser framleis «Etter KI-seminaret».');
  const field = form.querySelector('input')!;
  expect(field.value).toBe('Etter KI-seminaret');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      field,
      'Etter seminaret om KI',
    );
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => byText(form, 'Lagre namnet').click());
  await settle();
  expect(calls.filter((c) => c.method === 'PUT')).toEqual([
    { url: '/api/admin/surveys/t2/name', method: 'PUT', body: { name: 'Etter seminaret om KI' } },
  ]);
  expect(view.div.querySelector('form.bib-namnskjema')).toBeNull();
  expect(document.body.textContent).toContain('Skjemaet heiter no «Etter seminaret om KI».');
  expect(view.div.textContent).toContain('Tittel i skjemaet: Etter KI-seminaret');
});

it('a survey nobody uses is deleted whole by a held press; one in use offers no such thing', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let rows = [
    { ...library[1]!, interview_rounds: 0 },
    { ...library[0]!, id: 't3', title: 'Brukt guide', rounds: 0, interview_rounds: 2, draft: null },
  ];
  const calls = serve((url, method) => {
    if (method === 'DELETE' && url === '/api/admin/surveys/t2') {
      rows = rows.filter((s) => s.id !== 't2');
      return { id: 't2' };
    }
    return url.endsWith('/trash') ? [] : rows;
  });
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  expect(view.div.querySelector('button[aria-label="Slett Brukt guide"]')).toBeNull();
  act(() =>
    view!.div
      .querySelector<HTMLButtonElement>('button[aria-label="Slett Etter KI-seminaret"]')!
      .click(),
  );
  const panel = view.div.querySelector<HTMLElement>(
    '[aria-label="Stadfest sletting for Etter KI-seminaret"]',
  )!;
  expect(panel.textContent).toContain(
    '«Etter KI-seminaret» blir sletta for godt, med den eine versjonen.',
  );
  expect(panel.textContent).toContain('Det kan ikkje angrast.');
  const hold = byText(panel, 'Slett heile skjemaet') as HTMLButtonElement;
  act(() => hold.click());
  await settle();
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  act(() => {
    hold.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  await act(async () => {
    vi.advanceTimersByTime(1300);
    await Promise.resolve();
  });
  await settle();
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual([
    '/api/admin/surveys/t2',
  ]);
  expect(document.body.textContent).toContain('«Etter KI-seminaret» er sletta.');
  vi.useRealTimers();
});

/** The card of «IT-sikkerheit i kvardagen», with its draft v3, and the question about deleting it open. */
async function askAboutDraft(answer: (url: string, method: string) => unknown) {
  const calls = serve(answer);
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  act(() =>
    view!.div
      .querySelector<HTMLButtonElement>(
        'button[aria-label="Slett utkastet til IT-sikkerheit i kvardagen"]',
      )!
      .click(),
  );
  const panel = () =>
    view!.div.querySelector<HTMLElement>(
      '[aria-label="Stadfest sletting for IT-sikkerheit i kvardagen"]',
    );
  return { calls, panel };
}
const draftless = () => ({ ...library[0]!, interview_rounds: 0, rounds: 0, draft: null });

it('after «Slett utkastet» the card is as it was, without the draft and without the question', async () => {
  let rows: unknown[] = [{ ...library[0]!, interview_rounds: 0 }];
  const { calls, panel } = await askAboutDraft((url, method) => {
    if (url.endsWith('/trash')) return [];
    if (url === '/api/admin/surveys/versions/d1')
      if (method === 'GET') return { id: 'd1', version_no: 3, content_hash: 'h3' };
      else {
        rows = [{ ...draftless(), versions: library[0]!.versions.slice(1) }];
        return { survey_removed: false };
      }
    return rows;
  });
  expect(panel()!.textContent).toContain('Utkastet v3 blir sletta.');
  act(() => byText(panel()!, 'Slett utkastet v3').click());
  await settle();
  expect(calls.filter((c) => c.method === 'DELETE')).toEqual([
    { url: '/api/admin/surveys/versions/d1', method: 'DELETE', body: { content_hash: 'h3' } },
  ]);
  expect(panel()).toBeNull();
  expect(document.body.textContent).toContain('Utkastet v3 er flytta til papirkorga.');
  expect(view!.div.textContent).not.toContain('blir sletta for godt');
  const buttons = [...view!.div.querySelectorAll<HTMLButtonElement>('.bib-kort-handlingar button')];
  expect(buttons.map((b) => [b.title, b.disabled])).toEqual([
    ['Endre namn', false],
    ['Kopier skjemaet', false],
    ['Slett skjemaet', false],
  ]);
  expect(view!.div.textContent).toContain('Prøv skjema');
});

it('a question about a draft that is published meanwhile closes, and asks about nothing else', async () => {
  let rows: unknown[] = [{ ...library[0]!, interview_rounds: 0, rounds: 0 }];
  const { calls, panel } = await askAboutDraft((url) => (url.endsWith('/trash') ? [] : rows));
  expect(panel()!.textContent).toContain('Utkastet v3 blir sletta.');
  rows = [
    {
      ...draftless(),
      versions: [{ ...library[0]!.versions[0]!, status: 'published' }, library[0]!.versions[1]],
    },
  ];
  await act(() => view!.client.invalidateQueries({ queryKey: ['surveys'] }));
  await settle();
  expect(panel()).toBeNull();
  expect(document.body.textContent).toContain(
    '«IT-sikkerheit i kvardagen» er endra ein annan stad. Sjå over kortet før du slettar.',
  );
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
});

it('the question about a whole survey names the drafts in the trash that go with it', async () => {
  const rows = [{ ...library[1]!, interview_rounds: 0, trashed: 1 }];
  serve((url) => (url.endsWith('/trash') ? [] : rows));
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  act(() =>
    view!.div
      .querySelector<HTMLButtonElement>('button[aria-label="Slett Etter KI-seminaret"]')!
      .click(),
  );
  expect(view.div.querySelector('.bib-sporsmal')!.textContent).toContain(
    '«Etter KI-seminaret» blir sletta for godt, med den eine versjonen og eitt utkast i papirkorga.',
  );
});

it('the question is about the draft it was asked for: a later draft does not bring it back', async () => {
  const published = { ...library[0]!, draft: null, versions: library[0]!.versions.slice(1) };
  const next = {
    ...library[0]!,
    draft: { id: 'd4', version_no: 4, left: 0 },
    versions: [{ id: 'd4', label: 'v4', version_no: 4, status: 'draft' }, ...published.versions],
  };
  let rows: unknown[] = [library[0]];
  serve((url) => (url.endsWith('/trash') ? [] : rows));
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  const ask = () =>
    act(() =>
      view!.div
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Slett utkastet til IT-sikkerheit i kvardagen"]',
        )!
        .click(),
    );
  const question = () => view!.div.querySelector('.bib-sporsmal')?.textContent ?? null;
  const now = async (row: unknown) => {
    rows = [row];
    await act(() => view!.client.invalidateQueries({ queryKey: ['surveys'] }));
    await settle();
  };
  ask();
  expect(question()).toContain('Utkastet v3 blir sletta');
  // Published elsewhere: the question goes with the draft.
  await now(published);
  expect(question()).toBeNull();
  // Brought back from the trash, or the next draft started: nobody has asked about these.
  await now(library[0]);
  expect(question()).toBeNull();
  await now(next);
  expect(question()).toBeNull();
  ask();
  expect(question()).toContain('Utkastet v4 blir sletta');
});

it('the list is asked anew at every visit: somebody else may have made or deleted a survey meanwhile', async () => {
  const calls = serve((url) => (url.endsWith('/trash') ? [] : library));
  view = mount(
    <Toasts>
      <SurveysPage />
    </Toasts>,
    true,
  );
  await settle();
  view.rerender(<p>Heim</p>);
  view.rerender(
    <Toasts>
      <SurveysPage />
    </Toasts>,
  );
  await settle();
  expect(calls.filter((c) => c.url === '/api/admin/surveys').length).toBe(2);
  expect(calls.filter((c) => c.url === '/api/admin/surveys/trash').length).toBe(2);
});
