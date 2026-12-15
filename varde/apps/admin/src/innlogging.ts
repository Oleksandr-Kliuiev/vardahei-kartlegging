// What the tabs of one browser tell each other about signing in and out. They share the session cookie,
// so what one of them does concerns them all. `who` is the label of the person (draft-session.ts).
import { hasUnsavedDrafts, person } from './draft-session.js';
import { unsentHere } from './nav.js';

type Message =
  /** This person has signed in or opened Varde. */
  | { type: 'in'; who: string }
  /** Signed out on purpose. `asked`: the person knows that unsent text is deleted. */
  | { type: 'out'; who: string; asked: boolean }
  | { type: 'unsent?'; who: string; from: string }
  | { type: 'unsent!' };
/** This tab: its own question comes back to it, and it must not answer for another one. */
const me = Math.random().toString(36);

const open = () =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('varde:innlogging');

/** Text of this person here that the server does not have: kept in the tab, or in a form that keeps no copy. */
const unsent = (who: string) => hasUnsavedDrafts(who) || (who === person() && unsentHere());

export function tell(message: Message) {
  const channel = open();
  channel?.postMessage(message);
  channel?.close();
}

/** Listens to the other tabs, and answers the one that is about to sign out. */
export function listen(on: {
  in: (who: string) => void;
  out: (who: string, asked: boolean) => void;
}) {
  const channel = open();
  if (!channel) return () => undefined;
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === 'in') on.in(data.who);
    else if (data.type === 'out') on.out(data.who, data.asked);
    else if (data.type === 'unsent?' && data.from !== me && unsent(data.who))
      tell({ type: 'unsent!' });
  };
  return () => channel.close();
}

/** Does another tab hold text of this person that the server does not have? A tab the browser has put to
 * sleep does not answer; its text is then kept for them (see `out`). */
export function unsentElsewhere(who: string, wait = 300): Promise<boolean> {
  const channel = open();
  if (!channel) return Promise.resolve(false);
  return new Promise<boolean>((done) => {
    const late = setTimeout(() => done(false), wait);
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type !== 'unsent!') return;
      clearTimeout(late);
      done(true);
    };
    channel.postMessage({ type: 'unsent?', who, from: me } satisfies Message);
  }).finally(() => channel.close());
}
