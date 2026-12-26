// The landscape behind the heading of «I dag» (portal concept of 23.12): the same fjord as on a round's page,
// cropped to a low band. Decorative: what it says stands in the text over it.
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { drawFjord } from '@varde/ui/fjord';
import '@varde/ui/fjord.css';
import './landskap.css';

export function Landskap({ children }: { children: ReactNode }) {
  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const scene = svg.current!;
    const art = drawFjord(scene, 'round');
    // Nobody walks here: how far a round has come stands beside the round.
    art.querySelector('.walker')?.remove();
    return () => scene.replaceChildren();
  }, []);
  return (
    <header className="landskap">
      <svg ref={svg} viewBox="0 0 1120 300" aria-hidden="true" />
      <div className="landskap-tekst">{children}</div>
    </header>
  );
}
