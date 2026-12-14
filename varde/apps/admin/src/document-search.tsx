import { useMemo, useState } from 'react';
import { searchPassages, type Excerpt } from './document-passages.js';
import { Icon } from './icons.js';

export function DocumentSearch({
  text,
  reveal,
}: {
  text: string;
  reveal: (part: Excerpt) => void;
}) {
  const [term, setTerm] = useState('');
  const [index, setIndex] = useState(0);
  const { hits, more } = useMemo(() => searchPassages(text, term), [text, term]);
  const hit = hits[index];
  function move(step: number) {
    if (hits.length) setIndex((index + step + hits.length) % hits.length);
  }
  return (
    <form
      role="search"
      aria-label="Søk i dokumentet"
      className="dok-sok"
      onSubmit={(e) => {
        e.preventDefault();
        if (hit) reveal(hit);
      }}
    >
      <div className="dok-sok-felt">
        <Icon name="sok" small />
        <input
          className="input"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Søk i dokumentet"
          aria-label="Søk i dokumentet"
          maxLength={160}
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              move(e.key === 'ArrowUp' ? -1 : 1);
            }
            if (e.key === 'Escape') {
              setTerm('');
              setIndex(0);
            }
          }}
        />
      </div>
      <div role="status" className="dok-treff">
        {term.trim() &&
          (hit
            ? 'Treff ' + (index + 1) + ' av ' + hits.length + (more ? '+' : '')
            : 'Ingen treff. Prøv eit anna søkjeord.')}
      </div>
      {hit && (
        <>
          <div className="dok-sok-knappar">
            <button
              type="button"
              className="btn sm"
              aria-label="Førre treff"
              title="Førre treff"
              disabled={hits.length < 2}
              onClick={() => move(-1)}
            >
              <Icon name="tilbake" small />
            </button>
            <button
              type="button"
              className="btn sm"
              aria-label="Neste treff"
              title="Neste treff"
              disabled={hits.length < 2}
              onClick={() => move(1)}
            >
              <Icon name="pil" small />
            </button>
            <button className="btn sm" type="submit">
              Vis i teksten
            </button>
          </div>
          <p className="dok-kontekst">
            {hit.start > 46 && '…'}
            {text.slice(Math.max(0, hit.start - 46), hit.start)}
            <mark>{text.slice(hit.start, hit.end)}</mark>
            {text.slice(hit.end, hit.end + 62)}
            {text.length > hit.end + 62 && '…'}
          </p>
        </>
      )}
    </form>
  );
}
