// The tools over the report (2.43): the row for text (tekst-verktoy.tsx), what can be put in, and under them what can be
// done with the block the cursor is in (rapport-mengd.tsx).
import type { ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { Icon, type IconName } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import {
  blokkNo,
  blokkVed,
  flyttSteg,
  kopier,
  namn,
  slepp,
  slett,
  slettOrd,
} from './rapport-blokk.js';
import { type ArkVal, Mengd, OPPHAV, opphav } from './rapport-mengd.js';
import { type Slag, SLAG } from './rapport-sett-inn.js';
import type { SaveState } from './rapport-lagring.js';
import { TekstVerktoy, useEditorState } from './tekst-verktoy.js';

export interface SettInn {
  onSlag: (slag: Slag) => void;
  onBilete: () => void;
  /** A chart is made in a window of its own. */
  onGraf: () => void;
  onPunkt: () => void;
  /** The chart the cursor is on is changed in the same window. */
  onEndreGraf: () => void;
}
/** The menu of what can be put in: the same one over the report and beside a block. */
export function SettInnVal({
  onSlag,
  onBilete,
  onGraf,
  onPunkt,
  close,
}: Omit<SettInn, 'onEndreGraf'> & { close: () => void }) {
  const val = (key: string, name: string, icon: IconName, run: () => void) => (
    <button
      key={key}
      type="button"
      className="btn"
      onClick={() => {
        close();
        run();
      }}
    >
      <Icon name={icon} small />
      {name}
    </button>
  );
  return (
    <div className="sett-inn">
      {val('punkt', 'Eige punkt med tiltak', 'flagg', onPunkt)}
      {val('graf', 'Graf', 'graf', onGraf)}
      {SLAG.map(([k, name, icon]) => val(k, name, icon, () => onSlag(k)))}
      {val('bilete', 'Bilete', 'bilete', onBilete)}
    </div>
  );
}

/** What is done with the block the cursor is in. */
export function BlokkVal({
  editor,
  index,
  own,
  val,
  onReset,
  close,
}: {
  editor: Editor;
  /** The block; without it, the one the cursor is in. */
  index?: number;
  own: readonly string[];
  val: ArkVal;
  onReset: (keys: string[]) => void;
  close: () => void;
}) {
  const b = index === undefined ? blokkNo(editor.state) : blokkVed(editor.state.doc, index);
  if (!b) return null;
  const back = opphav(editor, b, own, val, onReset);
  const [up, down] = [flyttSteg(editor.state, b, -1), flyttSteg(editor.state, b, 1)];
  const what = namn(b);
  const row = (name: string, icon: IconName, run: (() => void) | null, cls = '') => (
    <button
      type="button"
      className={`btn ${cls}`}
      disabled={!run}
      onClick={() => {
        close();
        run?.();
        editor.view.focus();
      }}
    >
      <Icon name={icon} small />
      {name}
    </button>
  );
  const send = (tr: ReturnType<typeof flyttSteg>) => tr && (() => editor.view.dispatch(tr));
  return (
    <>
      {row(`Flytt ${what} opp`, 'oppover', send(up))}
      {row(`Flytt ${what} ned`, 'nedover', send(down))}
      {row(`Kopier ${what}`, 'kopi', send(kopier(editor.state, b)))}
      {back && row(OPPHAV, 'oppdater', back)}
      {row(slettOrd(b), 'slett', send(slepp(slett(editor.state, b))), 'fare')}
    </>
  );
}

/** The tools over the report. */
export function Verktoy({
  editor,
  own,
  onReset,
  val,
  state,
  mal,
  ...inn
}: SettInn & {
  editor: Editor;
  own: readonly string[];
  onReset: (keys: string[]) => void;
  val: ArkVal;
  state: SaveState;
  /** The button of the templates (2.46). */
  mal?: ReactNode;
}) {
  // What can be done with a block follows the cursor.
  useEditorState(editor);
  return (
    <div className="verktoylinje">
      <TekstVerktoy editor={editor} label="Verktøy for rapporten">
        <Nedtrekk
          label="Set inn"
          className="vt vt-ord"
          knapp={
            <>
              <Icon name="pluss" small />
              <span className="vt-ordet">Set inn</span>
            </>
          }
        >
          {(close) => <SettInnVal {...inn} close={close} />}
        </Nedtrekk>
        {mal}
      </TekstVerktoy>
      <Mengd
        editor={editor}
        own={own}
        onReset={onReset}
        val={val}
        state={state}
        onGraf={inn.onEndreGraf}
      />
    </div>
  );
}
