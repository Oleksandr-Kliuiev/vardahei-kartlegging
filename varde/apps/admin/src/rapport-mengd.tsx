// The second row over the report (2.43): what can be done with the block the cursor is in. A finding has its level and
// when here, a table its rows, a picture its width; everything can be moved and deleted. It is always there, so nothing
// jumps when the cursor goes from one to another, and it says whether the text is saved.
import { useState } from 'react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { Icon, type IconName } from './icons.js';
import { NIVA_REKKJE } from './innsikt-models.js';
import { Nedtrekk } from './nedtrekk.js';
import {
  type Blokk,
  blokkNo,
  flyttSteg,
  namn,
  punktNo,
  slepp,
  slett,
  slettOrd,
  vald,
} from './rapport-blokk.js';
import { OmradeVal } from './omrade-val.js';
import type { Key, RapportLagring, SaveState } from './rapport-lagring.js';
import { DUES, NAAR, type ReportItem, sortAreas } from './rapport-models.js';
import { FARGAR } from './rapport-skjema.js';
import { useSprak } from './sprak-val.js';
import { ALT } from './tast.js';

/** What the page knows of the findings on the sheet. */
export interface ArkVal {
  items: readonly ReportItem[];
  store: RapportLagring;
  /** Everything there is to choose about a finding, in the panel. */
  onMeir: (item: string) => void;
  /** The finding as Varde writes it. */
  onOriginal: (item: string) => void;
  /** A field of a finding, as a step «Angre» takes back. */
  onChoose: (key: Key, value: string | null) => void;
  onTiltak: (item: string, text: string) => void;
}
export const OPPHAV = 'Hent opphavleg tekst';
/** How to have the text of a block as Varde writes it; null when it says that already, or Varde has no words for it. */
export function opphav(
  editor: Editor,
  b: Blokk,
  own: readonly string[],
  val: ArkVal,
  onReset: (keys: string[]) => void,
): (() => void) | null {
  const item = val.items.find((i) => i.id === b.node.attrs['item']);
  const words = item && item.kind !== 'document' && item.kind !== 'manual';
  if (words && (item.from === 'eige' || item.title !== item.title_default))
    return () => val.onOriginal(item.id);
  const keys: string[] = [];
  for (let i = b.first; i <= b.last; i++) keys.push(String(editor.state.doc.child(i).attrs['key']));
  const mine = keys.filter((k) => own.includes(k));
  return mine.length ? () => onReset(mine) : null;
}
type Work = (c: ChainedCommands) => ChainedCommands;

/** «Lagra» while all is well; what is wrong stands under the tools (kunde-rapport.tsx). */
export function Lagra({ state }: { state: SaveState }) {
  return (
    <span className={`vt-lagra ${state.kind}`}>
      {state.kind === 'saved' && <Icon name="hake" small />}
      {state.kind === 'saved' ? (
        <span>Lagra</span>
      ) : state.kind === 'saving' ? (
        <>
          <span>Lagrar</span> …
        </>
      ) : (
        'Ikkje lagra'
      )}
    </span>
  );
}

const TITTEL: Record<string, string> = {
  funnet: 'Funn',
  tiltaket: 'Tiltak',
  tabellen: 'Tabell',
  biletet: 'Bilete',
  boksen: 'Tekstboks',
  talboksane: 'Talboks',
  lista: 'Liste',
  'heile delen': 'Heile delen',
};

function PunktVal({ item, val, back }: { item: ReportItem; val: ArkVal; back: boolean }) {
  const s = useSprak();
  const { store } = val;
  const key = (f: string) => `i:${item.id}:${f}`;
  const level = (store.value(key('level')) ?? item.level) as string;
  const due = (store.value(key('due')) ?? item.due ?? '') as string;
  const [tiltak, setTiltak] = useState('');
  return (
    <>
      <select
        id="vt-niva"
        className="vt-val"
        aria-label="Nivå"
        title="Nivå"
        value={level}
        onChange={(e) => val.onChoose(key('level'), e.target.value)}
      >
        {NIVA_REKKJE.map((n) => (
          <option key={n} value={n}>
            {s.ord(n)}
          </option>
        ))}
      </select>
      {level !== 'ok' && !item.action.trim() && (
        <Nedtrekk
          label="Legg til tiltak"
          className="btn sm"
          knapp={
            <>
              <Icon name="pluss" small />
              Tiltak
            </>
          }
          onOpen={() => setTiltak('')}
        >
          {(close) => (
            <form
              className="vt-lenkje"
              onSubmit={(e) => {
                e.preventDefault();
                if (tiltak.trim()) val.onTiltak(item.id, tiltak.trim());
                close();
              }}
            >
              <label htmlFor="vt-tiltak">Kva bør gjerast?</label>
              <input
                id="vt-tiltak"
                type="text"
                maxLength={300}
                autoFocus
                value={tiltak}
                onChange={(e) => setTiltak(e.target.value)}
              />
              <span className="vt-lenkje-knappar">
                <button className="btn sm primary">Legg til</button>
              </span>
            </form>
          )}
        </Nedtrekk>
      )}
      {level !== 'ok' && !!item.action.trim() && (
        <>
          <select
            id="vt-naar"
            className="vt-val"
            aria-label="Når"
            title="Når"
            value={due}
            onChange={(e) => val.onChoose(key('due'), e.target.value || null)}
          >
            <option value="">Utan frist</option>
            {DUES.map((d) => (
              <option key={d} value={d}>
                {NAAR[d]}
              </option>
            ))}
          </select>
        </>
      )}
      {item.kind === 'manual' ? (
        <OmradeVal
          label="Område"
          value={(store.value(key('area')) ?? item.area) as string}
          known={sortAreas(val.items.map((i) => i.area))}
          onChange={(area) => val.onChoose(key('area'), area)}
        />
      ) : (
        !back && (
          <button type="button" className="btn sm vt-fleire" onClick={() => val.onMeir(item.id)}>
            Fleire val
          </button>
        )
      )}
    </>
  );
}

function Spesielt({ editor, val, back }: { editor: Editor; val: ArkVal; back: boolean }) {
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
  const item = val.items.find((i) => i.id === punktNo(editor.state));
  return item ? <PunktVal key={item.id} item={item} val={val} back={back} /> : null;
}

export function Mengd({
  editor,
  own,
  onReset,
  val,
  state,
}: {
  editor: Editor;
  /** The blocks that say something else than Varde would. */
  own: readonly string[];
  onReset: (keys: string[]) => void;
  val: ArkVal;
  state: SaveState;
}) {
  const b = blokkNo(editor.state);
  if (!vald(editor.state) || !b)
    return (
      <div className="vt-rad to">
        {/* Before anybody has gone anywhere, and after something is deleted. */}
        <p className="vt-hint">Klikk i teksten for å endre han. Alt blir lagra av seg sjølv.</p>
        <Lagra state={state} />
      </div>
    );
  const what = namn(b);
  const act = (name: string, icon: IconName, tr: () => ReturnType<typeof flyttSteg>, keys = '') => (
    <button
      type="button"
      className="vt"
      aria-label={name}
      title={keys ? `${name} (${keys})` : name}
      disabled={!tr()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const next = tr();
        if (next) editor.view.dispatch(next);
        editor.view.focus();
      }}
    >
      <Icon name={icon} small />
    </button>
  );
  const back = opphav(editor, b, own, val, onReset);
  return (
    <div
      className={`vt-rad to${b.node.attrs['item'] ? ' er-punkt' : ''}`}
      role="group"
      aria-label={TITTEL[what] ?? 'Avsnitt'}
    >
      <b className="vt-namn">
        {TITTEL[what] ?? (b.node.type.name === 'heading' ? 'Overskrift' : 'Tekst')}
      </b>
      {/* The same three in the same place, whatever the cursor is in. */}
      <span className="vt-gruppe vt-blokk">
        {act(`Flytt ${what} opp`, 'oppover', () => flyttSteg(editor.state, b, -1), `${ALT}↑`)}
        {act(`Flytt ${what} ned`, 'nedover', () => flyttSteg(editor.state, b, 1), `${ALT}↓`)}
        {act(slettOrd(b), 'slett', () => slepp(slett(editor.state, b)))}
      </span>
      <Spesielt editor={editor} val={val} back={!!back} />
      {back && (
        <button
          type="button"
          className="btn sm vt-opphav"
          aria-label={OPPHAV}
          title={`${OPPHAV}, slik Varde skriv han`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={back}
        >
          <Icon name="oppdater" small />
          <span>{b.node.attrs['item'] ? 'Opphavleg tekst' : OPPHAV}</span>
        </button>
      )}
      <Lagra state={state} />
    </div>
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
