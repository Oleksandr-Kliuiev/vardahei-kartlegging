// «Min profil» at the foot of the menu (portal concept of 23.12): what one person chooses for this portal —
// points or words, theme and motion — and signing out. These stood on every page before, in a top line.
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.js';
import { MotionChoice, ThemeSwitch } from './motion-choice.js';
import { VurderingBrytar } from './sprak-val.js';

export function Profil({
  name,
  connected,
  onLogout,
}: {
  name: string | null;
  connected: boolean;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    const press = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', press);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', press);
    };
  }, [open]);
  const initials = (name ?? 'V')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className="profil" ref={box}>
      {open && (
        <div className="profil-meny" role="group" aria-label="Min profil" id="min-profil">
          <VurderingBrytar />
          <div className="profil-rad">
            <span aria-hidden="true">Tema</span>
            <ThemeSwitch />
          </div>
          <div className="profil-rad">
            <span aria-hidden="true">Rørsle</span>
            <MotionChoice />
          </div>
          <button type="button" className="btn" onClick={onLogout}>
            <Icon name="loggut" small />
            Logg ut
          </button>
        </div>
      )}
      <div className="sanntid" role="status" data-paa={connected ? '' : undefined}>
        <span className={connected ? 'live-dot' : 'live-dot av'} aria-hidden="true" />
        <span>{connected ? 'Oppdatert i sanntid' : 'Koplar til sanntid …'}</span>
      </div>
      <button
        type="button"
        className="meg"
        ref={button}
        aria-expanded={open}
        aria-controls={open ? 'min-profil' : undefined}
        title="Min profil"
        onClick={() => setOpen(!open)}
      >
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="meg-namn">{name ?? 'Du er logga inn'}</span>
        <span className="sr-only">: min profil</span>
      </button>
    </div>
  );
}
