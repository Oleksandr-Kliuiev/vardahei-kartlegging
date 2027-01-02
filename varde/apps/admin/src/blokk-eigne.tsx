// What there is to choose about a block by its kind (2.43, 2.45): a chart, a picture, a table, a box, a front page. Beside
// the tools that move and delete it, over the report and over a presentation.
import type { ChainedCommands, Editor } from '@tiptap/core';
import { GRAF_BREIDD } from './graf-node.js';
import { Icon, type IconName } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import { FARGAR } from './rapport-skjema.js';

type Work = (c: ChainedCommands) => ChainedCommands;

const EIGNE = ['graf', 'bilete', 'table', 'talboks', 'boks', 'framside'] as const;
export const harEigne = (editor: Editor) => EIGNE.some((n) => editor.isActive(n));

export function BlokkEigne({ editor, onGraf }: { editor: Editor; onGraf: () => void }) {
  const on = (name: string) => editor.isActive(name);
  const run = (work: Work) => () => work(editor.chain().focus()).run();
  const text = (name: string, work: Work, icon?: IconName) => (
    <button
      key={name}
      type="button"
      className="btn sm"
      onMouseDown={(e) => e.preventDefault()}
      onClick={run(work)}
    >
      {icon && <Icon name={icon} small />}
      {name}
    </button>
  );
  const color = (name: 'boks' | 'talboks') => {
    const now = editor.getAttributes(name)['farge'] as string;
    return (
      <span className="palett-fargar" role="group" aria-label="Farge på boksen">
        {FARGAR.map(([k, word]) => (
          <button
            key={k}
            type="button"
            className="fargeprove marker"
            data-farge={k}
            aria-label={word}
            title={word}
            aria-pressed={now === k}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run((c) => c.updateAttributes(name, { farge: k }))}
          />
        ))}
      </span>
    );
  };
  if (on('graf')) return <GrafVal editor={editor} onGraf={onGraf} />;
  if (on('bilete')) return <BileteVal editor={editor} />;
  if (on('table'))
    return (
      <>
        {text('Rad', (c) => c.addRowAfter(), 'pluss')}
        {text('Kolonne', (c) => c.addColumnAfter(), 'pluss')}
        {text('Slett rad', (c) => c.deleteRow())}
        {text('Slett kolonne', (c) => c.deleteColumn())}
        <Nedtrekk label="Meir om tabellen" className="btn sm" knapp="Meir">
          {(close) =>
            (
              [
                ['Ny rad over', (c) => c.addRowBefore()],
                ['Ny kolonne til venstre', (c) => c.addColumnBefore()],
                ['Overskriftsrad av eller på', (c) => c.toggleHeaderRow()],
                ['Slå saman eller del celler', (c) => c.mergeOrSplit()],
              ] satisfies [string, Work][]
            ).map(([name, work]) => (
              <button
                key={name}
                type="button"
                className="btn"
                onClick={() => {
                  close();
                  run(work)();
                }}
              >
                {name}
              </button>
            ))
          }
        </Nedtrekk>
      </>
    );
  if (on('talboks'))
    return (
      <>
        {color('talboks')}
        {text('Ny boks', (c) => c.command(nyBoks), 'pluss')}
        {text('Slett éin', (c) => c.command(slettBoks))}
      </>
    );
  if (on('boks')) return color('boks');
  if (on('framside')) return <FramsideVal editor={editor} />;
  return null;
}

const GRAF_NAMN = { 50: 'Halv', 75: 'Stor', 100: 'Heil' } as const;
function GrafVal({ editor, onGraf }: { editor: Editor; onGraf: () => void }) {
  const { breidd } = editor.getAttributes('graf') as { breidd: number | null };
  return (
    <>
      <button type="button" className="btn sm" onClick={onGraf}>
        <Icon name="blyant" small />
        Endre grafen
      </button>
      <span className="seg" role="group" aria-label="Breidd på grafen">
        {GRAF_BREIDD.map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={(breidd ?? 100) === w}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.commands.updateAttributes('graf', { breidd: w })}
          >
            {GRAF_NAMN[w]}
          </button>
        ))}
      </span>
    </>
  );
}
const FRAMSIDE = [
  ['fjord', 'Fjord'],
  ['blaa', 'Blå'],
  ['kvit', 'Kvit'],
] as const;
function FramsideVal({ editor }: { editor: Editor }) {
  const now = editor.getAttributes('framside')['bakgrunn'] as string;
  return (
    <span className="seg" role="group" aria-label="Bakgrunn på framsida">
      {FRAMSIDE.map(([v, name]) => (
        <button
          key={v}
          type="button"
          aria-pressed={now === v}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.commands.updateAttributes('framside', { bakgrunn: v })}
        >
          {name}
        </button>
      ))}
    </span>
  );
}

type Command = Parameters<ChainedCommands['command']>[0];
const boksAt = ({ state }: { state: Editor['state'] }) => {
  const at = state.selection.$from;
  for (let d = at.depth; d > 0; d--)
    if (at.node(d).type.name === 'talboks')
      return { from: at.before(d), to: at.after(d), node: at.node(d), row: at.node(d - 1) };
  return null;
};
const nyBoks: Command = ({ state, tr, dispatch }) => {
  const b = boksAt({ state });
  if (!b || b.row.childCount >= 5) return false;
  if (dispatch) tr.insert(b.to, b.node.type.create({ farge: 'graa' }, b.node.content));
  return true;
};
const slettBoks: Command = ({ state, tr, dispatch }) => {
  const b = boksAt({ state });
  if (!b) return false;
  // The last one goes with the row it stands in.
  if (dispatch)
    tr.delete(b.row.childCount > 1 ? b.from : b.from - 1, b.row.childCount > 1 ? b.to : b.to + 1);
  return true;
};

const BREIDD = [
  [25, 'Liten'],
  [50, 'Halv'],
  [75, 'Stor'],
  [100, 'Heil'],
] as const;
function BileteVal({ editor }: { editor: Editor }) {
  const { breidd, alt } = editor.getAttributes('bilete') as { breidd: number; alt: string | null };
  const set = (attrs: object) => editor.commands.updateAttributes('bilete', attrs);
  return (
    <>
      <span className="seg" role="group" aria-label="Breidd på biletet">
        {BREIDD.map(([w, name]) => (
          <button
            key={w}
            type="button"
            aria-pressed={breidd === w}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => set({ breidd: w })}
          >
            {name}
          </button>
        ))}
      </span>
      <label className="vt-alt">
        Kva biletet viser
        <input
          type="text"
          maxLength={300}
          placeholder="For dei som ikkje ser det"
          value={alt ?? ''}
          onChange={(e) => set({ alt: e.target.value || null })}
        />
      </label>
    </>
  );
}
