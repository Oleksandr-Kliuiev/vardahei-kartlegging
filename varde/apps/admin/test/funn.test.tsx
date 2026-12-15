// 2.5: the Funn page with a mocked API: the preview gets only the fields that decide the outcome,
// after a pause; saving sends the version it was based on and never a version of its own.
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { FindingsPage } from '../src/funn-page.js';
import { Toasts } from '../src/shell.js';
import { button, mount, pending, settle } from './support.js';

const rule = {
  key: 'tryggleik.f12',
  version: 1,
  channel: 'aggregate',
  metric_key: 'tryggleik.f12.distribution',
  options: ['nei', 'usikker'],
  basis: 'tryggleik.f12.distribution',
  threshold: { medium: 0.15, high: 0.3 },
  min_count: 2,
  text: { nn: 'veit ikkje kor dei skal melde frå', en: 'do not know where to report' },
  action_text: { nn: 'Éi side på veggen.', en: 'One page on the wall.' },
  severity: 'risk',
  order: 0,
};
const detail = {
  key: rule.key,
  rule,
  choices: ['ja', 'delvis', 'nei', 'usikker'].map((id) => ({
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
  })),
  locked: false,
  countsAnswers: true,
  questions: [{ id: 'F12', label: 'Veit kor dei skal melde frå' }],
  placeholders: [],
  versions: [{ version: 1, created_at: '2026-10-16T08:00:00Z', changed: [] as string[], rule }],
};
const outcome = (share: number) => ({
  kind: 'finding',
  level: share >= 0.3 ? 'high' : 'medium',
  tal: `${Math.round(share * 12)} av 12`,
  share,
});
let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  vi.unstubAllGlobals();
});
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
function input(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('previews only outcome fields after a pause, and saves as the next version', async () => {
  const calls: { url: string; body?: unknown }[] = [];
  let current = detail;
  const fetcher = vi.fn((url: string, init?: RequestInit) => {
    const body =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    calls.push({ url, body });
    if (url.endsWith(`${rule.key}/versions`)) {
      const next = { ...(body!.rule as typeof rule), version: 2 };
      current = {
        ...detail,
        rule: next,
        versions: [
          {
            version: 2,
            created_at: '2026-10-16T09:00:00Z',
            changed: ['options', 'text'],
            rule: next,
          },
          ...detail.versions,
        ],
      };
    }
    const json = url.includes('/preview')
      ? {
          round: { id: 'r1', name: 'Syntetisk runde', status: 'open' },
          client: null,
          source: 'live',
          group_note: 'Alle svar er med, også frå éin person.',
          fixed_version: 1,
          audited: false,
          current: { version: 1, outcome: outcome(4 / 12) },
          draft: {
            outcome: outcome(
              ((body?.rule as { options: string[] }).options.length === 2 ? 4 : 6) / 12,
            ),
          },
        }
      : url.endsWith(`${rule.key}/versions`)
        ? { version: 2 }
        : url === '/api/admin/rounds'
          ? [
              {
                id: 'r1',
                name: 'Syntetisk runde',
                status: 'open',
                template_version_id: 'v',
                round_clients: [],
              },
            ]
          : url === '/api/admin/versions'
            ? [{ id: 'v', label: '2026-10-13', template: { key: 'tryggleik' } }]
            : url.startsWith('/api/admin/finding-rules?')
              ? [{ key: rule.key, version: 1, versions: 1, rule, questions: detail.questions }]
              : current;
    return Promise.resolve(new Response(JSON.stringify(json)));
  });
  vi.stubGlobal('fetch', fetcher);
  view = mount(
    <Toasts>
      <FindingsPage />
    </Toasts>,
    true,
  );
  await settle();
  await wait(450);
  const previews = () => calls.filter((c) => c.url.endsWith('/preview'));
  expect(previews()).toHaveLength(1);
  expect(previews()[0]!.body).toEqual({
    round: 'r1',
    client: 'alle',
    rule: { options: ['nei', 'usikker'], threshold: { medium: 0.15, high: 0.3 }, min_count: 2 },
  });
  expect(view.div.textContent).toContain('4 av 12 (33\u00a0%)');
  // The reader sees the level in the words of the results (Eitt språk); the fields keep high/medium.
  expect([...view.div.querySelectorAll('.utfall .vmerke')].map((m) => m.textContent)).toEqual([
    'Må følgjast opp',
  ]);
  expect(view.div.textContent).toContain('Høg frå');
  // Text edits change nothing in the outcome: no new read.
  input(
    view.div.querySelector<HTMLTextAreaElement>('textarea[aria-label="Funnet, nynorsk"]')!,
    'Ny tekst',
  );
  await wait(450);
  expect(previews()).toHaveLength(1);
  // One more answer that counts: one debounced read with the new options.
  act(() => {
    view!.div.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:checked)')!.click();
  });
  await wait(450);
  await settle();
  expect(previews()).toHaveLength(2);
  expect(view.div.textContent).toContain('Med endringa');
  expect(view.div.textContent).toContain('6 av 12 (50\u00a0%)');
  act(() => button(view!.div, 'Lagre som versjon 2').click());
  await settle();
  await wait(450);
  await settle();
  const saved = calls.find((c) => c.url.endsWith(`${rule.key}/versions`))!;
  expect(saved.body).toMatchObject({ base_version: 1, rule: { text: { nn: 'Ny tekst' } } });
  expect((saved.body as { rule: object }).rule).not.toHaveProperty('version');
  expect(view.div.textContent).toContain('Lagra som versjon 2.');
  // The saved version becomes the base; the preview reads once more, under the new version.
  expect(view.div.querySelector('.merkelappar')!.textContent).toBe('Versjon 2');
  expect(previews()).toHaveLength(3);
  expect(button(view.div, 'Lagre som versjon 3').disabled).toBe(true);
});

async function editor(options: { rejectSave?: boolean; failSecond?: boolean } = {}) {
  const post = pending(),
    second = pending();
  let latest = detail;
  const saves: { base_version: number; rule: typeof rule }[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/admin/rounds')
      return json(
        ['r1', 'r2'].map((id) => ({
          id,
          name: id,
          status: 'open',
          template_version_id: 'v',
          round_clients: ['a', 'b'].map((client_id) => ({
            client_id,
            client: { name: client_id },
          })),
        })),
      );
    if (path === '/api/admin/versions') return json([{ id: 'v', template: { key: 'tryggleik' } }]);
    if (path.startsWith('/api/admin/finding-rules?'))
      return json([
        {
          key: rule.key,
          version: latest.rule.version,
          versions: latest.rule.version,
          rule: latest.rule,
          questions: detail.questions,
        },
      ]);
    if (path.endsWith('/' + rule.key)) return json(latest);
    if (path.endsWith('/' + rule.key + '/versions')) {
      const request = JSON.parse(init?.body as string) as {
        base_version: number;
        rule: typeof rule;
      };
      saves.push(request);
      await post.wait;
      if (options.rejectSave) return json({ message: 'Nyare versjon' }, 409);
      latest = { ...detail, rule: { ...request.rule, version: latest.rule.version + 1 } };
      return json({ version: latest.rule.version });
    }
    if (path.endsWith('/preview')) {
      const { client, round } = JSON.parse(init?.body as string) as {
        client: string;
        round: string;
      };
      if (client === 'b' || round === 'r2') {
        await second.wait;
        if (options.failSecond) return json({ message: 'Feil ved henting' }, 500);
      }
      const o = outcome((client === 'a' ? 5 : client === 'b' ? 2 : round === 'r2' ? 3 : 4) / 12);
      return json({
        round: { id: round, name: round, status: 'open' },
        client: client === 'alle' ? null : client,
        source: 'live',
        group_note: 'Alle svar er med, også frå éin person.',
        fixed_version: 1,
        audited: false,
        current: { version: latest.rule.version, outcome: o },
        draft: { outcome: o },
      });
    }
    return json([]);
  });
  view = mount(
    <Toasts>
      <FindingsPage />
    </Toasts>,
    true,
  );
  const div = view.div;
  const text = () =>
    div.querySelector<HTMLTextAreaElement>('textarea[aria-label="Funnet, nynorsk"]')!;
  const select = (index: number, value: string) =>
    act(() => {
      const field = div.querySelectorAll<HTMLSelectElement>('.forhand-val select')[index]!;
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  await settle();
  await settle();
  await settle();
  expect(div.querySelector('.samanlikning')?.textContent).toContain('4 av 12');
  return { div, text, select, post, second, saves };
}

it('saves only the submitted text, keeping later edits based on the acknowledged version', async () => {
  const { div, text, post, saves } = await editor();
  input(text(), 'Første utgåve');
  act(() => button(div, 'Lagre som versjon 2').click());
  await settle();
  input(text(), 'Vidare arbeid');
  post.release();
  await settle();
  await settle();
  expect(text().value).toBe('Vidare arbeid');
  expect(div.querySelector('.merkelappar')!.textContent).toBe('Versjon 2Ikkje lagra');
  act(() => button(div, 'Lagre som versjon 3').click());
  await settle();
  await settle();
  expect(saves.map((s) => [s.base_version, s.rule.text.nn])).toEqual([
    [1, 'Første utgåve'],
    [2, 'Vidare arbeid'],
  ]);
  expect(div.querySelector('.merkelappar')!.textContent).toBe('Versjon 3');
});

it('a version conflict never discards text, including on cancelling the reload', async () => {
  const { div, text, post } = await editor({ rejectSave: true });
  input(text(), 'Første utgåve');
  act(() => button(div, 'Lagre som versjon 2').click());
  input(text(), 'Vidare arbeid');
  post.release();
  await settle();
  const ask = vi.fn(() => false);
  vi.stubGlobal('confirm', ask);
  act(() => button(div, 'Hent nyaste versjon').click());
  expect(ask).toHaveBeenCalledTimes(1);
  expect(text().value).toBe('Vidare arbeid');
  expect(div.textContent).toContain('Ikkje lagra');
});

it.each(['client', 'round', 'failure'])(
  'hides earlier figures and scale across a change of %s',
  async (kind) => {
    const { div, select, second } = await editor({ failSecond: kind === 'failure' });
    select(1, 'a');
    await settle();
    expect(div.querySelector('.samanlikning')?.textContent).toContain('5 av 12');
    if (kind === 'round') select(0, 'r2');
    else select(1, 'b');
    await settle();
    expect(div.querySelector('.samanlikning')).toBeNull();
    expect(div.textContent).toContain('Hentar tal');
    second.release();
    await settle();
    await settle();
    if (kind === 'failure') {
      expect(div.textContent).toContain('Feil ved henting');
      expect(div.querySelector('.samanlikning')).toBeNull();
    } else
      expect(div.querySelector('.samanlikning')?.textContent).toContain(
        kind === 'client' ? '2 av 12' : '3 av 12',
      );
  },
);
