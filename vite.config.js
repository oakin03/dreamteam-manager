import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
// The renderer learns its edition at build time. The shared builds set DT_EDITION=pro / basic / cards / match;
// the user's normal build leaves it unset, so __DT_EDITION__ is 'full' and nothing changes.
const EDITION = ['pro', 'basic', 'cards', 'match'].includes(process.env.DT_EDITION) ? process.env.DT_EDITION : 'full';
const CARDS = EDITION === 'cards';

// Kartlar edition: fil.json keeps only the texts of the pages in the build (scripts/edition/fil-subset.cjs)
const filSubset = () => ({
  name: 'dt-fil-subset',
  enforce: 'pre',
  load(id) {
    if (!/i18n[\/]fil\.json$/.test(id)) return null;
    const { filSubset } = require('./scripts/edition/fil-subset.cjs');
    const full = JSON.parse(fs.readFileSync(id, 'utf8'));
    return JSON.stringify(filSubset(full, path.dirname(path.dirname(id))));
  }
});

export default defineConfig({
  plugins: [react(), ...(CARDS ? [filSubset()] : [])],
  base: './',
  define: {
    __DT_EDITION__: JSON.stringify(EDITION)
  },
  build: {
    outDir: process.env.DT_RENDERER_OUTDIR || 'dist',
    emptyOutDir: true,
    // the Kartlar edition is its own page (cards.html → CardsApp.jsx); every other build is index.html
    ...(CARDS ? { rollupOptions: { input: 'cards.html' } } : {})
  }
});
