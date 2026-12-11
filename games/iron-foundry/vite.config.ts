import { defineConfig } from 'vite';

// `base: './'` keeps every asset path relative, so the same build works at
// https://stoudtio.github.io/co-op-mode/games/iron-foundry/ and on localhost.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // Rapier's compat build inlines its WebAssembly (~2 MB), so one chunk is large by design.
  build: { chunkSizeWarningLimit: 3000 },
});
