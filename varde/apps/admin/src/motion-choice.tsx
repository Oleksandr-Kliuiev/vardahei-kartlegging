import { useState, useSyncExternalStore } from 'react';
import { setMotion, setTheme, viewTransition, reduced, type MotionMode } from '@varde/ui/motion';
import { Icon, type IconName } from './icons.js';
import { Seg } from './widgets.js';

const KEY = 'varde:rorsle';
type Choice = Exclude<MotionMode, 'full'> | 'system';
const choices = [
  ['system', 'Som systemet', 'Som systemet'],
  ['slow', 'Sakte film (4×)', 'Sakte film'],
  ['reduced', 'Utan rørsle', 'Utan rørsle'],
] as const;

export function storedMotion(): Choice {
  try {
    const value = localStorage.getItem(KEY);
    if (value === 'slow' || value === 'reduced') return value;
  } catch {
    // Private browsing can block storage.
  }
  return 'system';
}

type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'varde:tema';
export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    /* The choice still works for this visit. */
  }
  return 'system';
}

// «Min profil» and the settings page share the same live selection, including in private browsing.
const changes = new EventTarget();
function subscribe(fn: () => void) {
  changes.addEventListener('change', fn);
  return () => changes.removeEventListener('change', fn);
}
const currentTheme = () => (document.documentElement.dataset['theme'] ?? 'system') as Theme;
const currentMotion = () => (document.documentElement.dataset['motion'] ?? 'system') as Choice;
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage may be disabled. */
  }
  changes.dispatchEvent(new Event('change'));
}
function chooseMotion(next: Choice) {
  setMotion(next);
  remember(KEY, next);
}
function chooseTheme(next: Theme) {
  void viewTransition(() => {
    setTheme(next);
    remember(THEME_KEY, next);
  });
}
const themes: [Theme, IconName, string][] = [
  ['system', 'skjerm', 'Som systemet'],
  ['light', 'sol', 'Lys'],
  ['dark', 'mane', 'Mørk'],
];
export function ThemeSwitch() {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  return (
    <div className="seg tema" role="group" aria-label="Tema">
      {themes.map(([t, icon, label]) => (
        <button
          key={t}
          type="button"
          aria-pressed={theme === t}
          aria-label={label}
          title={label}
          onClick={() => chooseTheme(t)}
        >
          <Icon name={icon} small />
        </button>
      ))}
    </div>
  );
}

export function DisplaySettings() {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  const motion = useSyncExternalStore(subscribe, currentMotion);
  const [replay, play] = useState(0);
  return (
    <div className="inn-vising">
      <section className="kort" aria-labelledby="inn-utsjanad">
        <h2 id="inn-utsjanad">Utsjånad</h2>
        <div className="inn-tema" role="group" aria-label="Fargetema">
          {themes.map(([t, icon, label]) => (
            <button key={t} type="button" aria-pressed={theme === t} onClick={() => chooseTheme(t)}>
              <span className={`inn-prove ${t}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                <Icon name={icon} small />
                {label}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="kort" aria-labelledby="inn-rorsle">
        <h2 id="inn-rorsle">Rørsle</h2>
        <Seg
          label="Fart på rørsla"
          options={choices.map(([v, t]) => [v, t] as const)}
          value={motion}
          onChange={chooseMotion}
        />
        <div className="inn-test">
          <div key={motion + replay} className="inn-spor" aria-hidden="true">
            <i />
            <span>
              <Icon name="flagg" small />
            </span>
          </div>
          <button
            type="button"
            className="btn sm"
            onClick={() => play((n) => n + 1)}
            disabled={reduced()}
          >
            <Icon name="oppdater" small />
            Spel av på nytt
          </button>
        </div>
        <p className="inn-hint">«Som systemet» følgjer valet om redusert rørsle på eininga di.</p>
      </section>
    </div>
  );
}

export function MotionChoice() {
  const choice = useSyncExternalStore(subscribe, currentMotion);
  return (
    <label className="rorsle-val" title="Rørsle">
      <svg
        viewBox="0 0 24 24"
        className="icon"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12h4l3-8 5 16 3-8h5" />
      </svg>
      <span aria-hidden="true">{choices.find(([key]) => choice === key)?.[2]}</span>
      <select
        aria-label="Rørsle"
        value={choice}
        onChange={(event) => chooseMotion(event.target.value as Choice)}
      >
        {choices.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
