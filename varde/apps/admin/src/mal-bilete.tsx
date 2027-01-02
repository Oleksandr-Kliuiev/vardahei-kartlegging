// A document as a small picture (2.46): the first page of a report, or a slide, drawn by the same schema as the thing
// itself and scaled by the style. It is looked at, never read or clicked in.
import { useLayoutEffect, useRef } from 'react';
import type { DocNode } from '@varde/schema/report-doc';
import type { MalSlag } from '@varde/schema/report-mal';
import { teikn } from './rapport-dokument.js';
import './rapport-dokument.css';
import './lysbilete.css';
import './mal.css';

/** 210 mm at 96 dots to the inch. */
const PAPIR = 794;

export function DokBilete({
  client,
  doc,
  kind,
  all = false,
}: {
  client: string;
  doc: DocNode;
  kind: MalSlag;
  /** Every slide, one after the other. */
  all?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  // A sheet is set for the width of paper; the picture of it is as wide as its place.
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => box.current?.style.setProperty('zoom', String(el.clientWidth / PAPIR || 1));
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    fit();
    return () => seen.disconnect();
  }, []);
  useLayoutEffect(() => {
    const some = kind === 'presentasjon' && !all ? doc.content?.slice(0, 1) : doc.content;
    try {
      box.current!.replaceChildren(teikn(client, { type: 'doc', content: some ?? [] }, kind));
    } catch {
      // One that this release cannot draw leaves its place empty; the others, and the page, are still there.
      box.current!.replaceChildren();
    }
  }, [client, doc, kind, all]);
  return kind === 'presentasjon' ? (
    <div className={all ? 'ls-alle' : 'ls-ein'} lang="nn" aria-hidden="true" inert ref={box} />
  ) : (
    <div className="ark-lite" aria-hidden="true" inert ref={frame}>
      <div className="kr-ark" lang="nn" ref={box} />
    </div>
  );
}
