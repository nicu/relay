import path from 'node:path';
import { defineConfig } from 'vite';

// Relay's Chrome extension (extension/, docs/plans/browser-bridge.md): its
// service worker, popup and options page, to extension/dist, which Chrome
// loads unpacked. `npm run extension`.
// https://vitejs.dev/config
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'extension'),
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Readable: functions run in pages are serialized from this source.
    minify: false,
    target: 'esnext',
    modulePreload: false,
    rollupOptions: {
      input: {
        background: path.resolve(
          import.meta.dirname,
          'extension/src/background.ts',
        ),
        popup: path.resolve(import.meta.dirname, 'extension/popup.html'),
        options: path.resolve(import.meta.dirname, 'extension/options.html'),
        offscreen: path.resolve(
          import.meta.dirname,
          'extension/offscreen.html',
        ),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
