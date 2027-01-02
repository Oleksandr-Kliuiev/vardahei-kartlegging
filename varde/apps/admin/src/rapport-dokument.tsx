// The report as it is read (2.43): for the print, and for a version that is kept. Drawn from the same schema as the
// editor, at once, so the page the browser prints is there when the print asks for it.
import { useLayoutEffect, useRef } from 'react';
import { getSchema } from '@tiptap/core';
import { DOMSerializer, Node } from '@tiptap/pm/model';
import type { DocNode } from '@varde/schema/report-doc';
import { type Ark, utvidingar } from './rapport-skjema.js';

// One schema per client and kind of document: a page with many small pictures of templates asks for it each time.
let last: { key: string; schema: ReturnType<typeof getSchema> } | null = null;
function skjema(client: string, ark: Ark) {
  const key = `${client}/${ark}`;
  if (last?.key !== key) last = { key, schema: getSchema(utvidingar(client, ark)) };
  return last.schema;
}
export function teikn(client: string, doc: DocNode, ark: Ark = 'rapport'): DocumentFragment {
  const schema = skjema(client, ark);
  const node = Node.fromJSON(schema, doc);
  const out = DOMSerializer.fromSchema(schema).serializeFragment(node.content) as DocumentFragment;
  if (ark === 'presentasjon')
    [...out.children].forEach((el, i) =>
      (el as HTMLElement).style.setProperty('--nr', `"${i + 1}"`),
    );
  return out;
}
/** The pictures of a drawn report, once each is there or cannot be had: a print does not wait for them itself. One
 * that never answers holds nobody up for more than a few seconds. */
export const bileteKlare = (box: ParentNode) =>
  Promise.race([
    new Promise((done) => setTimeout(done, 5000)),
    Promise.all(
      [...box.querySelectorAll('img')]
        .filter((i) => !i.complete)
        .map((i) => new Promise((done) => ((i.onload = done), (i.onerror = done)))),
    ),
  ]);

export function RapportDokument({ client, doc }: { client: string; doc: DocNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    box.current!.replaceChildren(teikn(client, doc));
  }, [client, doc]);
  return <div className="kr-ark" lang="nn" ref={box} />;
}
