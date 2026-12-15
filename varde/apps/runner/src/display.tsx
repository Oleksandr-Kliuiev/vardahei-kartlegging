import { useEffect, useState } from 'preact/hooks';
import type { Lang } from '@varde/schema/template/texts';
import { reduced, setMotion, setTheme, viewTransition } from '@varde/ui/motion';
import { ui } from './i18n/ui.js';

/** Choices apply to this page only. A respondent's preferences never touch the draft. */
export function Display({ lang }: { lang: Lang }) {
  const shown = () =>
    document.documentElement.dataset['theme'] === 'dark' ||
    (!document.documentElement.dataset['theme'] &&
      !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const [dark, setDark] = useState(shown);
  // Until somebody chooses here, the page follows the device, and so does the button.
  useEffect(() => {
    const device = window.matchMedia?.('(prefers-color-scheme: dark)');
    const follow = () => setDark(shown);
    device?.addEventListener?.('change', follow);
    return () => device?.removeEventListener?.('change', follow);
  }, []);
  const [still, setStill] = useState(reduced);
  const theme = ui(lang, dark ? 'lystTema' : 'morktTema');
  const motion = ui(lang, still ? 'startRorsle' : 'stoppRorsle');
  return (
    <div class="vising">
      <button
        type="button"
        aria-label={theme}
        title={theme}
        onClick={() => {
          void viewTransition(() => {
            setTheme(dark ? 'light' : 'dark');
            setDark(!dark);
          });
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
        >
          {dark ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
            </>
          ) : (
            <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        aria-label={motion}
        title={motion}
        onClick={() => {
          setMotion(still ? 'full' : 'reduced');
          setStill(!still);
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
        >
          {still ? <path d="M7 4v16l12-8Z" /> : <path d="M2 12h4l3-8 5 16 3-8h5" />}
        </svg>
      </button>
    </div>
  );
}
