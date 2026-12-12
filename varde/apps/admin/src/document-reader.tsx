import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { readerKey } from './document-keys.js';
import { locationOf, markedPassages, type Excerpt, type Marked } from './document-passages.js';
import { DocumentSearch } from './document-search.js';
import { Icon } from './icons.js';
import type { Highlight } from './innsikt-models.js';
import { follow } from './nav.js';
import { ErrorMessage } from './queries.js';

interface ReadDocument {
  id: string;
  text: string;
  suggestions: Excerpt[];
  ocr_pages?: number[];
  empty_pages?: number[];
}
interface ReaderProps {
  url: string;
  report: string;
  point: string | null;
  highlights: readonly Highlight[];
  mark: (selection: Excerpt, excerpt: string) => void;
}

export function DocumentReader(props: ReaderProps) {
  const query = useQuery({
    queryKey: ['document-text', props.url],
    queryFn: ({ signal }) => api<ReadDocument>(props.url, { signal }),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  if (query.data) return <Passages {...props} doc={query.data} />;
  return query.error ? (
    <>
      <ErrorMessage error={query.error} />
      <button className="btn" onClick={() => void query.refetch()}>
        Prøv igjen
      </button>
    </>
  ) : (
    <p role="status">Hentar teksten …</p>
  );
}

// Setting the selection in a readonly textarea does not scroll to it in Chromium.
// Measure the prefix once per jump, with the same wrapping and font as the reader.
function scrollToExcerpt(input: HTMLTextAreaElement, start: number) {
  if (input.scrollHeight <= input.clientHeight) return;
  const measure = input.cloneNode(false) as HTMLTextAreaElement;
  measure.removeAttribute('id');
  measure.removeAttribute('aria-describedby');
  measure.tabIndex = -1;
  measure.setAttribute('aria-hidden', 'true');
  const style = getComputedStyle(input);
  Object.assign(measure.style, {
    position: 'fixed',
    inset: '0 auto auto 0',
    visibility: 'hidden',
    overflow: 'hidden',
    boxSizing: 'border-box',
    border: '0',
    width: input.clientWidth + 'px',
    height: '0',
    minHeight: '0',
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    padding: style.padding,
  });
  measure.value = input.value.slice(0, start) + '\u200b';
  input.after(measure);
  const top = measure.scrollHeight - parseFloat(style.lineHeight) - parseFloat(style.paddingBottom);
  measure.remove();
  input.scrollTop = Math.max(0, top - input.clientHeight / 4);
}

function ReportLink({
  report,
  id,
  action = false,
}: {
  report: string;
  id: string;
  action?: boolean;
}) {
  const href = report + '?punkt=' + encodeURIComponent(id);
  return (
    <a
      className={action ? 'btn' : 'btn sm'}
      href={href}
      onClick={(e) => follow(e, href)}
      aria-describedby={action ? 'dok-omfang' : 'dok-' + id}
    >
      {action ? 'Opne kunderapporten' : 'Opne i rapporten'} <Icon name="pil" small />
    </a>
  );
}

function Saved({
  marks,
  text,
  report,
  reveal,
}: {
  marks: Marked[];
  text: string;
  report: string;
  reveal: (part: Excerpt) => void;
}) {
  const [expanded, expand] = useState(false);
  if (!marks.length) return null;
  return (
    <section className="dok-merkte" aria-labelledby="dok-merkte">
      <h3 id="dok-merkte">
        <Icon name="hake" small /> Høgdepunkt i dokumentet ({marks.length})
      </h3>
      {marks.slice(0, expanded ? marks.length : 3).map((part, i) => (
        <div key={part.id} className="dok-merkt">
          <button type="button" onClick={() => reveal(part)} title="Vis utdraget i teksten">
            <small>
              {i + 1} · {part.hasComment ? 'Med kommentar' : 'Manglar kommentar'}
            </small>
            <span id={'dok-' + part.id}>{text.slice(part.start, part.end)}</span>
            <span className="sr-only">Vis utdraget i teksten</span>
          </button>
          <ReportLink report={report} id={part.id} />
        </div>
      ))}
      {marks.length > 3 && (
        <button type="button" className="btn ghost" onClick={() => expand(!expanded)}>
          {expanded ? 'Vis færre høgdepunkt' : 'Vis alle høgdepunkta'}
        </button>
      )}
    </section>
  );
}

function Passages({ doc, report, highlights, point, mark }: ReaderProps & { doc: ReadDocument }) {
  const [range, select] = useState<Excerpt>({ start: 0, end: 0 });
  const [expanded, expand] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const saved = markedPassages(doc.text, doc.id, highlights);
  const positions = new Map(saved.map((s) => [locationOf(s), s]));
  const suggestions = doc.suggestions.filter((s) => !positions.has(locationOf(s)));
  const chosen = positions.get(locationOf(range));
  const target = point ? saved.find((m) => m.id === point) : null;
  const reveal = useCallback(({ start, end }: Excerpt) => {
    const node = input.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.setSelectionRange(start, end);
    scrollToExcerpt(node, start);
    select({ start, end });
    node.scrollIntoView({ block: 'center' });
  }, []);
  // Touch selection handles dispatch selectionchange independently of key or mouse events.
  useEffect(() => {
    const node = input.current!;
    const update = () => select({ start: node.selectionStart, end: node.selectionEnd });
    node.addEventListener('selectionchange', update);
    return () => node.removeEventListener('selectionchange', update);
  }, []);
  const start = target?.start,
    end = target?.end;
  useEffect(() => {
    if (start === undefined || end === undefined) return;
    reveal({ start, end });
  }, [start, end, reveal]);
  const snippet = (s: Excerpt) => doc.text.slice(s.start, s.end);
  const count = range.end - range.start;
  return (
    <>
      {point && !target && <p role="status">Utdraget er ikkje tilgjengeleg lenger.</p>}
      {!!doc.ocr_pages?.length && (
        <p className="dok-lesing">
          Varde har lese skanna tekst på side {doc.ocr_pages.join(', ')}. Sjekk tal og namn mot
          originalen før du brukar utdraga.
        </p>
      )}
      {!!doc.empty_pages?.length && (
        <p className="dok-lesing" role="status">
          Fann ikkje lesbar tekst på side {doc.empty_pages.join(', ')}. Sjekk originalen.
        </p>
      )}
      <Saved marks={saved} text={doc.text} report={report} reveal={reveal} />
      {suggestions.length > 0 && (
        <div className="dok-forslag">
          <h3>Føreslegne utdrag ({suggestions.length})</h3>
          {suggestions.slice(0, expanded ? suggestions.length : 4).map((s) => (
            <button key={s.start} type="button" onClick={() => mark(s, snippet(s))}>
              <span>{snippet(s)}</span>
              <Icon name="pluss" small />
            </button>
          ))}
          {suggestions.length > 4 && (
            <button className="btn ghost" type="button" onClick={() => expand(!expanded)}>
              {expanded ? 'Vis færre' : 'Vis alle utdraga'}
            </button>
          )}
        </div>
      )}
      <DocumentSearch text={doc.text} reveal={reveal} />
      <label htmlFor="dok-tekst">Merk eit eige utdrag</label>
      <textarea
        ref={input}
        id="dok-tekst"
        onKeyDown={readerKey}
        className="input"
        readOnly
        spellCheck={false}
        rows={10}
        value={doc.text}
        aria-describedby="dok-omfang"
        onSelect={(e) =>
          select({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })
        }
      />
      <div className="dok-rad">
        <span id="dok-omfang" role="status">
          {chosen
            ? 'Utdraget er merkt frå før.'
            : count > 2500
              ? 'Vel eit kortare utdrag.'
              : count + ' av 2 500 teikn'}
        </span>
        {chosen ? (
          <ReportLink id={chosen.id} report={report} action />
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={!count || count > 2500 || !snippet(range).trim()}
            onClick={() => mark(range, snippet(range))}
          >
            Lag høgdepunkt
          </button>
        )}
      </div>
      {!chosen && (
        <a className="btn" href={report} onClick={(e) => follow(e, report)}>
          <Icon name="dok" small />
          Opne kunderapporten
        </a>
      )}
    </>
  );
}
