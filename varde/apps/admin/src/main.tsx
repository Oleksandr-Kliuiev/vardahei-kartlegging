import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setMotion, setTheme } from '@varde/ui/motion';
import '@varde/ui/fonts.css';
import '@varde/ui/tokens.css';
import '@varde/ui/base.css';
import './style.css';
import './shell.css';
import { App } from './App.js';
import { storedMotion, storedTheme } from './motion-choice.js';

import './arbeidsrom.css';
import './arbeidsflyt.css';
import './utforming.css';
import './overgangar.css';
// The chosen theme applies before the first paint, so a dark-mode user never sees a light flash.
setTheme(storedTheme());
setMotion(storedMotion());
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
