import { defineConfig } from 'vite';
import clip from './scripts/clip.mjs';

export default defineConfig({
  base: './',
  // Die Aufnahme der Kuhglocken liegt nicht im Repository, siehe README
  define: { __GLOCKEN__: clip('glocken') },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
});
