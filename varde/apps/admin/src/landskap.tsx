// The landscape behind the heading of «I dag» (portal concept of 23.12): the same fjord as in the survey, cropped to a
// low band. When nothing is left the view rises to the summit, where the hiker stands by the flag. Decorative: what it
// says stands in the text over it.
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { drawFjord } from '@varde/ui/fjord';
import '@varde/ui/fjord.css';
import './landskap.css';

export function Landskap({ framme = false, children }: { framme?: boolean; children: ReactNode }) {
  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const scene = svg.current!;
    const art = drawFjord(scene, 'round');
    // How far a round has come stands beside the round: here the hiker is only seen when the day is done.
    art.querySelector('.walker')?.setAttribute('transform', 'translate(1001 109)');
    art.querySelector('.filledroad')?.setAttribute('stroke-dashoffset', '0');
    return () => scene.replaceChildren();
  }, []);
  return (
    <header className={framme ? 'landskap framme' : 'landskap'}>
      <svg ref={svg} viewBox="0 0 1120 300" aria-hidden="true" />
      <div className="landskap-tekst">{children}</div>
    </header>
  );
}
