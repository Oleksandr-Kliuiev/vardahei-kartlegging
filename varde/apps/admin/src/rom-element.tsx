import type { ReactNode } from 'react';
import { Icon } from './icons.js';

export function Monogram({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toLocaleUpperCase('nb');
  const colour = Array.from(name).reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  return (
    <i className="rad-symbol" aria-hidden="true" data-farge={colour} data-monogram={initials} />
  );
}
export function Finn({ children }: { children: ReactNode }) {
  return (
    <div className="finn-felt">
      <Icon name="sok" small />
      {children}
    </div>
  );
}
