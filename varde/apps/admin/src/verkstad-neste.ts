// The survey's next draft (2.15): the one there is, or a new one built on a published version. A survey has
// one open draft, and the list on the page may be old: somebody else can have started that draft, published
// it or deleted it (14.12).
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { goTo, mayLeave } from './nav.js';
import { surveysQuery } from './queries.js';
import type { EditorVersion, SurveySummary } from './survey-models.js';

/** Is the page still the one on the screen? An answer that comes later takes nobody away from where they are. */
export function useHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  return () => here.current;
}

export function useNextDraft(p: {
  saved: EditorVersion;
  survey: SurveySummary | undefined;
  here: () => boolean;
  setBusy: (busy: boolean) => void;
  say: (message: string) => void;
}) {
  const queries = useQueryClient();
  const { id, template_id, version_no } = p.saved;
  const draftOf = (survey: SurveySummary | undefined) =>
    survey?.versions.find((v) => v.status === 'draft');
  const listed = draftOf(p.survey);
  const known = listed?.id === id ? undefined : listed;
  const going = useRef(false);
  /** Built on the version asked for, by default the one open: the «Versjonar» panel offers any published
   * version, so going back is one press, not a hunt (2.16, wave C). */
  const open = async (from = id) => {
    // Two presses before the buttons are off: the second would be refused, «Det finst alt eit utkast».
    if (going.current || !mayLeave()) return;
    going.current = true;
    p.setBusy(true);
    try {
      const list = await queries.fetchQuery({ ...surveysQuery, staleTime: 0 });
      const survey = list.find((s) => s.id === template_id);
      const there = draftOf(survey);
      if (known && !there) {
        const how = survey?.versions.some((v) => v.id === known.id) ? 'publisert' : 'sletta';
        throw new Error(`Utkast v${known.version_no} er ${how} ein annan stad.`);
      }
      let to = from === id ? there?.id : undefined;
      if (to && !known && p.here())
        p.say(`Utkast v${there!.version_no} var alt starta ein annan stad. Her er det.`);
      if (!to) {
        // Without a name: the server gives it the number that is free.
        const path = `/api/admin/surveys/${template_id}/drafts`;
        to = (await mutate<EditorVersion>(path, 'POST', { copy_from: from })).id;
        void queries.invalidateQueries({ queryKey: ['surveys'] });
      }
      if (p.here()) goTo(`/admin/surveys/${to}`, true);
    } catch (e) {
      p.say(e instanceof Error ? e.message : 'Kunne ikkje lage utkast.');
    } finally {
      going.current = false;
      p.setBusy(false);
    }
  };
  const next = Math.max(p.survey?.next_version_no ?? 0, version_no + 1);
  return { known, no: known?.version_no ?? next, open };
}
