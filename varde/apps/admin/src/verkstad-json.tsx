// A question, or the whole survey, as the schema stores it (2.15): experts change the text and apply it. What
// is typed waits at its place in this tab (15.12): before, choosing another question took it away without a word.
import { useState, type ReactNode } from 'react';
import { useFormDraft, useFormSlot } from './form-draft.js';
import { Icon } from './icons.js';
import { canonical } from './verkstad-model.js';

/** Which wording a text was begun on, in short: the whole survey is long. */
function mark(value: unknown) {
  let n = 0;
  for (const c of canonical(value)) n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0;
  return String(n);
}

interface JsonProps<T> {
  /** Where it waits: the version, and the place in it. */
  name: string;
  value: T;
  readOnly: boolean;
  label: string;
  /** Throws, in words, when the text does not belong here. */
  check: (next: T) => void;
  onApply: (next: T) => void;
}

/** «Teknisk»: closed, unless a text begun earlier waits in it. */
export function Teknisk<T>({
  title,
  children,
  ...json
}: JsonProps<T> & { title: string; children: ReactNode }) {
  const slot = useFormSlot(`json:${json.name}`);
  const [waiting] = useState(() => !json.readOnly && slot.has());
  return (
    <details className="vk-teknisk" open={waiting}>
      <summary>
        <Icon name="chev" small />
        {title}
      </summary>
      <div className="vk-teknisk-innhald">
        {children}
        <JsonFelt {...json} />
      </div>
    </details>
  );
}

function JsonFelt<T>({ name, value, readOnly, label, check, onApply }: JsonProps<T>) {
  const draft = useFormDraft(`json:${name}`, { raw: null as string | null, on: '' }, false);
  const raw = readOnly ? null : draft.value.raw;
  const [error, setError] = useState('');
  const write = (text: string | null) => {
    if (text === null) draft.field('on')('');
    else if (raw === null) draft.field('on')(mark(value));
    draft.field('raw')(text);
    setError('');
  };
  const apply = () => {
    try {
      const next = JSON.parse(raw ?? '') as T;
      check(next);
      onApply(next);
      write(null);
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? 'Skriv gyldig JSON.'
          : e instanceof Error
            ? e.message
            : 'Kontroller JSON.',
      );
    }
  };
  return (
    <>
      <label className="vk-felt">
        {label}
        <textarea
          className="input vk-json"
          spellCheck={false}
          readOnly={readOnly}
          value={raw ?? JSON.stringify(value, null, 2)}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {raw !== null && (
        <>
          {draft.value.on !== mark(value) && (
            <p className="vk-problem">
              <Icon name="varsel" small />
              Innhaldet er endra etter at du byrja på denne teksten. «Bruk JSON» skriv over det.
            </p>
          )}
          <div className="vk-knappar">
            <button type="button" className="btn sm" onClick={apply}>
              Bruk JSON
            </button>
            <button type="button" className="btn sm ghost" onClick={() => write(null)}>
              Avbryt
            </button>
          </div>
          {draft.notice}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
