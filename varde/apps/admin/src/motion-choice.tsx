import { useState } from 'react';
import { setMotion, type MotionMode } from '@varde/ui/motion';

const KEY = 'varde:rorsle';
type Choice = Exclude<MotionMode, 'full'> | 'system';
const choices = [
  ['system', 'Som systemet', 'Rørsle'],
  ['slow', 'Sakte film (4×)', 'Sakte film'],
  ['reduced', 'Utan rørsle', 'Utan rørsle'],
] as const;

export function storedMotion(): Choice {
  try {
    const value = localStorage.getItem(KEY);
    if (value === 'slow' || value === 'reduced') return value;
  } catch {
    // Private browsing can block storage.
  }
  return 'system';
}

export function MotionChoice() {
  const [choice, set] = useState(storedMotion);
  return (
    <label className="rorsle-val" title="Rørsle">
      <svg
        viewBox="0 0 24 24"
        className="icon"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12h4l3-8 5 16 3-8h5" />
      </svg>
      <span aria-hidden="true">{choices.find(([key]) => choice === key)?.[2]}</span>
      <select
        aria-label="Rørsle"
        value={choice}
        onChange={(event) => {
          const next = event.target.value as Choice;
          setMotion(next);
          set(next);
          try {
            localStorage.setItem(KEY, next);
          } catch {
            /* Still applies for this visit. */
          }
        }}
      >
        {choices.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
