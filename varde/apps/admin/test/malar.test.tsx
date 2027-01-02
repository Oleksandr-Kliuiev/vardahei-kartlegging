// The library of templates (2.46): what there is, a copy of one, one that is deleted and comes back, and the window where
// one is chosen for a client, with what the client has nothing of said in words.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { type DocNode, walk } from '@varde/schema/report-doc';
import * as clientApi from '../src/api.js';
import { EKSEMPEL } from '../src/mal-eksempel.js';
import { MalLagre } from '../src/mal-lagre.js';
import { MalVeljar } from '../src/mal-veljar.js';
import { kopiNamn, MalarPage } from '../src/malar-page.js';
import * as nav from '../src/nav.js';
import { Toasts } from '../src/shell.js';
import { manglarTekst } from '../src/studio-models.js';
import { button, mount, settle } from './support.js';

const flett = (kva: string): DocNode => ({ type: 'flett', attrs: { kva } });
const graf = (kjelde: string): DocNode => ({ type: 'graf', attrs: { kjelde } });
const lys = (...content: DocNode[]): DocNode => ({ type: 'lysbilete', content });
const mal = (id: string, kind: string, name: string, doc: DocNode[], standard = true) => ({
  ...{ id, kind, name, about: `Om ${name}`, standard, doc: { type: 'doc', content: doc } },
  updated_by: standard ? null : 'Asbjørn',
  updated_at: standard ? null : '2027-01-02T10:00:00.000Z',
});
const templates = [
  mal('u1', 'rapport', 'Hotell', [flett('hovud'), flett('tiltak'), flett('fot')], false),
  mal('standard', 'rapport', 'Standardrapport', [flett('hovud'), flett('funn')]),
  mal('statusmote', 'presentasjon', 'Statusmøte', [lys(flett('tal')), lys(graf('utvikling'))]),
];
let sent: [string, string, unknown][];
const answer = (path: string) => {
  if (path.endsWith('/report-templates')) return { templates };
  // A client with no earlier round: nothing to draw a line of.
  const grafar = { ...EKSEMPEL.grafar };
  delete grafar.utvikling;
  if (path.endsWith('/material')) return { ...EKSEMPEL, grafar };
  throw new Error(path);
};
beforeEach(() => {
  sent = [];
  vi.spyOn(clientApi, 'api').mockImplementation((path) => Promise.resolve(answer(path) as never));
  vi.spyOn(clientApi, 'mutate').mockImplementation((path, method = 'POST', body) => {
    sent.push([path, method, body]);
    return Promise.resolve({ ...templates[0]!, id: 'ny', name: 'Ny' });
  });
});
afterEach(() => vi.restoreAllMocks());

describe('«Rapportmalar»', () => {
  it('shows each template as it looks, and makes a copy of one that came with Varde', async () => {
    const go = vi.spyOn(nav, 'goTo').mockImplementation(() => undefined);
    const page = mount(
      <Toasts>
        <MalarPage />
      </Toasts>,
      true,
    );
    await settle();
    const cards = [...page.div.querySelectorAll('.mal-kort')];
    expect(cards.map((c) => c.querySelector('.mal-om h3')!.textContent)).toEqual([
      'Hotell',
      'Standardrapport',
      'Statusmøte',
    ]);
    expect(cards[1]!.querySelector('.kr-ark')!.textContent).toContain('IT-status for Fjordbruk AS');
    expect(cards[2]!.querySelector('.ls')!.textContent).toContain('Bør rettast');
    // One of Varde's own is copied, never changed.
    expect(cards[1]!.textContent).not.toContain('Endre');
    act(() => cards[1]!.querySelector<HTMLButtonElement>('[aria-label^="Lag kopi"]')!.click());
    await settle();
    expect(sent[0]).toMatchObject([
      '/api/admin/report-templates',
      'POST',
      { kind: 'rapport', name: 'Standardrapport (kopi)', doc: templates[1]!.doc },
    ]);
    expect(go).toHaveBeenCalledWith('/admin/surveys/malar/ny');
    page.close();
  });
  it('deletes one of our own when asked twice, and puts it back with «Angre»', async () => {
    const page = mount(
      <Toasts>
        <MalarPage />
      </Toasts>,
      true,
    );
    await settle();
    act(() => page.div.querySelector<HTMLButtonElement>('[aria-label="Slett: Hotell"]')!.click());
    expect(sent).toEqual([]);
    act(() => button(page.div, 'Slett').click());
    await settle();
    expect(sent[0]![0]).toBe('/api/admin/report-templates/u1?version=2027-01-02T10%3A00%3A00.000Z');
    act(() => button(document.body, 'Angre').click());
    await settle();
    expect(sent[1]).toMatchObject(['/api/admin/report-templates', 'POST', { name: 'Hotell' }]);
    page.close();
  });
  it('gives a copy a name nobody has', () => {
    expect(kopiNamn('A', [])).toBe('A (kopi)');
    expect(kopiNamn('A (kopi)', ['A (kopi)', 'A (kopi 2)'])).toBe('A (kopi 3)');
  });
});

describe('a template for a client', () => {
  it('is used as it was shown, and what is missing is said', async () => {
    const use = vi.fn<(doc: DocNode) => void>();
    const page = mount(
      <MalVeljar
        client="k1"
        kind="presentasjon"
        title="Ny presentasjon"
        action="Lag"
        onUse={use}
        onClose={() => undefined}
      />,
      true,
    );
    await settle();
    expect(page.div.querySelectorAll('.mv-flate .ls')).toHaveLength(1);
    expect(page.div.textContent).toContain('Varde har ikkje data til utviklinga over tid enno');
    act(() => button(page.div, 'Lag').click());
    const made = use.mock.calls[0]![0];
    expect(made.content).toHaveLength(1);
    expect(made.content![0]!.attrs!['key']).toMatch(/^s\//);
    expect([...walk(made)].some((n) => n.type === 'flett')).toBe(false);
    page.close();
  });
  it('says what is missing as a sentence', () => {
    expect(manglarTekst([])).toBe('');
    expect(manglarTekst(['graf:tema', 'bra', 'endring'])).toBe(
      'Varde har ikkje data til svara tema for tema, det som fungerer bra og endringane sidan førre rapport enno, så det er ikkje med.',
    );
  });
  it('is made of a report without the client in it, and shows the words that go along', async () => {
    const done = vi.fn();
    const doc: DocNode = {
      type: 'doc',
      content: [
        ...EKSEMPEL.rapport.tiltak!,
        {
          type: 'paragraph',
          attrs: { key: 'e/1' },
          content: [{ type: 'text', text: 'Hei Fjordbruk AS, takk for sist.' }],
        },
      ],
    };
    const page = mount(
      <MalLagre
        doc={doc}
        kind="rapport"
        name="Fjordbruk AS"
        onDone={done}
        onClose={() => undefined}
      />,
      true,
    );
    expect(page.div.querySelector('.ml-tekst li')!.textContent).toBe(
      'Hei {{kunde}}, takk for sist.',
    );
    const save = button(page.div, 'Lagre malen');
    expect(save.disabled).toBe(true);
    act(() => {
      const field = page.div.querySelector<HTMLInputElement>('#ml-namn')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        field,
        ' Takk ',
      );
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => save.click());
    await settle();
    expect(sent[0]![2]).toMatchObject({ kind: 'rapport', name: 'Takk' });
    expect(JSON.stringify(sent[0]![2])).not.toContain('Fjordbruk');
    expect(done).toHaveBeenCalledOnce();
    page.close();
  });
});
