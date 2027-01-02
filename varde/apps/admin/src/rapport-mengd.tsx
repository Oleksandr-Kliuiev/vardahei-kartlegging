// The second row over the report (2.43): what can be done with the block the cursor is in. A finding has its level and
// when here, a table its rows, a picture its width; everything can be moved and deleted. It is always there, so nothing
// jumps when the cursor goes from one to another, and it says whether the text is saved.
import { useState } from 'react';
import type { Editor } from '@tiptap/core';
import { BlokkEigne, harEigne } from './blokk-eigne.js';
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
  grafen: 'Graf',
  kolonnane: 'Kolonnar',
  framsida: 'Framside',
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

/** What there is to choose about a block of this kind; else about the finding. */
function Spesielt({
  editor,
  val,
  back,
  onGraf,
}: {
  editor: Editor;
  val: ArkVal;
  back: boolean;
  onGraf: () => void;
}) {
  if (harEigne(editor)) return <BlokkEigne editor={editor} onGraf={onGraf} />;
  const item = val.items.find((i) => i.id === punktNo(editor.state));
  return item ? <PunktVal key={item.id} item={item} val={val} back={back} /> : null;
}

export function Mengd({
  editor,
  own,
  onReset,
  val,
  state,
  onGraf,
}: {
  editor: Editor;
  /** The blocks that say something else than Varde would. */
  own: readonly string[];
  onReset: (keys: string[]) => void;
  val: ArkVal;
  state: SaveState;
  onGraf: () => void;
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
      <Spesielt editor={editor} val={val} back={!!back} onGraf={onGraf} />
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
