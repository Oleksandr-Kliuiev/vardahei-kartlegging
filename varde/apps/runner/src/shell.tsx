// Frame around every runner screen: logo and language at the top, the landscape under, and the action bar at the bottom.
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { Lang } from '@varde/schema/template/texts';
import { reduced, setMotion, setTheme, viewTransition } from '@varde/ui/motion';
import { ui } from './i18n/ui.js';
import { Icon } from './icons.js';
import type { Landscape } from './landscape/landscape.js';
import { LandscapeView } from './landscape/view.js';
import logo from './logo.png';
import { useFlip } from './motion-hooks.js';

const NAMES: Record<Lang, string> = { nn: 'Nynorsk', nb: 'Bokmål', en: 'English' };

/** Choices apply to this page only. A respondent's preferences never touch the draft. */
function Display({ lang }: { lang: Lang }) {
  const [dark, setDark] = useState(
    () =>
      document.documentElement.dataset['theme'] === 'dark' ||
      (!document.documentElement.dataset['theme'] &&
        !!window.matchMedia?.('(prefers-color-scheme: dark)').matches),
  );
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

export function Shell({
  lang,
  languages,
  setLang,
  locked,
  badge,
  onLand,
  children,
}: {
  lang: Lang;
  languages?: readonly Lang[];
  setLang?: (l: Lang) => void;
  locked?: boolean;
  badge?: string;
  onLand: (land: Landscape | null) => void;
  children: ComponentChildren;
}) {
  return (
    <>
      <header class="topbar">
        <span class="logo-plate">
          <img class="logo" src={logo} alt="Vardahei IT" width={120} height={24} />
        </span>
        {badge && <span class="chip warn">{badge}</span>}
        <Display lang={lang} />
        {languages && languages.length > 1 && setLang && (
          <div class="seg sprak" role="group" aria-label={ui(lang, 'sprak')}>
            {languages.map((l) => (
              <button
                type="button"
                id={`sprak-${l}`}
                disabled={locked}
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
              >
                {NAMES[l]}
              </button>
            ))}
          </div>
        )}
      </header>
      <LandscapeView onReady={onLand} />
      {children}
    </>
  );
}

export interface BarButton {
  id: string;
  label: string;
  kind: 'back' | 'skip' | 'next';
  disabled?: boolean;
  busy?: boolean;
  full?: boolean;
  onClick: () => void;
}

/** Bottom bar: Back, Skip, Next. Buttons glide (FLIP) when the set changes; Next wakes up when it becomes possible. */
export function ActionBar({
  buttons,
  hidden,
  lang,
}: {
  buttons: BarButton[];
  hidden: boolean;
  lang: Lang;
}) {
  const root = useRef<HTMLElement>(null);
  const key = buttons.map((b) => b.id).join('|');
  useFlip(root, key);
  // «Send svara» takes the place of «Vidare» after the last question. A click on it that follows a click on
  // «Vidare» within 450 ms is the second half of a double tap, not a decision to send: it is ignored.
  const lastNext = useRef(-Infinity);
  const guard = (b: BarButton) => () => {
    const now = performance.now();
    if (b.id === 'send' && now - lastNext.current < 450) return;
    if (b.id !== 'send') lastNext.current = b.kind === 'next' ? now : -Infinity;
    b.onClick();
  };
  return (
    <nav
      class="handling"
      ref={root}
      aria-label={ui(lang, 'navigasjon')}
      data-skjult={hidden ? 'true' : 'false'}
    >
      <div class="handling-inn">
        {buttons.map((b) =>
          b.kind === 'back' ? (
            <button
              key={b.id}
              type="button"
              class="btn ghost tilbake"
              id={b.id}
              data-flip={b.id}
              aria-label={b.label}
              disabled={b.disabled}
              onClick={guard(b)}
            >
              <Icon name="bak" small />
              <span class="lbl">{b.label}</span>
            </button>
          ) : b.kind === 'skip' ? (
            <button
              key={b.id}
              type="button"
              class="linkbtn"
              id={b.id}
              data-flip={b.id}
              disabled={b.disabled}
              onClick={guard(b)}
            >
              {b.label}
            </button>
          ) : (
            <button
              key={b.id}
              type="button"
              class={`btn primary neste${b.full ? ' full' : ''}`}
              id={b.id}
              data-flip={b.id}
              disabled={b.disabled}
              aria-busy={b.busy ? 'true' : undefined}
              onClick={guard(b)}
            >
              {b.busy && <span class="spinn" aria-hidden="true" />}
              <span class="lbl">{b.label}</span>
              {!b.busy && <Icon name="fram" small />}
            </button>
          ),
        )}
      </div>
    </nav>
  );
}
