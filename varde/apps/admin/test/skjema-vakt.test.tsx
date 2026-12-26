// The small forms: what is written in one of them does not go without a question, be it a link in Varde, the
// tab being closed or the session that ends (`hasNoCopy`: the page stays). These had no guard before 14.12.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DeletionPage } from '../src/deletion-page.js';
import { activateSession, clearSession, hasUnsavedDrafts } from '../src/draft-session.js';
import { FindingsPage } from '../src/funn-page.js';
import { Tiltakskatalog } from '../src/funn-tiltak.js';
import { NyKontakt, SlettKontakt } from '../src/kunde-kontakt-skjema.js';
import { KundePage } from '../src/kunde-page.js';
import type { Client } from '../src/models.js';
import { hasNoCopy, unsentHere } from '../src/nav.js';
import { RundePage } from '../src/runde-page.js';
import { LeggTilKundar, NyRunde } from '../src/samtale-dialogar.js';
import { SamtaleRundePage } from '../src/samtale-runde-page.js';
import { StartSamtale } from '../src/samtale-start.js';
import { Materials } from '../src/seminar-materials.js';
import type { SeminarDetail } from '../src/seminar-models.js';
import { NameList } from '../src/seminar-participants.js';
import { Toasts } from '../src/shell.js';
import { SurveysPage } from '../src/surveys-page.js';
import { Meir } from '../src/verkstad-meir.js';
import { editorFixture } from './editor-fixture.js';
import { button, mount, settle } from './support.js';
import { SeminarView } from '../src/seminar-view.js';

const client: Client = { id: 'c1', name: 'Rekneskap 01', slug: 'r1', tags: [], archived_at: null };
const guide = {
  id: 'g1',
  label: 'v1',
  version_no: 1,
  published_at: null,
  title: 'Guide',
  question_count: 3,
};
const seminar = {
  id: 's1',
  status: 'planned',
  findings: [],
  registrations: { total: 1 },
} as unknown as SeminarDetail;
const person = {
  registration: 'p1',
  contact: 'k1',
  name: 'Syntetisk Deltakar',
  company: 'Test AS',
  client: null,
  role: null,
  email: 'test@example.invalid',
  lang: 'nn',
  registered_at: '2026-12-01T10:00:00Z',
  invite: true,
};
const nothing = () => undefined;
const summary = { id: 'r1', name: 'Haust', status: 'draft', created_at: '2026-12-01T12:00:00Z' };
const rule = (id: string) => ({
  key: `tryggleik.${id}`,
  version: 1,
  channel: 'aggregate',
  metric_key: `tryggleik.${id}.distribution`,
  options: ['nei'],
  basis: `tryggleik.${id}.distribution`,
  threshold: { medium: 0.15, high: 0.3 },
  min_count: 2,
  text: { nn: `Tekst ${id}`, en: 'x' },
  action_text: { nn: 'Gjer.', en: 'Do.' },
  severity: 'risk',
  order: 0,
});
const questions = [{ id: 'F12', label: 'q' }];
const ruleSummary = (id: string) => ({
  key: `tryggleik.${id}`,
  version: 1,
  versions: 1,
  rule: rule(id),
  questions,
  choices: [],
});
const ruleDetail = (id: string) => ({
  key: `tryggleik.${id}`,
  rule: rule(id),
  choices: [{ id: 'nei', label: 'Nei' }],
  locked: false,
  countsAnswers: true,
  questions,
  placeholders: [],
  versions: [{ version: 1, created_at: '2026-10-16T08:00:00Z', changed: [], rule: rule(id) }],
});
/** What the server has for the whole pages; everything else is an empty list. */
const reads: Record<string, unknown> = {
  [`/api/admin/clients/${client.id}/findings`]: { rounds: [], rows: [] },
  '/api/admin/clients': [client],
  '/api/admin/rounds': [{ ...summary, type: 'regular', round_clients: [], status: 'draft' }],
  '/api/admin/surveys': [
    {
      id: 't1',
      key: 'ki',
      audience: 'client_survey',
      title: 'KI',
      content_title: 'KI',
      languages: ['nn'],
      rounds: 0,
      draft: null,
      versions: [{ id: 'v1', label: 'v1', version_no: 1, status: 'published' }],
    },
  ],
  '/api/admin/interview-rounds': [
    {
      ...summary,
      status: 'open',
      guide,
      counts: { planned: 0, in_progress: 0, done: 0, total: 0 },
    },
  ],
  '/api/admin/interview-rounds/r1': {
    ...summary,
    status: 'open',
    guide,
    counts: { planned: 0, in_progress: 0, done: 0, total: 0 },
    interviews: [],
  },
  '/api/admin/seminars': { seminars: [], contacts_to_review: 0 },
  '/api/admin/seminars/s1': {
    ...seminar,
    topic_nn: 'KI i praksis',
    topic_en: null,
    date: '2026-12-20',
    start: '10:00',
    end: '11:00',
    when: '20. desember kl. 10–11',
    place: 'Songdal',
    format: 'onsite',
    languages: ['nn'],
    clients: [],
    link: null,
    registrations: { total: 0, companies: [] },
  },
  '/api/admin/contacts/count': { total: 0, review: 0 },
  '/api/admin/finding-rules': [ruleSummary('f12'), ruleSummary('f13')],
  '/api/admin/finding-rules/tryggleik.f12': ruleDetail('f12'),
  '/api/admin/finding-rules/tryggleik.f13': ruleDetail('f13'),
};
let view: ReturnType<typeof mount> | undefined;
const find = <T extends HTMLElement>(selector: string) => {
  const el = view!.div.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
};
function write(selector: string, value: string) {
  const el = find<HTMLInputElement | HTMLTextAreaElement>(selector);
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const press = (name: string) => act(() => button(view!.div, name).click());
const tap = (selector: string) => act(() => find(selector).click());
const show = async (element: ReactNode) => {
  view = mount(<Toasts>{element}</Toasts>, true);
  await settle();
};

beforeEach(() => {
  activateSession('kari');
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method
          ? Response.json({ id: 'ny' }, { status: 201 })
          : Response.json(
              reads[url.split('?')[0]!] ??
                (url.endsWith('/registrations')
                  ? { rows: [person] }
                  : url.endsWith('/contacts/count')
                    ? { total: 0, review: 0 }
                    : url.endsWith('/finding-status')
                      ? { rows: [] }
                      : []),
            ),
      ),
    ),
  );
});
afterEach(() => {
  view?.close();
  view = undefined;
  clearSession('kari');
  vi.unstubAllGlobals();
});

const forms: [string, () => ReactNode, (() => Promise<void> | void) | null, string][] = [
  [
    'a new action in the catalogue',
    () => <Tiltakskatalog />,
    () => press('Nytt tiltak'),
    'form[aria-label="Nytt tiltak"] input',
  ],
  [
    'a new contact of a client',
    () => <NyKontakt client={client} onSaved={nothing} onClose={nothing} />,
    null,
    'input[name="name"]',
  ],
  ['material of a seminar', () => <Materials seminar={seminar} />, null, 'form input'],
  [
    'a contact being corrected',
    () => <NameList seminar={seminar} />,
    async () => {
      press('Vis namnelista');
      await settle();
      press('Endre');
    },
    'form[aria-label="Endre kontakten"] input',
  ],
  [
    'a new round of conversations',
    () => <NyRunde guides={[guide]} clients={[client]} onClose={nothing} onCreated={nothing} />,
    null,
    'input.input',
  ],
  [
    'the start of a conversation',
    () => (
      <StartSamtale
        row={{ id: 'i1', client, held_on: null, interviewees: [], interviewers: [] }}
        guide={guide}
        names={[]}
        me={null}
        onClose={nothing}
        onDone={nothing}
      />
    ),
    null,
    'input[aria-label="Namn (valfritt)"]',
  ],
  ['the reason of a deletion', () => <DeletionPage />, null, 'textarea'],
  [
    'the reason for deleting a contact',
    () => <SlettKontakt name="Kari" email="kari@example.invalid" onDone={nothing} />,
    () => press('Slett'),
    'input',
  ],
  [
    'a new name of a round',
    () => <RundePage id="r1" tab="kundar" rc={undefined} search="" />,
    () => tap('button[title="Endre namn"]'),
    '.runde-namnskjema input',
  ],
  [
    'a new name of a survey',
    () => <SurveysPage />,
    () => tap('button[title="Endre namn"]'),
    '.bib-namnskjema input',
  ],
  [
    'a new name of a round of conversations',
    () => <SamtaleRundePage id="r1" tab="kundar" search="" />,
    () => tap('button[title="Endre namn"]'),
    '.runde-namnskjema input',
  ],
];
it.each(forms)('%s: written in, it is counted; as it was, it is not', async (_, form, open, at) => {
  await show(form());
  await open?.();
  expect(hasNoCopy()).toBe(false);
  const before = find<HTMLInputElement>(at).value;
  write(at, 'Halvskrive');
  expect([hasNoCopy(), unsentHere()]).toEqual([true, true]);
  write(at, before);
  expect(hasNoCopy()).toBe(false);
  // Closed on purpose, it is no work any more.
  write(at, 'Halvskrive');
  view!.close();
  view = undefined;
  expect([hasNoCopy(), unsentHere()]).toEqual([false, false]);
});

it.each([
  [
    'a new round',
    (done: () => void) => (
      <NyRunde guides={[guide]} clients={[client]} onClose={nothing} onCreated={done} />
    ),
    () => write('input.input', 'Haust'),
    'Lag runden',
  ],
  [
    'more clients',
    (done: () => void) => (
      <LeggTilKundar
        round={{ id: 'r1', name: 'Haust' }}
        clients={[client]}
        onClose={nothing}
        onDone={done}
      />
    ),
    () => act(() => find<HTMLInputElement>('input[type="checkbox"]').click()),
    'Legg til 1',
  ],
  [
    'a conversation',
    (done: () => void) => (
      <StartSamtale
        row={{ id: 'i1', client, held_on: null, interviewees: [], interviewers: [] }}
        guide={guide}
        names={[]}
        me="Asbjørn"
        onClose={nothing}
        onDone={done}
      />
    ),
    () => write('input[aria-label="Namn (valfritt)"]', 'Kari'),
    'Start samtalen',
  ],
] as const)(
  '%s that is saved goes on to its page without a question',
  async (_, form, fill, save) => {
    const counted: boolean[] = [];
    await show(form(() => counted.push(hasNoCopy())));
    fill();
    expect(hasNoCopy()).toBe(true);
    press(save);
    await settle();
    expect(counted).toEqual([false]);
  },
);

/** Two forms on one page: closing one is no reason to ask about the other, which stays where it is. */
const pages: [
  string,
  () => ReactNode,
  () => Promise<void>,
  () => void,
  string,
  () => void,
  () => boolean,
][] = [
  [
    'a new action below, another rule chosen',
    () => <FindingsPage />,
    async () => {
      press('Nytt tiltak');
      await settle();
      write('form[aria-label="Nytt tiltak"] input', 'Halvskrive');
    },
    nothing,
    '.funn-redigering textarea',
    () => tap('.regel-rad:not([aria-current])'),
    () => find('.regel-rad[aria-current]').textContent.includes('Tekst f12'),
  ],
  [
    'a new contact below, the client not changed after all',
    () => <KundePage id="c1" />,
    async () => {
      press('Legg til kontakt');
      await settle();
      write('form[aria-label="Ny kontakt"] input[name="name"]', 'Halvskrive');
    },
    () => {
      tap('[aria-label="Meir om kunden"]');
      press('Endre kunden');
    },
    '[aria-label="Endre Rekneskap 01"] input[name="name"]',
    () =>
      act(() =>
        [...find('[aria-label="Endre Rekneskap 01"]').querySelectorAll('button')]
          .find((b) => b.textContent === 'Avbryt')!
          .click(),
      ),
    () => view!.div.querySelector('[aria-label="Endre Rekneskap 01"]') !== null,
  ],
  [
    'new material below, the seminar not changed after all',
    () => <SeminarView id="s1" />,
    async () => {
      press('Materiell');
      await settle();
      write('.sem-materiell form input, form.sem-form input', 'Halvskrive');
    },
    () => press('Endre'),
    'form[aria-label="Endre seminaret"] input',
    () =>
      act(() =>
        [...find('form[aria-label="Endre seminaret"]').querySelectorAll('button')]
          .find((b) => b.textContent === 'Avbryt')!
          .click(),
      ),
    () => view!.div.querySelector('form[aria-label="Endre seminaret"]') !== null,
  ],
];
it.each(pages)('%s: only the form that closes is asked about', async (...page) => {
  const [, form, other, open, field, close, still] = page;
  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  await show(form());
  await settle();
  await settle();
  await other();
  expect(unsentHere()).toBe(true);
  open();
  await settle();
  expect(still()).toBe(true);
  // Something is written in it: that is asked about, and «no» keeps it.
  write(field, 'Noko anna');
  close();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(still()).toBe(true);
  ask.mockReturnValue(true);
  close();
  await settle();
  expect(ask).toHaveBeenCalledTimes(2);
  expect(still()).toBe(false);
  // The other form is as it was, and nobody is asked about it.
  expect(unsentHere()).toBe(true);
  expect(
    view!.div.textContent + [...view!.div.querySelectorAll('input')].map((i) => i.value).join(' '),
  ).toContain('Halvskrive');
});

it('nothing is asked when the form that closes is as it was', async () => {
  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  for (const [, form, other, open, , close, still] of pages) {
    await show(form());
    await settle();
    await settle();
    await other();
    open();
    await settle();
    close();
    await settle();
    expect(still()).toBe(false);
    view!.close();
    view = undefined;
  }
  expect(ask).not.toHaveBeenCalled();
});

it.each(forms.filter(([name]) => name.startsWith('a new name of')).map(([, ...rest]) => rest))(
  'a name on its way to the server is not written on: %#',
  async (form, open, at) => {
    let answer!: () => void;
    const reach = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        init?.method
          ? new Promise<Response>(
              (done) => (answer = () => done(Response.json({ message: 'Nei.' }, { status: 500 }))),
            )
          : reach(url, init),
      ),
    );
    await show(form());
    await open?.();
    write(at, 'Halvskrive');
    expect(find<HTMLInputElement>(at).readOnly).toBe(false);
    press('Lagre namnet');
    await settle();
    expect(find<HTMLInputElement>(at).readOnly).toBe(true);
    act(answer);
    await settle();
    const field = find<HTMLInputElement>(at);
    expect([field.readOnly, field.value]).toEqual([false, 'Halvskrive']);
  },
);

it('a comment being written waits in the tab for its own question', async () => {
  const { content } = editorFixture();
  const q = content.questions[0]!;
  const other = { ...q, id: 'Q9' };
  const panel = (x: typeof q) => (
    <Meir key={x.id} versionId="version" hash="h" content={content} q={x} />
  );
  await show(panel(q));
  write('textarea', 'Kan vi seie dette enklare?');
  expect([hasNoCopy(), unsentHere()]).toEqual([false, true]);
  view!.rerender(<Toasts>{panel(other)}</Toasts>);
  expect(find<HTMLTextAreaElement>('textarea').value).toBe('');
  view!.rerender(<Toasts>{panel(q)}</Toasts>);
  expect(find<HTMLTextAreaElement>('textarea').value).toBe('Kan vi seie dette enklare?');
  press('Legg til kommentar');
  await settle();
  expect(find<HTMLTextAreaElement>('textarea').value).toBe('');
  view!.close();
  await show(panel(q));
  expect(find<HTMLTextAreaElement>('textarea').value).toBe('');
});

it('a comment on its way when another question is chosen is no draft when it has come', async () => {
  const { content } = editorFixture();
  const q = content.questions[0]!;
  const panel = (id: string) => (
    <Meir key={id} versionId="version" hash="h" content={content} q={{ ...q, id }} />
  );
  const go = (id: string) => view!.rerender(<Toasts>{panel(id)}</Toasts>);
  const text = () => find<HTMLTextAreaElement>('textarea').value;
  const answers: (() => void)[] = [];
  const answer = async () => {
    act(() => answers.shift()!());
    await settle();
  };
  const reach = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      init?.method
        ? new Promise<Response>((done) => answers.push(() => done(Response.json({ id: 'k' }))))
        : reach(url, init),
    ),
  );
  await show(panel('R'));
  // Left before the answer.
  write('textarea', 'Om rolla');
  press('Legg til kommentar');
  go('Q9');
  expect(hasUnsavedDrafts()).toBe(true);
  await answer();
  expect(hasUnsavedDrafts()).toBe(false);
  go('R');
  expect(text()).toBe('');
  // Left and back before the answer: the box here empties too.
  write('textarea', 'Om rolla, igjen');
  press('Legg til kommentar');
  go('Q9');
  go('R');
  expect(text()).toBe('Om rolla, igjen');
  // It is on its way already, so it is not sent once more.
  expect(button(view!.div, 'Legg til kommentar').disabled).toBe(true);
  await answer();
  expect(text()).toBe('');
  // Written on meanwhile: the rest is not thrown away.
  write('textarea', 'Første');
  press('Legg til kommentar');
  write('textarea', 'Første, og meir');
  await answer();
  expect(text()).toBe('Første, og meir');
  expect(hasUnsavedDrafts()).toBe(true);
});

it('a comment the server did not get can be sent again, also after coming back to it', async () => {
  const { content } = editorFixture();
  const q = content.questions[0]!;
  const panel = (id: string) => (
    <Meir key={id} versionId="version" hash="h" content={content} q={{ ...q, id }} />
  );
  let answer!: () => void;
  const reach = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      init?.method
        ? new Promise<Response>(
            (done) => (answer = () => done(new Response('{}', { status: 500 }))),
          )
        : reach(url, init),
    ),
  );
  await show(panel('R'));
  write('textarea', 'Om rolla');
  press('Legg til kommentar');
  view!.rerender(<Toasts>{panel('Q9')}</Toasts>);
  view!.rerender(<Toasts>{panel('R')}</Toasts>);
  const send = () => button(view!.div, 'Legg til kommentar');
  expect(send().disabled).toBe(true);
  act(answer);
  await settle();
  expect([find<HTMLTextAreaElement>('textarea').value, send().disabled]).toEqual([
    'Om rolla',
    false,
  ]);
});
