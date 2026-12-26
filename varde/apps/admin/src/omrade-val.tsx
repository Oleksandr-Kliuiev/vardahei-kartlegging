// The area of a finding, a measure or an item of the report: one of the known ones, one already in use here, or
// a name of its own. A free name is taken when the field is left or Enter is pressed, never letter by letter.
import { useState } from 'react';
import { areaKey, areaName, AREAS, type Area } from './rapport-models.js';

const OWN = '\u0000';

export function OmradeVal({
  value,
  onChange,
  known = [],
  id,
  label,
}: {
  value: Area;
  onChange: (area: Area) => void;
  /** Free names in use nearby, offered beside the known areas. */
  known?: readonly Area[];
  id?: string;
  /** For a field without a label of its own. */
  label?: string;
}) {
  const [writing, setWriting] = useState(false);
  const own = [...new Set([...known, value])].filter((a) => a && !AREAS.includes(a)).sort();
  if (writing)
    return (
      <input
        id={id}
        type="text"
        aria-label={label}
        maxLength={60}
        placeholder="Namn på området"
        // The person has just asked for this field.
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setWriting(false);
          }
          if (e.key !== 'Enter') return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
        onBlur={(e) => {
          if (e.target.value.trim()) onChange(areaKey(e.target.value));
          setWriting(false);
        }}
      />
    );
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (e.target.value === OWN) setWriting(true);
        else onChange(e.target.value);
      }}
    >
      {[...AREAS, ...own].map((a) => (
        <option key={a} value={a}>
          {areaName(a)}
        </option>
      ))}
      <option value={OWN}>Eige område …</option>
    </select>
  );
}
