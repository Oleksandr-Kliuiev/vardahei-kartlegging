// Original vector artwork from Varde Motion. The survey supplies its own terrain, walker
// and camera. Only geometric constants enter the SVG, never round, survey or client data.
const route =
  'M383 294 C458 278 499 302 530 275 S491 244 578 238 S717 245 746 221 S667 184 770 178 S885 192 924 163 S855 141 946 128 Q1000 119 1025 105';
const pine = (x: number, y: number, h: number, col: string) =>
  `<use href="#pine" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(h / 100).toFixed(2)})" fill="${col}"/>`;
function artwork(round: boolean) {
  let seed = 420;
  function rng() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function bank(x: number, y: number, dx: number, dy: number, n: number, h: number, c: string) {
    return Array.from({ length: n }, (_, i) => {
      const t = (i + rng()) / n;
      return pine(x + dx * t, y + dy * t + 2 * rng(), h * (0.32 + 0.68 * rng()), c);
    }).join('');
  }
  const strokes = Array.from({ length: 48 }, (_, i) => {
    const x = i < 24 ? 567 + rng() * 67 : 265 + rng() * 467;
    return `<path d="M${x | 0} ${(187 + rng() * 112) | 0}h${(4 + rng() * 44) | 0}" stroke="${i < 24 ? '#fff6ce' : '#f1feff'}" opacity="${0.15 + rng() * 0.64}"/>`;
  }).join('');
  const sparks = Array.from(
    { length: 53 },
    () =>
      `<circle cx="${(320 + rng() * 795) | 0}" cy="${(rng() * 122) | 0}" r="${0.4 + rng() * 1.1}" fill="#fff" opacity="${0.3 + rng() * 0.65}"/>`,
  ).join('');
  const rocks = !round
    ? ''
    : Array.from({ length: 36 }, () => {
        const x = 414 + 710 * rng(),
          y = 304 + rng() * 112 - (x - 415) * 0.218;
        return `<path transform="translate(${x | 0} ${y | 0}) scale(${0.3 + rng()})" d="M-5 1 0-4 5-3 10 1Z" fill="${rng() > 0.5 ? '#76a495' : '#143e46'}" opacity=".54"/>`;
      }).join('');
  const hillside = round
    ? `
    <path d="M369 300 447 270 579 256 656 225 697 208 783 193 883 140 920 151 964 140 1002 107 1046 93 1090 112 1156 72V322H360Z" fill="url(#forest)"/>
    ${bank(626, 241, 122, -44, 39, 32, '#316e69') + bank(741, 200, 112, -37, 26, 51, '#265d62') + bank(816, 180, 75, -30, 27, 41, '#275962') + bank(1058, 121, 67, -16, 12, 55, '#244f55')}
    <path d="M285 314 356 268 409 287 494 267 511 248 548 233 613 235 686 221 723 196 761 176 807 173 862 162 903 143 922 132 953 121 990 110 1020 96 1046 95 1076 106 1132 98V330H285Z" fill="url(#slope)"/>
    <path fill="#8cb089" d="m684 225 63-45 39-6 34 2 77-27 6-6 27-15 20-7 42-14 28-11 26-1 38 12-54-3-74 21 2 6-52 20-82 36-42-4-47 16zM365 304l61-22 44-13 21-2 25-23 41-12 73 3-94 14-11 19-34 11z"/>
    <path fill="#1d5060" d="m827 281 72-60 45-25 20-53 50-18 22-23 30-2 66 8v222H754Z"/>
    <path fill="#497377" d="m924 243 37-83-30 9 32-42 37-19 38-9 15 4-25 6-41 24-15 45-17 10-3 28z"/>
    <path fill="#69928b" d="m1000 108-40 18-12 28 24-22 19-6-15 38 27-43 33-18z"/>
    ${rocks}
    ${bank(558, 281, 89, -29, 12, 34, '#23575d') + bank(613, 315, 156, -38, 26, 55, '#174e58') + bank(777, 245, 88, -18, 16, 32, '#174e58')}
    <path d="M290 313 476 292 637 308 704 284 795 257 813 267 934 225 982 241 1087 157 1151 151V336H280Z" fill="#1c505a"/>
    ${bank(783, 273, 127, -38, 33, 46, '#1c505a') + bank(904, 257, 189, -73, 35, 67, '#1c505a') + pine(1058, 213, 81, '#174652') + pine(1103, 190, 135, '#10414c')}
    <path d="M710 325 869 281 957 284 1028 216 1154 175V326Z" fill="#113c49"/>
    ${bank(891, 318, 231, -109, 46, 92, '#113c49') + pine(1077, 292, 156, '#0e3543') + pine(1004, 303, 138, '#0d3845') + pine(868, 322, 94, '#133f4b')}
    <path d="M0 307v-37L230 210 318 258 363 269 423 286 446 304Z" fill="#1f5460"/>
    ${bank(317, 285, 103, 5, 20, 63, '#1f5460') + pine(371, 303, 120, '#16495b') + pine(406, 303, 90, '#173f4a')}
  `
    : '';
  const trail = round
    ? `
    <g fill="none" stroke-linecap="round">
      <path d="${route}" stroke="#123644" opacity=".32" stroke-width="6"/>
      <path class="road" d="${route}" stroke="white" stroke-width="3" stroke-dasharray="3 8"/>
      <path class="filledroad" d="${route}" stroke="#ffcf78" stroke-width="4.3" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>
    </g>
    <g class="points"></g>
    <g transform="translate(1030 95)">
      <path d="M-4 1v-68" stroke="#334956" stroke-width="3"/>
      <path class="pennant" d="M-3-67Q11-73 22-67L38-68 30-58 38-51Q25-48 13-52L-3-49Z" fill="#f0522b"/>
      <path d="M-3-66Q8-72 19-67L25-66 22-59 8-64-3-62Z" fill="#ff9060"/>
      <g class="stones"><use href="#stone" transform="scale(1.35)"/><use href="#stone" transform="translate(-3 -14) scale(.98 .92)"/><use href="#stone" transform="translate(3 -24) scale(.68 .69)"/><use href="#stone" transform="translate(1 -31) scale(.4 .55)"/></g>
    </g>
    <g class="walker"><g class="figure" stroke-linecap="round" stroke-linejoin="round">
      <ellipse rx="13" ry="3.2" cy="1" fill="#113642" opacity=".36"/>
      <g class="leg a"><path d="m0-18-6 9-1 8h4" stroke="#102e40" fill="none" stroke-width="4"/></g>
      <g class="leg b"><path d="m0-18 6 7 2 10h4" stroke="#173345" fill="none" stroke-width="4"/></g>
      <g class="torso">
        <path d="M-6-33q4-4 9 0l3 16H-7Z" fill="#ff7137" stroke="#873325"/>
        <path d="M-9-32q-6 1-6 14l9 1 1-14Z" fill="#214556" stroke="#152e39"/><path stroke="#e2ab62" d="M-15-24h8" stroke-width="2"/>
        <path d="M0-34q-6-8 2-10l5 1 2 7-4 3Z" fill="#fac39b"/>
        <path d="M-5-38q-3-10 6-10 7 0 7 8Z" fill="#d93f22"/><path d="m-5-39 14-2" stroke="#ff8233" stroke-width="3.4"/>
        <g class="arm"><path d="m13-29 3 28" stroke="#193845" stroke-width="1.8"/><path d="m0-29 6 6 7-3" fill="none" stroke="#fb9b3c" stroke-width="5"/><circle cx="13" cy="-26" r="2.3" fill="#243744"/></g>
      </g>
    </g></g>
  `
    : '';
  return `<g xmlns="http://www.w3.org/2000/svg" class="fjord">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="var(--heaven)"/><stop offset=".54" stop-color="var(--horizon)"/><stop offset="1" stop-color="var(--mist)"/></linearGradient>
      <radialGradient id="glow"><stop stop-color="#ffdf9d" stop-opacity=".68"/><stop offset="1" stop-color="#ffdf9d" stop-opacity="0"/></radialGradient>
      <linearGradient id="sea" x2=".05" y2="1"><stop stop-color="#b6e4e9"/><stop offset=".3" stop-color="#68b2c3"/><stop offset="1" stop-color="#197a9a"/></linearGradient>
      <linearGradient id="ridge" x2=".1" y2="1"><stop stop-color="#486f89"/><stop offset="1" stop-color="#9dc8d0"/></linearGradient>
      <linearGradient id="face" x2=".6" y2=".8"><stop stop-color="#7faaba"/><stop offset="1" stop-color="#2f6382"/></linearGradient>
      <linearGradient id="forest" x2="0" y2="1"><stop stop-color="#468278"/><stop offset="1" stop-color="#104857"/></linearGradient>
      <linearGradient id="slope" x2=".7" y2="1"><stop stop-color="#71ad89"/><stop offset=".58" stop-color="#357b70"/><stop offset="1" stop-color="#144655"/></linearGradient>
      <g id="pine"><path d="M-2 2v-18l-19 4 9-16-7 1 9-17-5 2 9-18-5 1 7-17-4 2 8-26 8 26-4-2 7 17-5-1 9 18-5-2 9 17-7-1 9 16-19-4V2Z"/><path d="M0-99v89l19-2-8-15 7 1-9-17 5 1-9-18 5 2-7-18 4 2Z" fill="#062433" opacity=".2"/></g>
      <g id="house"><path fill="#b6442d" d="M0 0v-12l8-8 8 8V0z"/><path fill="#873626" d="M16-12h20V0H16z"/><path d="M-3-11 8-22h20l11 11H16L8-18l-8 8Z" fill="#233f4a"/><path d="M-2-11 8-21 18-11" stroke="#fff5dd" stroke-width="2" fill="none"/><path fill="#ffdda3" d="M5-9h5v5H5zm15 0h4v5h-4zm8 0h4v5h-4z"/></g>
      <g id="stone"><path fill="#304552" d="M-18-4-13-10 9-12 17-8 20-2 12 1-14 1Z"/><path fill="#778d92" d="M-18-4-13-10 9-12 17-8 9-7-6-6-11-3Z"/><path fill="#c8d6cc" d="M-13-10 9-12 14-10-6-8Z"/></g>
    </defs>
    <path fill="url(#sky)" d="M0 0H1120V300H0z"/>
    <g class="stars">${sparks}</g>
    <g class="solar">
      <circle cx="588" cy="79" r="135" fill="url(#glow)"/><circle cx="588" cy="79" r="34" fill="var(--solar)"/>
      <circle class="lunar" cx="602" cy="69" r="29" fill="var(--heaven)"/>
    </g>
    <g class="clouds" fill="#fffdf4">
      <path d="M260 58q15-5 39-4 11-12 37-9 30-26 65 0 36-5 48 6 42 0 52 7zM484 89q10-4 41-5 6-9 32-6 7 6 24 7l28 4zM796 37l62-5 29-7 10 1 14-6q23-6 39 9 25-4 46 5l81 3zM598 46l45-6 31 2 36 4z" opacity=".55"/>
      <path d="M379 69h122l-68 3zM891 52h138l-69 3zM486 95h92l-42 2zM721 18h53l-38 2z" opacity=".7"/>
    </g>
    <g class="art">
    <g class="far">
      <path fill="#b4ccd3" d="M0 105 126 69 208 115 266 90 351 108 400 76 415 85 447 70 495 108 528 97 580 133 640 89 660 93 730 65 822 85 853 73 884 89 953 42 985 73 1010 61 1170 111V222H0Z"/>
      <path fill="#fffcee" d="m357 104 43-28 15 9 32-15 48 38-34-17 6 11-23-17-6 9-8-6-12 9-17-13zM895 82l58-40 34 34-25-11-1 8-16-12-14 8 4-8z"/>
      <path fill="url(#ridge)" d="M514 174 606 128 642 98 664 89 690 67 702 70 749 27 766 44 783 49 809 80 823 76 851 99 864 110 898 119 995 175V200H487Z"/>
      <path fill="url(#face)" d="m749 27 18 17 16 5 26 31 14-4 41 34 34 9 35 45-142 10-60 6 27-47-23 11 17-35-5-23 12-2-10-25z"/>
      <path fill="#d6e5e9" d="m749 27-46 43-14-3-25 22-24 11-41 35 44-24-5 11 36-24 14 1 21-16-8 18 26-28 9-8 13-6 5 14 19 20-6-20 24 18-6-13 22 9 18 3-21-17-21-24-16-5z"/>
      <path fill="#fffaf1" d="m749 27-46 43-14-3-24 21-21 10 30-9 16-14-2 8 30-9-5-2 23-15-6 11 20-21 4 7 13-1 16 8-16-17zM750 50l-16 28-11 9-13 22 20-18 13-8-3-3zM796 80l20 11 7-15 28 23-28-11-5 13z"/>
      <path fill="#3e6c81" opacity=".55" d="m836 103-10-7 17 24 24 13 24 10ZM769 85l8 29 36 18-21-19 30 10-32-27 8 16zm-55 6-15 11-10 17-34 17 29-5z"/>
      <path fill="#77a6b6" d="M0 84 277 71 330 104 357 98 370 111 386 106 429 136 447 121 468 128 506 111 526 130 548 137 592 164 640 153 663 140 694 132 716 136 742 147 778 150 819 122 878 100 892 87 934 72 958 73 1003 48 1023 67 1051 62 1160 88V200H0Z"/>
      <path fill="#d9eff1" d="m481 122 25-11 17 16-15-5 2 9-11-13zm464-42 59-32 28 21-24-9 6 11-18-8-17 12 5-9z"/>
      <path fill="#477f9b" d="M0 103 367 110 425 152 461 131 487 141 491 149 538 158 561 173 591 179 638 158 672 156 732 132 769 127 780 114 793 113 864 84 894 102 917 99 1008 71 1150 51V197H0Z"/>
      <path fill="#326989" d="m705 161 41-28 33-14-2 12 24-20 59-21-25 21 46-12 5-6 54 19-44 48-97 34H591Z"/>
    </g>
    <path d="M0 179H1120V324H0Z" fill="url(#sea)"/>
    <g class="ripples">${strokes}</g>
    <g class="middle">
      <path fill="#355f73" d="M-20 123 226 101 330 128 386 153 401 152 446 172 503 177 548 190 414 192l76 9 43 10H-20Z"/>
      <path d="M582 185 649 167 720 171 788 139 871 119 916 124 959 97 1003 100 1110 76 1160 94V202H775L683 194 631 188Z" fill="#2d6375"/>
      <path d="M598 200 673 178 758 166 826 143 901 154 982 115 1130 105V193L711 198Z" fill="#245869"/>
      ${bank(602, 200, 155, -33, 36, 14, '#245869') + bank(333, 154, 191, 34, 36, 25, '#355f73')}
      <path fill="#285864" d="M0 128 257 120 338 146 378 184 417 199 465 216 510 222 517 230H0Z"/>
      <path d="M316 222q54-36 95-27l56 16 33 4 32 7h-216" fill="#5f8e72"/>
      ${bank(366, 186, 104, 31, 20, 33, '#205363')}
      <use href="#house" transform="translate(443 214) scale(.7)"/><use href="#house" transform="translate(487 219) scale(.45)"/>
      <path d="M425 224h99l-48 4zM602 202h136l-65 3z" fill="#d1ebe2"/>
    </g>
    <g transform="translate(558 215)"><g class="sail"><path d="M-9 0H8L4 4H-5Z" fill="#203e58"/><path d="M0-22V-1H-7ZM2-16V-1H8Z" fill="#fff9e1"/><path d="M-15 5h31l-25 1Z" fill="#e7fbff"/></g></g>
    ${hillside}
    </g>
    <g class="birds" stroke="var(--birds)" fill="none" stroke-linecap="round" stroke-width="1.6">
      <path d="M501 44q5-3 10 3 3-6 10-6M472 58q5-2 8 2 3-5 9-5M526 28q3-1 6 2 3-4 7-4"/>
    </g>
    ${trail}
  </g>`;
}

/** At night the land keeps `--lys` of its light (fjord.css). Each colour is mixed with black by itself: Safari does
 * not draw a CSS `filter` on a part of an SVG, so there the hills stayed in daylight under the moon (23.12). */
function dimmed(art: string): string {
  const mix = (part: string) =>
    part.replace(/#(?:[0-9a-f]{6}|fff)(?=")/gi, (c) => `color-mix(in srgb,${c} var(--lys),#000)`);
  const cut = ['<linearGradient id="sea"', '<g id="stone">', '<g class="art">', '<g class="birds"'];
  const [land, stone, view, sky] = cut.map((mark) => art.indexOf(mark)) as [
    number,
    number,
    number,
    number,
  ];
  return (
    art.slice(0, land) +
    mix(art.slice(land, stone)) +
    art.slice(stone, view) +
    mix(art.slice(view, sky)) +
    art.slice(sky)
  );
}

/** The picture as text, for a page the server draws itself (apps/api/src/home/fjord.ts). */
export const fjordMarkup = (): string =>
  dimmed(artwork(false))
    .replace(/\n\s*/g, '\n')
    .replace(/ xmlns="[^"]*"/, '');

/** A browser from before 2023 would paint a mixed colour black: it gets the day's colours at night too. */
const canMix = () =>
  typeof CSS === 'undefined' ||
  !CSS.supports ||
  CSS.supports('color', 'color-mix(in srgb,#fff 50%,#000)');

let serial = 0;
/** Scope paint servers and <use> references to this instance, even during a page transition. */
export function drawFjord(parent: SVGSVGElement, view: 'round' | 'survey'): SVGGElement {
  const prefix = `fjord-${++serial}-`;
  const art = artwork(view === 'round');
  const source = (canMix() ? dimmed(art) : art)
    .replaceAll('id="', 'id="' + prefix)
    .replaceAll('url(#', 'url(#' + prefix)
    .replaceAll('href="#', 'href="#' + prefix);
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const group = document.importNode(doc.documentElement, true) as unknown as SVGGElement;
  parent.appendChild(group);
  return group;
}
