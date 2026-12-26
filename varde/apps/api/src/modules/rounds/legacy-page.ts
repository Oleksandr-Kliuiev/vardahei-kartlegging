// Pages of old kartlegging links (1.7, ADR-009): «avslutta» for a known code, «ikkje gyldig»
// otherwise. Nynorsk with an English line, in the frame of the front page (home-page.ts).
import { homeCsp, renderBilingual } from '../../home/home-page.js';

export const LEGACY_CSP = homeCsp([]);

export const ENDED_PAGE = renderBilingual(
  'Kartlegginga er avslutta',
  'Kartlegginga er avslutta',
  'Takk for at du ville svare.',
  'The survey has ended. Thank you for wanting to answer.',
);
export const INVALID_PAGE = renderBilingual(
  'Lenkja er ikkje gyldig',
  'Lenkja er ikkje gyldig',
  '',
  'This link is not valid.',
);
