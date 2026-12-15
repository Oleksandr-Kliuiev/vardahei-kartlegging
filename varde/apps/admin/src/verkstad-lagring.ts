import { drafts, keptNames, onSessionChange, sessionSignal } from './draft-session.js';
import { askBeforeClosing } from './nav.js';
// Autosave of a workshop draft (2.15, decision 17.10): every change is saved after a short pause with the
// hash it was loaded with, so another tab's save is never overwritten silently (409). Saves run one at a
// time. Nothing typed is lost: until the server has it, the draft is kept in this tab with its hash, and
// what the server did not get is offered back on the next visit.
// A text goes back to the server through what it was written on: the version this page knows, or the earlier
// one for work the tab kept. Undo finds an earlier text again with its own (15.12).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { ApiError, api } from './api.js';
import type { EditorVersion } from './survey-models.js';
import { canonical } from './verkstad-model.js';

export type SaveState =
  | { kind: 'saved'; at: Date | null }
  | { kind: 'waiting' }
  | { kind: 'saving' }
  /** The server turned the draft down (a broken reference or an empty required field). */
  | { kind: 'blocked' }
  /** The draft has been saved since this text was written. `kept`: it is earlier work that was brought in. */
  | { kind: 'conflict'; kept: boolean }
  /** `stopped`: what has to be done first, in words; empty when the next attempt may go through. `gone`: the
   * draft is not there any more (`Sletta` says what can be done). */
  | { kind: 'error'; stopped: string; gone: boolean };

const backupKey = (id: string) => `varde:verkstad:${id}`;
/** Unsaved work kept in this browser, with the hash of the version it was written on. */
export interface Backup {
  content: TemplateContent;
  at: string;
  hash?: string;
  /** The survey it was written in. A copy from before 15.12 does not say: it goes by the key in its content. */
  survey?: string;
  /** The survey was made of this text (`handOver`), so it goes in without a question. */
  now?: boolean;
}
/** Newest first: what was kept last, then earlier work nobody has chosen about yet. */
export function readBackups(id: string): Backup[] {
  try {
    const kept = JSON.parse(drafts.getItem(backupKey(id)) ?? '[]') as Backup | Backup[];
    return Array.isArray(kept) ? kept : [kept]; // One copy alone: a tab from before 14.12.
  } catch {
    return [];
  }
}
function writeBackups(id: string, kept: readonly Backup[]) {
  try {
    if (kept.length) drafts.setItem(backupKey(id), JSON.stringify(kept));
    else drafts.removeItem(backupKey(id));
  } catch {
    /* Storage may be full or off; the draft is still on screen. */
  }
}

// Versions whose kept work lies with another draft now, or was thrown away: a visit to them that is over writes
// there no more.
const gathered = new Set<string>();
// The visit that read what the tab keeps for a version last. An earlier visit still at work (a step on its way
// when the person left) writes there until then, as the next visit waits for its save, and no more after (15.12).
const readers = new Map<string, symbol | undefined>();
const belongs = (b: Backup | undefined, v: EditorVersion) =>
  b?.survey ? b.survey === v.template_id : b?.content?.key === v.content.key;
/**
 * The kept work of a version that is being opened. A survey has one open draft, so what the tab keeps for
 * another version of it has nowhere else to go: that version has been published or deleted since. Nothing
 * moves before the draft is open here: the way to it can be turned down, or end at a draft that is gone.
 */
export function gatherBackups(v: EditorVersion): Backup[] {
  gathered.delete(v.id);
  readers.set(v.id, owner.get(v.id));
  const own = readBackups(v.id);
  if (v.status !== 'draft') return own;
  const others = keptNames(backupKey(''))
    .map((name) => name.slice(backupKey('').length))
    .filter((id) => id !== v.id && belongs(readBackups(id)[0], v));
  if (!others.length) return own;
  const all = [...own, ...others.flatMap(readBackups)].sort((a, b) => b.at.localeCompare(a.at));
  writeBackups(v.id, all);
  others.forEach(dropBackups);
  return all;
}
/** Nothing is kept for this version any more, also not by a visit that is still saving. */
export function dropBackups(id: string) {
  gathered.add(id);
  writeBackups(id, []);
}
/** What was kept for a version of a survey that is gone: from now on it is the work of the survey made of it. */
export function handOver(from: string, work: readonly Backup[], to: EditorVersion) {
  const { key } = to.content;
  writeBackups(
    to.id,
    work.map((b, i) => ({
      content: { ...b.content, key },
      at: b.at,
      hash: to.content_hash,
      survey: to.template_id,
      ...(i ? {} : { now: true }),
    })),
  );
  dropBackups(from);
}
/** Versions with kept work whose survey is none of these. */
export const strandedBackups = (surveys: ReadonlySet<string>) =>
  keptNames(backupKey(''))
    .map((name) => name.slice(backupKey('').length))
    .filter((id) => {
      const survey = readBackups(id)[0]?.survey;
      return survey !== undefined && !surveys.has(survey);
    });

// Saves still on their way, by version: opening the version again waits for them, so it never starts
// from what the server had before the last save.
const pending = new Map<string, Promise<unknown>>();
onSessionChange(() => {
  pending.clear();
  gathered.clear();
  readers.clear();
});
export const savesOf = (id: string) => pending.get(id);
// A workshop that was left goes on trying to save what the server did not get. Opened again, the version
// has a new owner: the earlier one stops, and what the tab kept is on offer. The page makes the owner, one
// per visit, and the workshop in it asks for that one: with an owner each, the page took over from its own
// workshop when it came back from behind a page that was still loading, and nothing was saved any more.
const owner = new Map<string, symbol>();
export function useOwner(id: string) {
  const visit = useRef({ id, me: Symbol() });
  if (visit.current.id !== id) visit.current = { id, me: Symbol() };
  const { me } = visit.current;
  useLayoutEffect(() => void owner.set(id, me), [id, me]);
  return useCallback(() => owner.get(id) === me, [id, me]);
}

const DELAY = 700;
/** A save without an answer holds up the next one, and the page that opens the survey again. */
const LIMIT = 30_000;

/** What a text was written on. Undo and redo find a text again, and with it what it was written on. */
interface Basis {
  /** The version it goes back to the server through: kept work has its own, null is the one this page knows. */
  hash: string | null;
  /** The server has something newer (409), and the person has not chosen yet. */
  refused: boolean;
}
const ours = (): Basis => ({ hash: null, refused: false });

export function useAutosave(
  saved: EditorVersion,
  content: TemplateContent,
  onSaved: (v: EditorVersion) => void,
  enabled: boolean,
  /** Kept work the person has not chosen about yet: what is typed and saved meanwhile leaves it there. */
  offered: readonly Backup[],
  /** Is this visit still the one that works with the version (`useOwner`)? */
  mine: () => boolean,
) {
  const session = useRef(sessionSignal()).current;
  const me = useRef(owner.get(saved.id)).current;
  const [state, setState] = useState<SaveState>({ kind: 'saved', at: null });
  const last = useRef(saved),
    latest = useRef(content),
    /** The text the server took last, as it is here: the server may write it down in another way. */
    taken = useRef<TemplateContent | null>(null),
    typed = useRef(''),
    basis = useRef(ours()),
    written = useRef(new WeakMap<TemplateContent, Basis>()),
    /** Saves without an answer, and the version each went through: the server can have any one of them. */
    lost = useRef<{ content: TemplateContent; on: Basis; sent: string }[]>([]),
    busy = useRef<Promise<EditorVersion | null> | null>(null),
    timer = useRef(0),
    retry = useRef(0),
    on = useRef(enabled),
    offer = useRef(offered),
    shown = useRef(state);
  latest.current = content;
  const before = written.current.get(content);
  if (before) basis.current = before;
  else written.current.set(content, basis.current);
  on.current = enabled;
  offer.current = offered;
  shown.current = state;
  useEffect(() => {
    last.current = saved;
  }, [saved]);
  // Only when it says something else: a state update left behind by every key makes React take a long run of
  // keys for an endless loop, and it turns the next key down (error 185, at the speed of a tool).
  const show = (next: SaveState) => {
    if (JSON.stringify(next) === JSON.stringify(shown.current)) return;
    shown.current = next;
    setState(next);
  };
  const conflict = (): SaveState => ({ kind: 'conflict', kept: basis.current.hash !== null });
  const gone = () => shown.current.kind === 'error' && shown.current.gone;
  /** Nothing helps but what the notice says. It stays while the person writes on, and the page does not jump. */
  const halted = () => gone() || (shown.current.kind === 'error' && !!shown.current.stopped);
  const dirty = () =>
    lost.current.length > 0 ||
    (latest.current !== taken.current &&
      canonical(latest.current) !== canonical(last.current.content));
  const write = (kept: readonly Backup[]) => {
    const { id } = last.current;
    if (!session.aborted && !gathered.has(id) && readers.get(id) === me) writeBackups(id, kept);
  };
  /** What is on the screen, as the tab keeps it. */
  const work = (): Backup => ({
    content: latest.current,
    at: typed.current || new Date().toISOString(),
    hash: basis.current.hash ?? last.current.content_hash,
    survey: last.current.template_id,
  });
  /** What the tab keeps: what is on the screen until the server has it, and after it the work on offer. */
  const kept = (): readonly Backup[] => (dirty() ? [work(), ...offer.current] : offer.current);
  const keep = () => write(kept());
  /** What is not saved goes after a short pause; the next key starts the pause again. */
  const later = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(send, DELAY);
  };
  /** The status of what is on the screen, and what is left to do about it. */
  const review = (at: Date | null = null) => {
    keep();
    if (basis.current.refused) show(conflict());
    else if (dirty()) {
      show({ kind: 'waiting' });
      later();
    } else if (at || shown.current.kind !== 'saved') show({ kind: 'saved', at });
  };
  /** Everything here is written on `v` from now on. */
  const startFrom = (v: EditorVersion) => {
    last.current = v;
    taken.current = null;
    lost.current = [];
    basis.current = ours();
    written.current = new WeakMap([[latest.current, basis.current]]);
  };

  const put = async (base: EditorVersion, text: TemplateContent, from: Basis, sent: string) => {
    const path = `/api/admin/surveys/versions/${base.id}`;
    const same = (a: TemplateContent, b: TemplateContent) => canonical(a) === canonical(b);
    const save = async (content_hash: string) => {
      const abort = new AbortController();
      const limit = setTimeout(() => abort.abort(), LIMIT);
      try {
        const body = JSON.stringify({ content_hash, content: text });
        return await api<EditorVersion>(path, { method: 'PUT', body, signal: abort.signal });
      } finally {
        clearTimeout(limit);
      }
    };
    if (lost.current.length && same(text, base.content)) {
      // Typed and taken back, with a save in between that got no answer. Only the server knows whether there is
      // anything to save, and a save for nothing would take away the approval of the languages.
      const there = await api<EditorVersion>(path);
      if (same(text, there.content)) return there;
    }
    try {
      return await save(sent);
    } catch (e) {
      // Saves of this text's own, and for what follows the version this page knows also the others that went
      // through it: kept work brought in and taken back again before the answer came (15.12).
      const own = lost.current.filter(
        (s) => s.on === from || (from.hash === null && s.sent === sent),
      );
      if (!(e instanceof ApiError) || e.status !== 409 || !own.length) throw e;
      // Perhaps nobody else's work, but a save from here whose answer was lost on the way. Without an answer
      // to that question nobody knows yet, and the save is tried again.
      const there = await api<EditorVersion>(path).catch(() => {
        throw new ApiError(0, 'Fekk ikkje kontakt med Varde.');
      });
      if (there.status !== 'draft' || !own.some((s) => same(s.content, there.content))) throw e;
      return same(text, there.content) ? there : await save(there.content_hash);
    }
  };

  const run = useCallback(async (): Promise<EditorVersion | null> => {
    // In the tab before anything is sent: a save can hang, and a tablet ends a tab without a word.
    if (mine()) keep();
    // One save at a time, with the hash the previous one returned.
    while (busy.current) await busy.current;
    if (session.aborted || !mine()) return null;
    if (!dirty()) {
      if (!gone()) review();
      return last.current;
    }
    const sending = latest.current,
      base = last.current,
      from = basis.current,
      sent = from.hash ?? base.content_hash;
    if (!halted()) show({ kind: 'saving' });
    const going = (async () => {
      try {
        const v = await put(base, sending, from, sent);
        if (session.aborted) return null;
        last.current = v;
        taken.current = sending;
        lost.current = [];
        // Also what undo finds again goes on from this version. Kept work brought in while this save was on
        // its way has its own.
        Object.assign(from, ours());
        onSaved(v);
        // What was typed meanwhile stays in the tab: this visit may be over, and the next one waits for
        // this answer before it looks for kept work. Text taken back while the save was on its way differs
        // from it, and no key will ask again.
        review(new Date());
        return v;
      } catch (e) {
        if (session.aborted) return null;
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 409) from.refused = true;
        // No answer, or one that says nothing about the save: the server can have it all the same.
        if (status === 0 || status >= 500)
          lost.current = [
            ...lost.current.filter((s) => s.content !== sending),
            { content: sending, on: from, sent },
          ];
        keep();
        // What was refused may not be on the screen any more: written on, or taken back.
        if (status === 409 || (status === 400 && latest.current !== sending)) review();
        else if (status !== 404 && !dirty()) review();
        else if (status === 400) show({ kind: 'blocked' });
        else {
          // With the session over the page stays only when something on it has no copy (api.ts).
          const stopped = status === 401 ? (e as ApiError).message : '';
          show({ kind: 'error', stopped, gone: status === 404 });
          clearTimeout(retry.current);
          if (mine() && status !== 404) retry.current = window.setTimeout(() => void run(), 5000);
        }
        return null;
      }
    })();
    busy.current = going;
    pending.set(base.id, going);
    const result = await going;
    if (busy.current === going) busy.current = null;
    if (pending.get(base.id) === going) pending.delete(base.id);
    return result;
  }, [onSaved, session, mine]);
  /** What waits is kept and goes now; after a conflict it waits for the choice. Says whether anything did. */
  const send = () => {
    if (session.aborted || !on.current || !dirty()) return false;
    if (basis.current.refused) keep();
    else {
      clearTimeout(retry.current);
      void run();
    }
    return true;
  };

  useEffect(() => {
    if (!enabled) return;
    if (!dirty()) {
      // Typed and taken back: nothing waits any more, and the tab has nothing to offer the next visit. A save
      // on its way settles the status itself, and a deleted draft stays deleted.
      if (gone()) keep();
      else if (!busy.current) review();
      return;
    }
    typed.current = new Date().toISOString();
    if (basis.current.refused) show(conflict());
    else if (!halted()) show({ kind: 'waiting' });
    later();
    return () => clearTimeout(timer.current);
  }, [content, enabled]);
  // The person chose about kept work, or the server had some of it after all: the tab keeps the rest.
  useEffect(keep, [offered]);
  // The workshop is left (menu, «Skjema», back), the page closes, the network is back, the tab is put away:
  // what is not saved is kept and goes now. A tablet asks no question before it ends a tab.
  useEffect(() => {
    const hidden = () => document.hidden && send();
    const keepNow = () => void (on.current && mine() && dirty() && keep());
    const stop = askBeforeClosing(send);
    window.addEventListener('varde:keep', keepNow);
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      stop();
      window.removeEventListener('varde:keep', keepNow);
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', hidden);
      clearTimeout(timer.current);
      clearTimeout(retry.current);
      send();
    };
  }, []);

  /** Saves now (before accepting a language or publishing); null when the save did not go through. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (halted() && dirty()) show({ kind: 'saving' });
    return run();
  }, [run]);
  /** After a conflict: the version as saved elsewhere, to load it or to save over it on purpose. */
  const fetchLatest = useCallback(
    () => api<EditorVersion>(`/api/admin/surveys/versions/${last.current.id}`),
    [],
  );
  const overwrite = useCallback(
    (fresh: EditorVersion) => {
      startFrom(fresh);
      onSaved(fresh);
      return run();
    },
    [run, onSaved],
  );
  /**
   * Work kept in this browser goes back through the hash it was written on: when the draft has been
   * saved elsewhere since, the save meets a 409 and the conflict choice, never a silent overwrite.
   */
  const restore = useCallback((b: Backup) => {
    written.current.set(b.content, { hash: b.hash ?? '0'.repeat(64), refused: false });
  }, []);
  /** After loading the other version: start over from it. `left` is what the tab goes on keeping. */
  const resolved = useCallback((v: EditorVersion, left: readonly Backup[]) => {
    startFrom(v);
    write(left);
    show({ kind: 'saved', at: null });
  }, []);
  /** The server has another version than this page, found out without a save: what is here waits for the choice. */
  const refuse = useCallback(() => {
    basis.current.refused = true;
    review();
  }, []);
  /** The version as this page knows it: the last one the server has answered with. */
  const known = useCallback(() => last.current, []);
  /** Is what the server has one of the saves from here without an answer? Then it is this page's from now on. */
  const adopt = useCallback(
    (there: EditorVersion) => {
      const own =
        there.status === 'draft' &&
        lost.current.find((s) => canonical(s.content) === canonical(there.content));
      if (!own) return false;
      // What follows the version this page knows goes on from that save as well, and a 409 it met on the way
      // was this page's own (15.12).
      const follows = own.sent === last.current.content_hash;
      for (const b of [basis.current, ...lost.current.map((s) => s.on)])
        if (b === own.on || (follows && b.hash === null)) Object.assign(b, ours());
      last.current = there;
      taken.current = own.content;
      lost.current = [];
      onSaved(there);
      review(new Date());
      return true;
    },
    [onSaved],
  );
  /** After saves without an answer: the server is asked what it has. */
  const settle = useCallback(async () => {
    if (!lost.current.length) return false;
    const there = await fetchLatest().catch(() => null);
    return !!there && adopt(there);
  }, [fetchLatest, adopt]);
  /** Has a save from here got no answer? Then the server can have it without this page knowing. */
  const unanswered = () => lost.current.length > 0;
  return {
    state,
    flush,
    known,
    fetchLatest,
    overwrite,
    restore,
    resolved,
    refuse,
    adopt,
    settle,
    unanswered,
    dirty,
    work,
    kept,
  };
}
