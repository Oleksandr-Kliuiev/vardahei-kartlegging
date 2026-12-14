// Small silhouettes across the fjord orient the reader when moving between sections.
// These drawings are decorative. Counts and status always come from the page itself.
import type { IconName } from './icons.js';

function Wood({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-2 0v-14h4V0" fill="#293e4c" />
      <path d="M0-40l-7 15h3l-6 11h4l-6 10h24L6-14h4L4-25h3Z" fill="currentColor" />
      <path d="M0-40l7 15H4l6 11H6l6 10H0Z" fill="#091f35" opacity=".25" />
    </g>
  );
}
function Cabin({ x, y, fill, scale = 1 }: { x: number; y: number; fill: string; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 0v-16l12-10 12 10V0" fill={fill} />
      <path d="M24 0v-16h20V0" fill="#753f38" />
      <path d="M-3-15 12-28h21l14 13H23l-11-9L1-14Z" fill="#233e50" />
      <path d="M-3-15 12-28h21l3 3H12L0-14Z" fill="#fefafa" />
      <path fill="#fff0bd" d="M9-19h5v5H9ZM4-10h5v6H4Zm24 0h5v6h-5Zm9 0h4v6h-4Z" />
      <path d="M15 0v-10h5V0Z" fill="#3a3439" />
    </g>
  );
}
function Landmark({ kind }: { kind: IconName }) {
  switch (kind) {
    case 'tannhjul':
      return (
        <g transform="translate(391 49)">
          <path d="M-4 45 -1 1H1L4 44Z" fill="#ffeccb" />
          <path d="M0 1H1L4 44H0Z" fill="#83a1b6" />
          <g className="vindhjul">
            {[0, 120, 240].map((angle) => (
              <path
                key={angle}
                transform={`rotate(${angle})`}
                fill="#fff7e8"
                stroke="#69879d"
                strokeWidth=".6"
                d="M-1 0 -3 -15 0 -36 2 -9 1 0Z"
              />
            ))}
            <circle r="4" fill="#e86541" />
          </g>
        </g>
      );
    case 'skjold':
      return (
        <g transform="translate(391 94)">
          <path fill="#fff8eb" d="M-12 0l6-50H6l6 50Z" />
          <path fill="#ce5737" d="M-9-29H9l1 11h-20Z M-9-48v-4H9v4Z" />
          <path d="M-8-52v-11l8-6 8 6v11Z M-3 0v-9h6v9Z" fill="#21394b" />
          <path d="M-5-60H5v6H-5Z" fill="#ffda7a" />
          <path className="fyrlys" fill="#ffedaa" d="M-5-60 -157-72 -155-38 -5-54Z" />
        </g>
      );
    case 'flagg':
      return (
        <g transform="translate(393 93)">
          <path d="M0-22v-43" stroke="#26415a" strokeWidth="3" />
          <path d="M1-64q9-6 18-2t18 1l-8 9 8 7q-10 3-19-1t-17 2Z" fill="#ee6943" />
          <path d="M-21 0l4-9h32l6 9ZM-14-10l3-8H9l6 8ZM-10-19l4-7H6l4 7Z" fill="#395161" />
          <path d="M-17-9h32l1 3h-35ZM-11-18H9l2 3h-24ZM-6-26H6l2 3H-8Z" fill="#c2c6be" />
        </g>
      );
    case 'prat':
      return (
        <g>
          <path d="M354 98l19-31h28l21 28Z" fill="#b4512a" />
          <path d="M354 98l19-31 19 30Z" fill="#ffb253" />
          <path d="M372 76l-9 22h16Z" fill="#483737" />
          <path d="M421 89q-9-6 1-17 1 6 4 3 6 11-5 14Z" fill="#ffb253" />
          <path d="M416 91l14-3m-13 0 13 3" stroke="#533331" strokeWidth="3" />
        </g>
      );
    case 'bygg':
      return (
        <>
          <Cabin x={328} y={105} scale={0.7} fill="#efb450" />
          <Cabin x={359} y={99} fill="#ce513e" />
          <Cabin x={408} y={91} scale={0.68} fill="#f2d8ab" />
        </>
      );
    case 'folk':
      return (
        <>
          <Cabin x={359} y={98} scale={1.5} fill="#e1a349" />
          <path d="M365 102h61m-65 4h69" stroke="#e5d5b8" strokeWidth="3" />
        </>
      );
    default:
      return (
        <g>
          <Cabin x={396} y={92} scale={0.75} fill="#d55a39" />
          <Wood x={365} y={99} scale={1.25} />
          <Wood x={385} y={96} scale={0.87} />
        </g>
      );
  }
}
export function Utsyn({ kind }: { kind: IconName }) {
  return (
    <svg
      className="utsyn"
      aria-hidden="true"
      viewBox="0 0 510 136"
      preserveAspectRatio="xMaxYMax meet"
    >
      <g className="utsyn-sky">
        <circle cx="236" cy="44" r="39" fill="var(--sol)" opacity=".18" />
        <circle cx="236" cy="44" r="23" fill="var(--sol)" />
        <circle className="maane" cx="245" cy="36" r="20" fill="var(--sky-1)" />
        <path
          d="M13 32h82q9-10 27-9t23 6q17-4 49 4H13ZM247 18h45q7-6 17-5t15 3q9-2 28 2Z"
          fill="white"
          opacity=".48"
        />
      </g>
      <path
        d="M0 79 55 52 67 56 136 12 180 49 201 43 252 74 283 57 308 61 358 26 380 41 413 16 510 62v47H0Z"
        fill="var(--as-bak)"
      />
      <path
        d="M74 51 136 12 180 49 152 35 145 39 133 28 119 41 116 36ZM311 59l47-33 22 15 33-25 43 21-37-8-7 6-6-3-24 17-20-12-12 9-3-2Z"
        fill="var(--sno)"
      />
      <path
        d="M0 42 65 69 104 53 114 56 136 39 233 90 321 63 354 65 452 27 484 35 510 27v72H0Z"
        fill="var(--as-midt)"
      />
      <path d="M0 54 203 91H0ZM252 91l88-19 75-11 61-18 34 7v51Z" fill="var(--as-fram)" />
      <path d="M0 91h510v45H0Z" fill="var(--fjord-vatn)" />
      <path
        d="M192 97h68m-55 5h47m-30 6h22m-33 7h29m65-14h43m-194 13h28m76 9h15m-181 6h121"
        stroke="#fffaef"
        opacity=".55"
        strokeWidth="1.6"
      />
      <g className="seglar">
        <path d="M263 111l13-27v27Z" fill="#fffaf1" />
        <path d="M278 94l9 17h-9Z" fill="#ffbb65" />
        <path fill="#163950" d="M261 113h29l-5 4h-20Z" />
      </g>
      <path d="M287 117q15-13 40-15l63-12 120-28v74H242Z" fill="var(--holme)" />
      {[318, 337, 349, 434, 450, 464, 488, 501].map((x, i) => (
        <Wood
          key={x}
          x={x}
          y={106 - (x - 318) * 0.16}
          scale={[0.42, 0.79, 0.5, 0.67, 1.1, 0.85, 1.5, 1.1][i]!}
        />
      ))}
      <Landmark kind={kind} />
      <path d="M235 136q72-24 110-25t76-12q32-12 89-10v47Z" fill="currentColor" />
      <path d="M317 136q27-13 58-16t43-9q35-13 92-10v35Z" fill="#082d3d" opacity=".53" />
      <path
        className="fugleflokk"
        d="M161 20q6-2 11 4 2-6 9-6m8 10q4-2 8 2 2-4 7-5m-3-14q5-1 8 3 3-5 9-4"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
