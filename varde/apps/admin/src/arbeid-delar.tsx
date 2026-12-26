// What the work panels share (2.35): their props, what was just done, and a choice as a card.
import { type ReactNode, useState } from 'react';
import type { Work } from './arbeid.js';
import { Icon } from './icons.js';

export type WorkOf<T extends Work['job']['type']> = Omit<Work, 'job'> & {
  job: Extract<Work['job'], { type: T }>;
};

/** What the panel before this one did, with the way back. */
export function Sagt({ said }: { said: Work['said'] }) {
  if (!said) return null;
  return (
    <p className="arb-sagt" role="status">
      {said.text}
      {said.undo && (
        <button type="button" className="linkbtn" disabled={said.busy} onClick={said.undo}>
          Angre
        </button>
      )}
    </p>
  );
}

/** One of a few choices, as a card that can be pressed anywhere. */
export function Val({
  type = 'radio',
  name,
  checked,
  onChange,
  children,
  note,
}: {
  type?: 'radio' | 'checkbox';
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <label className="arb-val">
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
    </label>
  );
}

/** A text that is typed: null until somebody does. It is kept until the work it is for is done, also when the
 * panel is closed; `drop` when it is. */
export function useKept(kept: Map<string, string>, key: string) {
  const [, again] = useState(0);
  return {
    value: kept.get(key) ?? null,
    set: (text: string) => {
      kept.set(key, text);
      again((n) => n + 1);
    },
    drop: () => void kept.delete(key),
  };
}

/** A new link or another day: what was typed with the old one would send people to a page that is shut. */
export function forgetTexts(kept: Map<string, string>, rc: string) {
  for (const key of [...kept.keys()]) if (key.split(':')[1] === rc) kept.delete(key);
}

/** Somebody else was first, or it is settled in another way: what it is now, and on. */
export function Avklart({
  children,
  next,
  onNext,
  onClose,
}: {
  children: ReactNode;
  next?: string | undefined;
  onNext: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <p className="arb-kvitt">
        <Icon name="hake" small />
        <span>{children}</span>
      </p>
      <button type="button" className="btn primary" onClick={next ? onNext : onClose}>
        {next ? `Vis ${next}` : 'Lukk'}
      </button>
    </>
  );
}
