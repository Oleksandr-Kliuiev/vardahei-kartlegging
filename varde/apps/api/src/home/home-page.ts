// Front page of Varde (decision of 13.10): server-rendered HTML in Nynorsk, no SPA, no external requests. The
// same frame serves every page the server draws for a person: a sign-in that failed, an address that does not
// exist, an old survey link. The fjord, the colours and the typeface are those of the survey (@varde/ui), carried
// inside the page. No respondent data.
import { createHash } from 'node:crypto';
import { FJORD_SVG } from './fjord.js';
import { FONT_WOFF2_BASE64 } from './font.js';
import { LOGO_PNG_BASE64 } from './logo.js';

/** The typeface for a page that has no other file; needs `font-src data:`. */
export const FONT_FACE = `@font-face { font-family: "Varde Tekst"; font-weight: 400 800; font-display: block; src: url(data:font/woff2;base64,${FONT_WOFF2_BASE64}) format("woff2"); }`;
export const FONT_FAMILY = '"Varde Tekst", "Segoe UI", system-ui, -apple-system, sans-serif';

const DARK = `
  --bg: #0d1b26; --surface: #172936; --ink: #d5e3ee; --strong: #f3f8fb; --muted: #adc2d1; --line: #304858;
  --accent: #5fb0d3; --accent-ink: #08161d; --logo-filter: invert(1) hue-rotate(180deg) brightness(1.15); color-scheme: dark;
  --heaven: #102340; --horizon: #466287; --mist: #1d3c50; --solar: #f4ffff; --birds: #accee2; --night: 1; --lys: 62%;`;
const STYLE = `
${FONT_FACE}
:root {
  --bg: #f4f7fa; --surface: #fff; --ink: #304a5c; --strong: #182f43; --muted: #53697b; --line: #dbe5ed;
  --accent: #236e91; --accent-ink: #ffffff; --logo-filter: none; color-scheme: light;
  --heaven: #add8ec; --horizon: #fff0d4; --mist: #e0f1f6; --solar: #ffbd54; --birds: #476e7b; --night: 0; --lys: 100%;
}
@media (prefers-color-scheme: dark) { :root {${DARK}
} }
* { box-sizing: border-box; }
html, body { min-height: 100%; margin: 0; }
body { background: var(--bg); color: var(--ink); font-family: ${FONT_FAMILY}; font-size: 17px; line-height: 1.55; -webkit-font-smoothing: antialiased; }
.wrap { max-width: 40rem; margin: auto; padding: clamp(20px, 9vh, 88px) 16px 56px; }
.logo { display: block; height: 26px; width: auto; margin-inline: 4px; filter: var(--logo-filter); }
main { --inset: clamp(20px, 5vw, 36px); overflow: hidden; margin-top: 22px; padding: 0 var(--inset) 32px; background: var(--surface); border: 1px solid var(--line); border-radius: 22px; box-shadow: 0 12px 42px -26px #12384866; }
.fjell { display: block; width: calc(100% + 2 * var(--inset)); height: clamp(132px, 30vw, 196px); margin: 0 calc(-1 * var(--inset)) 26px; }
.lunar, .stars { opacity: var(--night); }
.clouds, .solar circle:first-child { opacity: calc(.88 - .74 * var(--night)); }
h1 { font-size: clamp(1.8rem, 6.4vw, 2.4rem); line-height: 1.1; font-weight: 780; letter-spacing: -.02em; margin: 0 0 12px; color: var(--strong); text-wrap: balance; }
p { margin: 12px 0 0; max-width: 32em; text-wrap: pretty; }
p strong { color: var(--strong); }
.en, .status { color: var(--muted); }
.vidare { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; }
.knapp { display: inline-flex; align-items: center; min-height: 48px; padding: 10px 22px; font: inherit; font-weight: 650; text-decoration: none; cursor: pointer; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--strong); }
.knapp.hoved { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.knapp:hover { border-color: var(--accent); }
.knapp:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
form { margin: 0; }
@media (prefers-reduced-motion: no-preference) {
  .solar { animation: solopp 1.5s cubic-bezier(.2, 0, 0, 1) backwards; }
  @keyframes solopp { from { opacity: .3; transform: translateY(36px); } }
  .knapp { transition: transform .22s, border-color .16s; }
  .knapp:active { transform: scale(.98); }
}
`;

/** sha256 of the inline style, for the CSP (no 'unsafe-inline'). */
export const STYLE_HASH = `'sha256-${createHash('sha256').update(STYLE).digest('base64')}'`;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** Content-Security-Policy of the page; `formOrigins` — where the logout form may end up. */
export function homeCsp(formOrigins: readonly string[]): string {
  return [
    "default-src 'none'",
    `style-src ${STYLE_HASH}`,
    'img-src data:',
    'font-src data:',
    "base-uri 'none'",
    `form-action 'self'${formOrigins.map((o) => ` ${o}`).join('')}`,
    "frame-ancestors 'none'",
  ].join('; ');
}

export interface HomeView {
  /** null: no valid session; otherwise the name from the session (may itself be null). */
  session: { name: string | null } | null;
}

/** A page that says one thing and has one way on: the sign-in that could not be finished. */
export interface Notice {
  title: string;
  text: string;
  href: string;
  label: string;
}

export const renderNotice = (n: Notice): string =>
  page(
    `<h1>${escapeHtml(n.title)}</h1>
<p>${escapeHtml(n.text)}</p>
<div class="vidare"><a class="knapp hoved" href="${escapeHtml(n.href)}">${escapeHtml(n.label)}</a></div>`,
    { title: n.title },
  );

/** An address that leads nowhere, opened by a person. It may be somebody with a mistyped survey link, so the page
 * says what to do with one, and does not send them to a sign-in that is not for them. */
export const renderMissing = (): string =>
  page(
    `<h1>Sida finst ikkje</h1>
<p>Adressa er feil, eller sida er borte. Fekk du ei lenkje frå Vardahei IT, så opne ho på nytt frå invitasjonen, med alle teikna på slutten.</p>
<p class="en" lang="en">This page does not exist. If you were given a link by Vardahei IT, open it again from the invitation.</p>`,
    { title: 'Sida finst ikkje' },
  );

/** One sentence in Nynorsk and the same in English: an old survey link (legacy-page.ts). */
export const renderBilingual = (title: string, nn: string, text: string, en: string): string =>
  page(
    `<h1>${escapeHtml(nn)}</h1>${text ? `\n<p>${escapeHtml(text)}</p>` : ''}
<p class="en" lang="en">${escapeHtml(en)}</p>`,
    { title },
  );

export function renderHome(view: HomeView): string {
  const action =
    view.session === null
      ? `<div class="vidare"><a class="knapp hoved" href="/auth/login">Logg inn med Microsoft</a></div>`
      : `<p class="status">${
          view.session.name === null
            ? 'Du er logga inn.'
            : `Du er logga inn som <strong>${escapeHtml(view.session.name)}</strong>.`
        }</p>
<div class="vidare"><a class="knapp hoved" href="/admin">Opne adminpanelet</a>
<form method="post" action="/auth/logout"><button class="knapp" type="submit">Logg ut</button></form></div>`;
  return page(
    `<h1>Varde</h1>
<p>Varde er plattforma for kartlegging hos kundane til Vardahei IT.</p>
${action}`,
    { referrer: 'same-origin' },
  );
}

function page(content: string, { title = '', referrer = 'no-referrer' } = {}): string {
  return `<!doctype html>
<html lang="nn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="${referrer}">
<title>${title ? `${escapeHtml(title)} – Varde` : 'Varde'}</title>
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
<header><img class="logo" alt="Vardahei IT" width="130" height="26" src="data:image/png;base64,${LOGO_PNG_BASE64}"></header>
<main>
<svg class="fjell" viewBox="300 20 820 264" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${FJORD_SVG}</svg>
${content}
</main>
</div>
</body>
</html>
`;
}
