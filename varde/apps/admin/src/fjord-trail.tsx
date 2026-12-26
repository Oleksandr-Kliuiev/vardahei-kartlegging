// The position measures how many clients have at least one response. It is never
// a response rate: Varde does not know how many people work for a client.
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { drawFjord } from '@varde/ui/fjord';
import { reduced, tween } from '@varde/ui/motion';
import '@varde/ui/fjord.css';
import './fjell.css';
import { Icon } from './icons.js';

function bindTrail(svg: SVGSVGElement) {
  const art = drawFjord(svg, 'round');
  const path = art.querySelector<SVGPathElement>('.road')!;
  // jsdom does not implement the SVG geometry API. All numbers are also plain text.
  if (!path.getTotalLength) return;
  const length = path.getTotalLength();
  const walker = art.querySelector<SVGGElement>('.walker')!;
  const line = art.querySelector<SVGPathElement>('.filledroad')!;
  const parts = ['.leg.a', '.leg.b', '.arm', '.torso'].map((s) =>
    art.querySelector<SVGGElement>(s)!,
  );
  const points = art.querySelector('.points')!;
  const marks = [0.12, 0.32, 0.53, 0.74].map((at) => {
    const pos = path.getPointAtLength(at * length);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(pos.x));
    dot.setAttribute('cy', String(pos.y));
    dot.setAttribute('r', '5.6');
    dot.setAttribute('stroke', 'white');
    dot.setAttribute('stroke-width', '2');
    points.appendChild(dot);
    return { dot, at };
  });
  return (value: number, progress: number) => {
    const pos = path.getPointAtLength(length * Math.min(0.95, value));
    const swing = Math.sin(value * 92) * Math.min(1, (1 - progress) * 8, progress * 8);
    line.style.strokeDashoffset = String(100 - value * 100);
    walker.setAttribute('transform', `translate(${pos.x} ${pos.y - 2})`);
    parts[0]!.style.transform = `rotate(${swing * 25}deg)`;
    parts[1]!.style.transform = `rotate(${-swing * 23}deg)`;
    parts[2]!.style.transform = `rotate(${swing * 17}deg)`;
    parts[3]!.style.transform = `translateY(${-Math.abs(swing) * 2}px)`;
    for (const { dot, at } of marks) dot.setAttribute('fill', at <= value ? '#ffcf78' : '#215967');
    svg.parentElement!.style.setProperty('--x', `${pos.x / 11.2}%`);
    svg.parentElement!.style.setProperty('--y', `${pos.y / 3}%`);
  };
}

function parallax(e: PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== 'mouse' || reduced()) return;
  const box = e.currentTarget.getBoundingClientRect();
  const shift = e.type === 'pointerleave' ? 0 : (e.clientX - box.left) / box.width - 0.5;
  e.currentTarget.style.setProperty('--sky-shift', `${shift * 20}px`);
}

export function FjordTrail({ reached, count }: { reached: number | null; count: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const paint = useRef<ReturnType<typeof bindTrail>>(undefined);
  const current = useRef(0);
  const [replay, setReplay] = useState(0);
  const goal = reached !== null && count > 0 ? reached / count : 0;
  useLayoutEffect(() => {
    const scene = svg.current!;
    paint.current = bindTrail(scene);
    return () => scene.replaceChildren();
  }, []);
  useLayoutEffect(() => {
    const render = paint.current;
    if (!render) return;
    const from = current.current;
    render(from, 0);
    const walk = tween(from, goal, from === goal ? 0 : from ? 850 : 1650, 'gang', (at, p) => {
      current.current = at;
      render(at, p);
    });
    return () => walk.cancel();
  }, [goal, replay]);
  return (
    <div className="fjell-bilete" onPointerMove={parallax} onPointerLeave={parallax}>
      <div className="fjell-utsnitt" aria-hidden="true">
        <svg ref={svg} viewBox="0 0 1120 300" preserveAspectRatio="none" />
        {reached !== null && count > 0 && (
          <span className="fjell-merke">
            {reached} / {count}
          </span>
        )}
      </div>
      {goal > 0 && (
        <button
          type="button"
          className="fjell-omatt"
          title="Spel av rørsla på nytt"
          aria-label="Spel av rørsla på nytt"
          onClick={() => {
            current.current = 0;
            setReplay((n) => n + 1);
          }}
        >
          <Icon name="oppdater" />
        </button>
      )}
    </div>
  );
}
