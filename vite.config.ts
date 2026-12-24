import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build also works under a GitHub Pages subpath.
  base: './',
  server: { port: 5331, strictPort: true, host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 900 },
});
