// Kartlar edition entry (cards.html): only the Cards page, always in the light theme.
import React from 'react';
import { createRoot } from 'react-dom/client';
import CardsApp from './CardsApp.jsx';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './styles.css';
document.documentElement.dataset.theme = 'light';
for (const name of ['confirm', 'alert']) {
  const native = window[name].bind(window);
  window[name] = (...args) => { const r = native(...args); try { window.dreamteam?.app?.refocus?.(); } catch {} return r; };
}
createRoot(document.getElementById('root')).render(<CardsApp/>);
