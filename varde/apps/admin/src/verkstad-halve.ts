// Conditions begun but not finished (2.44). The survey keeps whole rules only, so a half one would be gone as soon as
// somebody looked at another question — and the question would reach more people than was meant. What is begun waits
// in this tab, for this person, at its place; the trail and the publishing panel say that it does.
import { useSyncExternalStore } from 'react';
import type { Expression } from '../../../packages/schema/src/template/expression.js';
import { drafts, formKey } from './draft-session.js';
import { canonical } from './verkstad-model.js';
import type { Condition } from './verkstad-vilkar.js';

/** Where a condition stands: a question, `Q3/a2` for one of its answers, `end/raad-1` for advice. */
export type Stad = string;
const key = (version: string, at: Stad) => formKey(`vilkar:${version}:${at}`);

let turn = 0;
const listeners = new Set<() => void>();
const changed = () => {
  turn += 1;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** What was begun here, when the condition it was begun on is still the one in the survey. */
export function readHalf(version: string, at: Stad, on: Expression | undefined): Condition | null {
  try {
    const raw = drafts.getItem(key(version, at));
    if (!raw) return null;
    const kept = JSON.parse(raw) as { on?: unknown; cond?: Condition };
    return kept.on === canonical(on ?? null) && Array.isArray(kept.cond?.rules) ? kept.cond : null;
  } catch {
    return null;
  }
}
export function keepHalf(
  version: string,
  at: Stad,
  on: Expression | undefined,
  cond: Condition | null,
) {
  const k = key(version, at);
  try {
    if (!cond && !drafts.getItem(k)) return;
    if (cond) drafts.setItem(k, JSON.stringify({ on: canonical(on ?? null), cond }));
    else drafts.removeItem(k);
  } catch {
    /* No storage: the condition is as it was before this. */
  }
  changed();
}

/** The places with something begun, of those that exist in the survey now. */
export function useHalves(
  version: string,
  places: readonly { at: Stad; on: Expression | undefined }[],
): Stad[] {
  useSyncExternalStore(subscribe, () => turn);
  return places.filter((p) => readHalf(version, p.at, p.on)).map((p) => p.at);
}
