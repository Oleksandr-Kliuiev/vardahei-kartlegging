// What can be put into a report (2.43), and how a picture gets there: drawn anew by the browser, no wider than the
// paper needs, so a photo from a phone brings neither its place nor its size along.
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { requestHeaders } from './api.js';
import type { IconName } from './icons.js';
import { blokkNo, setInn } from './rapport-blokk.js';
import { bileteUrl } from './rapport-skjema.js';

type Json = { type: string; attrs?: object; content?: Json[]; text?: string; marks?: object[] };
const p = (stil: string | null = null): Json => ({ type: 'paragraph', attrs: { stil } });
const cell = (type: string): Json => ({ type, content: [p()] });
const row = (type: string): Json => ({
  type: 'tableRow',
  content: [1, 2, 3].map(() => cell(type)),
});
// Empty, with a hint of what goes where: nothing that is not written is ever printed.
const boks = (): Json => ({
  type: 'talboks',
  attrs: { farge: 'graa' },
  content: [p('liten'), p('stor')],
});
const item = (): Json => ({ type: 'listItem', content: [p()] });

export type Slag =
  | 'tekst'
  | 'overskrift'
  | 'under'
  | 'liste'
  | 'nummer'
  | 'tabell'
  | 'boks'
  | 'tal'
  | 'kolonnar'
  | 'framside'
  | 'strek'
  | 'sideskift';
export const SLAG: readonly [Slag, string, IconName, () => Json][] = [
  ['tekst', 'Avsnitt', 't_text', () => p()],
  ['overskrift', 'Overskrift', 'overskrift', () => ({ type: 'heading', attrs: { level: 2 } })],
  ['under', 'Underoverskrift', 'overskrift', () => ({ type: 'heading', attrs: { level: 3 } })],
  ['liste', 'Punktliste', 'liste', () => ({ type: 'bulletList', content: [item()] })],
  ['nummer', 'Nummerert liste', 'nummer', () => ({ type: 'orderedList', content: [item()] })],
  [
    'tabell',
    'Tabell',
    'tabell',
    () => ({ type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] }),
  ],
  ['boks', 'Tekstboks', 'boks', () => ({ type: 'boks', attrs: { farge: 'blaa' }, content: [p()] })],
  ['tal', 'Talboksar', 'tal', () => ({ type: 'tal', content: [boks(), boks()] })],
  [
    'kolonnar',
    'To kolonnar',
    'kolonnar',
    () => ({
      type: 'kolonnar',
      content: [
        { type: 'kolonne', content: [p()] },
        { type: 'kolonne', content: [p()] },
      ],
    }),
  ],
  ['strek', 'Strek', 'strek', () => ({ type: 'horizontalRule' })],
  ['sideskift', 'Sideskift', 'sideskift', () => ({ type: 'sideskift' })],
  [
    'framside',
    'Framside',
    'framside',
    () => ({
      type: 'framside',
      attrs: { bakgrunn: 'fjord' },
      content: [{ type: 'heading', attrs: { level: 1 } }, p('stor')],
    }),
  ],
];

/** After block `index`; without one, after the block the cursor is in. A front page is always the first one. */
export function setInnSlag(editor: Editor, slag: Slag, index?: number) {
  const make = SLAG.find(([k]) => k === slag)![3];
  put(editor, editor.schema.nodeFromJSON(make()), slag === 'framside' ? -1 : index);
}
export function put(editor: Editor, node: Node, index?: number) {
  const at = index ?? blokkNo(editor.state)?.last ?? editor.state.doc.childCount;
  editor.view.dispatch(setInn(editor.state, at, [node]));
  editor.view.focus();
}

/** Twice the width of the sheet's text on paper: sharp in print, and no more than that. */
const WIDEST = 1600;
const MAX = 4 * 1024 * 1024;
async function redraw(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Vel eit bilete i formatet PNG, JPEG eller WebP.');
  }
  const scale = Math.min(1, WIDEST / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const as = (type: string, quality?: number) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  // A drawing stays sharp as PNG; a photo is many times smaller as JPEG.
  const png = file.type === 'image/jpeg' ? null : await as('image/png');
  const out = png && png.size < 1024 * 1024 ? png : await as('image/jpeg', 0.86);
  if (!out || out.size > MAX) throw new Error('Biletet er for stort.');
  return out;
}
export async function lastOpp(client: string, file: File): Promise<string> {
  const body = await redraw(file);
  const r = await fetch(bileteUrl(client).replace(/\/$/, ''), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/vnd.varde.document', ...requestHeaders() },
    body,
  });
  const said = (await r.json().catch(() => null)) as { id?: string; message?: string } | null;
  if (!r.ok || !said?.id) throw new Error(said?.message ?? 'Biletet vart ikkje lasta opp.');
  return said.id;
}
export async function setInnBilete(editor: Editor, client: string, file: File, index?: number) {
  const bilete = await lastOpp(client, file);
  // The report may be closed by the time the picture is there.
  if (editor.isDestroyed) return;
  put(editor, editor.schema.nodes['bilete']!.create({ bilete, breidd: 100 }), index);
}
