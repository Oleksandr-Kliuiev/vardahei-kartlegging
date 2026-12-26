import type { ReactNode } from 'react';
import { Icon } from './icons.js';

export function Finn({ children }: { children: ReactNode }) {
  return (
    <div className="finn-felt">
      <Icon name="sok" small />
      {children}
    </div>
  );
}
