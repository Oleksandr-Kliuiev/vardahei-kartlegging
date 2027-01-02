// The window of a chart over an editor (2.45): the report, a presentation and a template open the same one, for a new
// chart or for the one that is chosen.
import { type ReactNode, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { type Graf, type Grafar, grafAv, reinGraf } from '@varde/schema/report-graf';
import { GrafDialog } from './graf-dialog.js';
import { useMaterial } from './studio-models.js';

/** The chart that is chosen, and where it stands. */
function vald(editor: Editor): { pos: number; node: Node } | null {
  const { selection } = editor.state;
  return selection instanceof NodeSelection && selection.node.type.name === 'graf'
    ? { pos: selection.from, node: selection.node }
    : null;
}

export function useGrafRute({
  editor,
  client,
  eksempel,
  onPut,
}: {
  editor: Editor | null;
  /** Null: a template, which has no client. */
  client: string | null;
  /** The numbers a template is shown with. */
  eksempel?: Grafar;
  /** A new one goes in where the editor puts its blocks. */
  onPut: (node: Node, index?: number) => void;
}): { ny: (index?: number) => void; endre: () => void; rute: ReactNode } {
  const [open, setOpen] = useState<{ graf: Graf | null; pos: number; index?: number } | null>(null);
  const material = useMaterial(client, open !== null);
  const close = () => {
    setOpen(null);
    // After the window has given the focus back to the button it was opened with.
    requestAnimationFrame(() => editor && !editor.isDestroyed && editor.view.focus());
  };
  const save = (g: Graf) => {
    if (!editor || !open) return;
    const attrs = reinGraf({ ...g });
    const { graf } = editor.schema.nodes;
    if (!open.graf) onPut(graf!.create(attrs), open.index);
    else {
      // What was written elsewhere meanwhile may have moved it.
      const now = vald(editor);
      const pos = now?.pos ?? open.pos;
      const node = now?.node ?? editor.state.doc.nodeAt(pos);
      if (node?.type === graf) {
        const { key, breidd, just } = node!.attrs as Record<string, unknown>;
        const tr = editor.state.tr.setNodeMarkup(pos, null, { key, breidd, just, ...attrs });
        editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
      }
    }
    close();
  };
  return {
    ny: (index) => setOpen({ graf: null, pos: -1, ...(index === undefined ? {} : { index }) }),
    endre: () => {
      const now = editor && vald(editor);
      if (now) setOpen({ graf: grafAv(now.node.attrs), pos: now.pos });
    },
    rute: open && (
      <GrafDialog
        graf={open.graf}
        grafar={client ? (material.data?.grafar ?? (material.error ? {} : undefined)) : eksempel}
        eksempel={!client}
        onSave={save}
        onClose={close}
      />
    ),
  };
}
