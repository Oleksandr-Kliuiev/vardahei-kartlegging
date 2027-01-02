// A chart outside the editor: in the window where it is made.
import { useLayoutEffect, useRef } from 'react';
import { type Graf, grafAttrs } from '@varde/schema/report-graf';
import { teikn } from './rapport-dokument.js';
import './graf.css';

export function GrafVising({ graf }: { graf: Graf }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const doc = { type: 'doc', content: [{ type: 'graf', attrs: grafAttrs(graf) }] };
    box.current!.replaceChildren(teikn('', doc));
  }, [graf]);
  return <div ref={box} />;
}
