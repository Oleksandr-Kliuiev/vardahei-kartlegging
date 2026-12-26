// A page, or a large part of one, whose file is fetched when it is opened.
import { lazy, useCallback, useEffect, useState, type ComponentType } from 'react';

// Keep I dag and navigation available if a later download fails: no connection for a moment, or a new
// release that took its files. The page comes with a reload, which also brings the styles and the new
// release, but only when Varde answers: the browser's own error page would take the rest away. It comes by
// itself when the connection is back, or when the person opens the page again (14.12: the failure stayed).
export function pageOnDemand<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let seen = false;
  function Missing() {
    const [down, setDown] = useState(false);
    const again = useCallback(async () => {
      const answers = await fetch('/health', { cache: 'no-store' }).then(
        () => true,
        () => false,
      );
      if (answers) window.location.reload();
      else setDown(true);
    }, []);
    useEffect(() => {
      const retry = () => void again();
      // Met again on a later visit. A new failure waits for the person, so this never goes in circles.
      if (seen) retry();
      window.addEventListener('online', retry);
      return () => {
        window.removeEventListener('online', retry);
        setTimeout(() => (seen = true)); // Not between the two runs of StrictMode.
      };
    }, [again]);
    return (
      <section className="kort del" role="alert">
        <p>
          {down
            ? 'Får framleis ikkje kontakt med Varde. Sida kjem når nettet er tilbake.'
            : 'Vi fekk ikkje lasta inn sida. Sjekk sambandet og prøv igjen.'}
        </p>
        <button type="button" className="btn" onClick={() => void again()}>
          Prøv igjen
        </button>
      </section>
    );
  }
  let ready: ComponentType<Props> | undefined;
  const fetched = async () => (ready = await load());
  const Later = lazy(async () => {
    try {
      return { default: await fetched() };
    } catch {
      return { default: Missing };
    }
  });
  // A page that is here already is shown at once: React holds a fallback for 300 ms once it has been shown, also
  // for a file that came long before. The choice stands for as long as the page does.
  function OnDemand(props: Props) {
    const [Page] = useState<ComponentType<Props>>(() => ready ?? Later);
    return <Page {...props} />;
  }
  return Object.assign(OnDemand, { load: fetched });
}
