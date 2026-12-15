// What the workshop does with work the server does not have (14.12): it is offered back, it meets a choice
// when somebody else has saved the draft, and what was written in a version that has been published or
// deleted meanwhile is on offer in the survey's next draft (`gatherBackups`).
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { surveysQuery } from './queries.js';
import type { EditorVersion } from './survey-models.js';
import type { useHistory } from './verkstad-historikk.js';
import { gatherBackups, useAutosave, type Backup } from './verkstad-lagring.js';
import { canonical } from './verkstad-model.js';

/** Kept work that says something else than the version does. */
function unlike(v: EditorVersion, kept: readonly Backup[]) {
  const now = canonical(v.content);
  return kept.filter((b) => canonical(b.content) !== now);
}

export function useUnsaved(p: {
  initial: EditorVersion;
  saved: EditorVersion;
  history: ReturnType<typeof useHistory<TemplateContent>>;
  /** A saved version is what this page and the next visit start from. */
  onSaved: (v: EditorVersion) => void;
  mine: () => boolean;
  say: (message: string) => void;
}) {
  const queries = useQueryClient();
  // Newest first; the person chooses about one at a time.
  const [offered, setOffered] = useState(() => unlike(p.initial, gatherBackups(p.initial)));
  const [sure, setSure] = useState(false);
  const draft = p.saved.status === 'draft';
  const save = useAutosave(p.saved, p.history.present, p.onSaved, draft, offered, p.mine);
  const { state } = save;
  const [backup, ...earlier] = offered;
  // What the server has got since is nothing to bring in: a text that gave way to kept work and was taken back.
  useEffect(() => {
    setOffered((all) => {
      const left = unlike(p.saved, all);
      return left.length < all.length ? left : all;
    });
  }, [p.saved]);
  const bringIn = () => {
    if (!backup) return;
    // What stands here and is not saved changes places with the kept work. Before 15.12 it was gone.
    const here = save.dirty() ? unlike(p.saved, [save.work()]) : [];
    save.restore(backup);
    p.history.change(() => backup.content);
    setOffered([...here, ...earlier]);
    if (here.length) p.say('Det du skreiv her nettopp, er teke vare på. Sjå meldinga øvst.');
  };
  // A survey made of this very text (`handOver`): nobody has to ask for it.
  useEffect(() => {
    if (draft && backup?.now) bringIn();
  }, []);
  /** The version as it is elsewhere takes the place of what is on the page; `kept` stays on offer. */
  const take = (v: EditorVersion, kept: readonly Backup[]) => {
    const left = unlike(v, kept);
    save.resolved(v, left);
    setOffered(left);
    p.onSaved(v);
    p.history.reset(v.content);
    // Whoever published it may have started the next draft too, and the way there is named after it.
    if (v.status !== 'draft') void queries.invalidateQueries({ ...surveysQuery, exact: true });
  };
  /** Without an answer from the server the notice stays, and so does the choice. */
  const latest = (then: (v: EditorVersion) => unknown) => {
    setSure(false);
    save
      .fetchLatest()
      .then(then)
      .catch((e: unknown) => p.say(e instanceof Error ? e.message : 'Noko gjekk gale.'));
  };
  /**
   * The server has turned down a step on the saved draft: somebody else may have been first. Then the page
   * takes what is there now, or what is written here waits for the choice. Says which in words; nothing when
   * the draft is as this page knows it.
   */
  const overtaken = async (): Promise<string> => {
    // Without an answer about the draft nobody can say whose the change is, when a save from here got none.
    const v = await save.fetchLatest().catch((e: unknown) => {
      if (save.unanswered()) return null;
      throw e;
    });
    // What the server has is a save from here whose answer was lost: nobody else has been at the draft.
    if (!v || save.adopt(v)) return 'Fekk ikkje svar frå Varde. Prøv igjen.';
    const known = save.known();
    if (v.content_hash === known.content_hash && v.status === known.status) return '';
    if (save.dirty()) {
      save.refuse();
      return 'Utkastet er endra ein annan stad. Lukk panelet og vel kva som skal gjelde.';
    }
    take(v, save.kept());
    if (v.status === 'draft')
      return 'Utkastet er endra ein annan stad. Her er det slik det er no: sjå over det før du held fram.';
    const said = `v${v.version_no} er alt publisert ein annan stad.`;
    p.say(said);
    return said;
  };
  return {
    save,
    overtaken,
    /** Kept work the person has not chosen about yet. */
    backup,
    notices: {
      backup,
      earlier: earlier.length > 0,
      backupOutdated: !!backup && backup.hash !== p.saved.content_hash,
      onRestore: bringIn,
      onDiscard: () => setOffered(earlier),
      stopped: state.kind === 'error' ? state.stopped : '',
      /** The draft has been deleted: what is here, with the kept work, is all that is left of it. */
      deleted: state.kind === 'error' && state.gone ? () => [save.work(), ...offered] : undefined,
      conflict:
        state.kind !== 'conflict' ? null : state.kept ? 'kept' : save.dirty() ? 'here' : 'none',
      confirmReload: sure,
      onReload: () => (sure || !save.dirty() ? latest((v) => take(v, offered)) : setSure(true)),
      onOverwrite: () =>
        latest((v) =>
          // A published version is not written over. What is here is on offer for the next draft instead.
          v.status === 'draft' ? save.overwrite(v) : take(v, save.kept()),
        ),
    } as const,
  };
}
