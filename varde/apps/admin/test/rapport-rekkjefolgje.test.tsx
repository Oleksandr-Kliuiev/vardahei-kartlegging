// The order of the measures in the report (2.42): only equals change places, and the server gets the whole order.
import { afterEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import * as clientApi from '../src/api.js';
import type { Shown } from '../src/rapport-models.js';
import { Rekkjefolgje } from '../src/rapport-rekkjefolgje.js';
import { mount, settle } from './support.js';

const h = (id: string, due: Shown['due'], level: Shown['level']) =>
  ({ id, due, level, title: `Funn ${id}`, title_default: '' }) as Shown;
let view: ReturnType<typeof mount> | undefined;
afterEach(() => {
  view?.close();
  vi.restoreAllMocks();
});

it('lists as the sheet does, and lets only what is as urgent and as serious change places', async () => {
  const put = vi.spyOn(clientApi, 'mutate').mockResolvedValue({});
  const done = vi.fn(() => Promise.resolve());
  const items = [h('c', 'tre', 'bor'), h('a', 'no', 'kritisk'), h('b', 'no', 'kritisk')];
  view = mount(
    <Rekkjefolgje client="k1" items={items} busy={false} onDone={done} onError={() => {}} />,
  );
  const names = () => [...view!.div.querySelectorAll('li > span')].map((s) => s.textContent);
  expect(names()).toEqual([
    'Funn aSå snart som mogleg',
    'Funn bSå snart som mogleg',
    'Funn cInnan tre månader',
  ]);
  const open = [...view.div.querySelectorAll('button')].filter((b) => !b.disabled);
  expect(open.map((b) => b.getAttribute('aria-label'))).toEqual([
    'Flytt ned: Funn a',
    'Flytt opp: Funn b',
  ]);
  act(() => open[1]!.click());
  await settle();
  expect(put).toHaveBeenCalledWith('/api/admin/clients/k1/report/order', 'PUT', {
    items: ['b', 'a', 'c'],
  });
  expect(done).toHaveBeenCalledOnce();
});

it('one measure has no order to choose', () => {
  view = mount(
    <Rekkjefolgje
      client="k1"
      items={[h('a', 'no', 'kritisk')]}
      busy={false}
      onDone={() => Promise.resolve()}
      onError={() => {}}
    />,
  );
  expect(view.div.textContent).toBe('');
});
