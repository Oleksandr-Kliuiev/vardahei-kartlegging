// The surveys as the server has them, with its rules, for tests where somebody else works on the same survey:
// one open draft, no save over another one, a trash, and approvals that go with the text they were given for.
import { act, useEffect, useState } from 'react';
import { vi } from 'vitest';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { drafts } from '../src/draft-session.js';
import { Toasts } from '../src/shell.js';
import type { EditorVersion } from '../src/survey-models.js';
import { SurveysPage } from '../src/surveys-page.js';
import { VerkstadPage } from '../src/verkstad-page.js';
import { mount, settle } from './support.js';
import { $, shown, versions } from './verkstad-support.js';

/** `gone`: in the trash. */
export type Version = EditorVersion & { gone?: boolean };
const no = (status: number, message: string) => Response.json({ message }, { status });
/** As on the server, the hash goes by the content alone: a copy of a version has the hash of that version. */
export const hashOf = (content: object) => {
  let n = 0;
  for (const c of JSON.stringify(content)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n.toString(16).padStart(64, '0');
};

export function server() {
  const store: Record<string, Version> = { ...versions() };
  for (const v of Object.values(store)) v.content_hash = hashOf(v.content);
  const asked: string[] = [];
  const waits: [RegExp, Promise<void>][] = [];
  const refused: [RegExp, number, boolean, number][] = [];
  const live = () => Object.values(store).filter((v) => !v.gone);
  const draft = () =>
    live().find((v) => v.status === 'draft' && v.template_id === store['base']?.template_id);
  /** A draft in the trash keeps its number. */
  const free = () => Math.max(...Object.values(store).map((v) => v.version_no)) + 1;
  /** The next draft: somebody else starts it, or the person does. */
  const next = (from = 'version') => {
    const version_no = free();
    const name = `v${version_no}`;
    const copy = structuredClone(store[from]!);
    return (store[name] = { ...copy, id: name, label: name, version_no, status: 'draft' });
  };
  const write = (v: Version, content: TemplateContent) =>
    Object.assign(v, { content, content_hash: hashOf(content), translation_acceptance: {} });
  /** A new survey with one question of its own, as «Nytt skjema» makes it. */
  const make = (title: string) => {
    const made = structuredClone(store['base'] ?? versions()['base']!);
    const content = {
      ...made.content,
      key: 'nytt-skjema',
      questions: [made.content.questions[1]!],
    };
    content.intro = { ...content.intro, title: { nn: title, en: '' } };
    const about = { id: 'nytt', template_id: 'nytt-skjema', status: 'draft', version_no: 1 };
    return (store['nytt'] = write(Object.assign(made, about), content));
  };
  const list = () =>
    [...new Set(live().map((v) => v.template_id))].map((id) => {
      const own = live().filter((v) => v.template_id === id);
      const open = own.find((v) => v.status === 'draft');
      return {
        id,
        key: own[0]!.content.key,
        audience: own[0]!.content.audience,
        title: own[0]!.content.intro.title.nn,
        draft: open ? { id: open.id, version_no: open.version_no, left: 0 } : null,
        next_version_no: free(),
        versions: own,
      };
    });
  const answer = (method: string, url: string, body: Record<string, unknown>) => {
    if (url === '/api/admin/surveys')
      return Response.json(method === 'POST' ? make(body['title'] as string) : list());
    if (url === '/api/admin/surveys/trash')
      return Response.json(
        Object.values(store)
          .filter((v) => v.gone)
          .map((v) => ({
            id: v.id,
            template_id: v.template_id,
            title: 'Sletta',
            can_restore: true,
          })),
      );
    if (url.endsWith('/validate')) return Response.json({ issues: [] });
    if (url.endsWith('/comments')) return Response.json([]);
    if (url.endsWith('/drafts')) {
      const from = store[body['copy_from'] as string];
      if (!from || from.gone) return no(404, 'Skjemaet finst ikkje.');
      return draft()
        ? no(409, `Det finst alt eit utkast (v${draft()!.version_no}). Opne det i staden.`)
        : Response.json(next(from.id));
    }
    const [, id = '', action] = /versions\/([^/]+)(?:\/(accept|publish))?$/.exec(url) ?? [];
    const v = store[id];
    if (!v || v.gone) return no(404, 'Versjonen finst ikkje.');
    if (method === 'GET') return Response.json(v);
    if (v.status !== 'draft') return no(409, 'Publiserte versjonar kan ikkje endrast.');
    if (v.content_hash !== body['content_hash']) return no(409, 'Ein annan har endra utkastet.');
    if (action === 'accept') {
      const at = { at: '2026-12-15T10:00:00.000Z', by: 'Kari' };
      const lang = body['lang'] as string;
      v.translation_acceptance = { ...v.translation_acceptance, [lang]: at };
      return Response.json(v);
    }
    if (action === 'publish') {
      Object.assign(v, { status: 'published', published_at: '2026-12-15T10:00:00.000Z' });
      return Response.json(v);
    }
    if (method === 'DELETE') {
      v.gone = true;
      const left = live().some((x) => x.template_id === v.template_id);
      return Response.json({ survey_removed: !left });
    }
    return Response.json(write(v, body['content'] as TemplateContent));
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const line = `${init?.method ?? 'GET'} ${url}`;
      asked.push(line);
      const body = JSON.parse((init?.body as string) ?? '{}') as Record<string, unknown>;
      for (const [which, wait] of waits)
        if (which.test(line))
          await Promise.race([
            wait,
            new Promise((_, stop) => {
              const cut = () => stop(new DOMException('Aborted', 'AbortError'));
              init?.signal?.addEventListener('abort', cut);
            }),
          ]);
      const turn = refused.find(([which]) => which.test(line));
      if (turn && --turn[3] <= 0) refused.splice(refused.indexOf(turn), 1);
      if (turn?.[2]) answer(init?.method ?? 'GET', url, body);
      if (turn && !turn[1]) throw new TypeError('Failed to fetch');
      return turn ? no(turn[1], 'Nei.') : answer(init?.method ?? 'GET', url, body);
    }),
  );
  store['version']!.status = 'published';
  return {
    store,
    next,
    write,
    asked,
    /** How many drafts the person has asked for. */
    made: () => asked.filter((line) => line === 'POST /api/admin/surveys/template/drafts').length,
    count: (which: RegExp) => asked.filter((line) => which.test(line)).length,
    /** What matches gets this status, 0 for no answer at all. `done`: the server did the work all the same.
     * The returned function ends it, as do `times` such requests. */
    refuse: (which: RegExp, status: number, done = false, times = Infinity) => {
      const rule: [RegExp, number, boolean, number] = [which, status, done, times];
      refused.push(rule);
      return () => void (refused.includes(rule) && refused.splice(refused.indexOf(rule), 1));
    },
    /** Answers to what matches wait for the returned function. */
    hold: (which: RegExp) => {
      let open!: () => void;
      const rule: [RegExp, Promise<void>] = [which, new Promise<void>((done) => (open = done))];
      waits.push(rule);
      return () => {
        waits.splice(waits.indexOf(rule), 1);
        open();
      };
    },
  };
}
export type Server = ReturnType<typeof server>;

export const slot = (id: string) => `varde:verkstad:${id}`;
/** What the tab keeps for this version: the text of the question R, newest first. */
export const kept = (id: string) =>
  (JSON.parse(drafts.getItem(slot(id)) ?? '[]') as Pick<EditorVersion, 'content'>[]).map(
    (b) => b.content.questions.find((q) => q.id === 'R')!.texts.text.nn,
  );
/** The text of the question R in this version, as the server has it. */
export const roleOf = ({ store }: Server, id: string) =>
  store[id]!.content.questions.find((q) => q.id === 'R')!.texts.text.nn;
/** This version with another text in R. */
export function withRole({ store }: Server, id: string, text: string) {
  const content = structuredClone(store[id]!.content);
  content.questions.find((q) => q.id === 'R')!.texts.text.nn = text;
  return content;
}
/** Work of an earlier visit to `id` that the server did not get. */
export function earlier(api: Server, id: string, text: string, at = '10:05') {
  const { content_hash, template_id } = api.store[id]!;
  const work = { content: withRole(api, id, text), at: `2026-12-14T${at}:00.000Z` };
  drafts.setItem(slot(id), JSON.stringify([{ ...work, hash: content_hash, survey: template_id }]));
}

/** The workshop and the library follow the address, as they do in Varde. */
export function Site() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const moved = () => setPath(window.location.pathname);
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  const id = /^\/admin\/surveys\/(.+)$/.exec(path)?.[1];
  return id ? <VerkstadPage key={id} id={id} /> : <SurveysPage />;
}
export const ready = async () => {
  await settle();
  await settle();
};
export async function visit(id: string) {
  window.history.replaceState(null, '', `/admin/surveys/${id}`);
  const page = (
    <Toasts>
      <Site />
    </Toasts>
  );
  shown.view = mount(page, true);
  await ready();
  return shown.view.div;
}
export async function go(to: string) {
  act(() => {
    window.history.pushState(null, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await ready();
}
export const at = () => window.location.pathname.replace('/admin/surveys', '');
export const offer = (div: HTMLElement) => div.querySelector('.vk-varsel')?.textContent ?? '';
export const trouble = (div: HTMLElement) =>
  div.querySelector('.vk-feilmelding')?.textContent ?? '';
export const toast = (div: HTMLElement) =>
  [...div.querySelectorAll('.toast')].map((t) => t.textContent).join(' ');
/** The panel «Gjer klar til publisering». */
export const panel = (div: HTMLElement) =>
  act(() =>
    [...div.querySelectorAll('button')]
      .find((b) => b.textContent.startsWith('Gjer klar til publisering'))!
      .click(),
  );
export const inPanel = (div: HTMLElement) => $(div, '.vk-skuff [role="alert"]')?.textContent ?? '';
/** Does the browser ask before the tab is closed? */
export const closing = () => {
  const leaving = new Event('beforeunload', { cancelable: true });
  act(() => void window.dispatchEvent(leaving));
  return leaving.defaultPrevented;
};
