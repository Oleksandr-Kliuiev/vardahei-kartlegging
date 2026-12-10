// Eitt språk (2.27) on the screens: the portal's words and each person's points or words, read once and kept
// in the query cache (and in this browser, so the first paint is already right), the switch «Vis vurdering
// som» and the marks every screen uses for a level, a zone and a finding.
import { type ReactNode, useEffect, useId } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import {
  type FindingMark,
  findingMark,
  type Level,
  LEVEL_CLASS,
  levelWord,
  markClass,
  markWord,
  type MarkClass,
  type Sprak,
  sprakOf,
  type Visning,
  VISNING_NAMN,
  zoneClass,
  zoneWord,
} from './sprak.js';
import './sprak.css';

const CACHE = 'varde:sprak';
export const SPRAK_QUERY = ['sprak'] as const;

function cached(): Sprak {
  try {
    return sprakOf(JSON.parse(localStorage.getItem(CACHE) ?? 'null'));
  } catch {
    return sprakOf(null);
  }
}
function remember(s: Sprak) {
  try {
    localStorage.setItem(CACHE, JSON.stringify(s));
  } catch {
    /* The choice still holds on the server. */
  }
}

/** The words and the person's points or words, with the words of a level, a zone or a finding. */
export function useSprak() {
  const queries = useQueryClient();
  const q = useQuery({
    queryKey: SPRAK_QUERY,
    queryFn: () => api<unknown>('/api/admin/sprak').then(sprakOf),
    initialData: cached,
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
  });
  const s = q.data;
  useEffect(() => remember(s), [s.ordsett, s.kunde, s.visning]);
  return {
    ...s,
    /** This person sees points (else words and the share of answers with high risk). */
    poeng: s.visning === 'poeng',
    ord: (level: Level) => levelWord(level, s.ordsett),
    sone: (zone: number | null) => zoneWord(zone, s.ordsett),
    soneKlasse: (zone: number | null) => zoneClass(zone, s.ordsett),
    funn: (f: { severity: string; level: string }) => markWord(findingMark(f), s.ordsett),
    setVisning(visning: Visning) {
      if (visning === s.visning) return;
      const next = { ...s, visning };
      queries.setQueryData(SPRAK_QUERY, next);
      remember(next);
      mutate<unknown>('/api/admin/sprak/visning', 'PUT', { visning })
        .then((saved) => queries.setQueryData(SPRAK_QUERY, sprakOf(saved)))
        .catch(() => {
          // The screens keep the choice for this visit; the next load asks the server again.
        });
    },
  };
}

/** A level, a zone or an opportunity as a word on a tinted pill: never the colour alone. */
export function Merke({ cls, children }: { cls: MarkClass; children: ReactNode }) {
  return (
    <span className={`vmerke ${cls}`}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}
export function NivaMerke({ level }: { level: Level }) {
  const s = useSprak();
  return <Merke cls={LEVEL_CLASS[level]}>{s.ord(level)}</Merke>;
}
export function SoneMerke({ zone }: { zone: number | null }) {
  const s = useSprak();
  return <Merke cls={s.soneKlasse(zone)}>{s.sone(zone)}</Merke>;
}
export function FunnMerke({ finding }: { finding: { severity: string; level: string } }) {
  const s = useSprak();
  const m: FindingMark = findingMark(finding);
  return <Merke cls={markClass(m)}>{markWord(m, s.ordsett)}</Merke>;
}

/** «Vis vurdering som: Poeng | Ord», the person's own choice: the same on every screen and remembered. */
export function VurderingBrytar({ className = '' }: { className?: string }) {
  const s = useSprak();
  const id = useId();
  return (
    <div className={`vurdering-brytar ${className}`.trim()}>
      <span className="vurdering-namn" id={id}>
        Vis vurdering som
      </span>
      <div className="seg" role="group" aria-labelledby={id}>
        {(['poeng', 'ord'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={s.visning === v}
            onClick={() => s.setVisning(v)}
          >
            {VISNING_NAMN[v]}
          </button>
        ))}
      </div>
    </div>
  );
}
