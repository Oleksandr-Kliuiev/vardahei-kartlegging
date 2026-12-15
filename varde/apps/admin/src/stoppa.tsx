// What a tab shows when its work has to stop: the session ended while nobody was here, the person signed
// out or another account signed in in another tab, or the account has no access. One way on, and a plain
// word about text that waits (14.12: these tabs said «Du har ikkje tilgang» and deleted it).
import { useEffect, useState } from 'react';
import { chooseAccount } from './api.js';
import { clearSession, hasUnsavedDrafts, pauseSession } from './draft-session.js';

export type Why = 'ended' | 'out' | 'other' | 'forbidden';

// The server sends a page without a session to the sign-in, and back to this address.
const again = () => window.location.reload();
const SAYS: Record<Why, { title: string; text: string; button: string; go: () => void }> = {
  ended: {
    title: 'Økta er avslutta',
    text: 'Varde loggar deg ut når det har gått ei stund utan bruk.',
    button: 'Logg inn',
    go: again,
  },
  out: {
    title: 'Du er logga ut',
    text: 'Du logga ut i ei anna fane.',
    button: 'Logg inn',
    go: again,
  },
  other: {
    title: 'Ein annan konto er logga inn',
    text: 'Varde er opna med ein annan konto i ei anna fane.',
    button: 'Vel konto',
    go: chooseAccount,
  },
  forbidden: {
    title: 'Du har ikkje tilgang',
    text: 'Kontakt Vardahei IT om du treng tilgang.',
    button: 'Last inn på nytt',
    go: again,
  },
};

export interface Stop {
  why: Why;
  /** They signed out and know that unsent text goes. */
  forget: boolean;
  /** Something on the page had no copy in the tab (`hasNoCopy`) and went with it, and nobody was asked. */
  lost: boolean;
}

/** `who`: the person the tab worked for. */
export function Stoppa({ why, who, forget, lost }: Stop & { who: string }) {
  const [kept, setKept] = useState(false);
  useEffect(() => {
    // After the editors on the page have put their text away (their own clean-up runs first).
    setKept(!forget && hasUnsavedDrafts(who));
    if (forget) clearSession(who);
    else pauseSession();
  }, [forget, who]);
  const says = SAYS[why];
  return (
    <main className="stoppa">
      <h1>{says.title}</h1>
      <p>{says.text}</p>
      {kept && (
        <p>
          Det du har skrive, men ikkje fått lagra, ligg i denne fana i inntil åtte timar. Logg inn
          her med same konto, så kjem det attende.
        </p>
      )}
      {lost && (
        <p>Eit skjema som stod ope her, blei ikkje lagra, og det du skreiv i det, er borte.</p>
      )}
      <button type="button" className="btn primary" onClick={says.go}>
        {says.button}
      </button>
    </main>
  );
}
