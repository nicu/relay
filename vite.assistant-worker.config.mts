import { defineConfig } from 'vite';

// The Assistant's utility process (src/main/assistant/worker.ts), built to
// .vite/build/assistant-worker.cjs, which conversations.ts forks.
// https://vitejs.dev/config
export default defineConfig({
  // ESM code that finds files beside itself (createRequire(import.meta.url))
  // keeps working once built to CommonJS: the banner sets this file's URL.
  define: { 'import.meta.url': '__workerUrl' },
  build: {
    lib: {
      entry: 'src/main/assistant/worker.ts',
      fileName: () => 'assistant-worker.cjs',
      formats: ['cjs'],
    },
    rollupOptions: {
      // They find files beside their own code (the ripgrep binary, .wasm
      // files, node-llama-cpp's native binaries and its platform packages),
      // so they load from node_modules at runtime, never bundled.
      // forge.config.mts ships them in the package.
      external: [
        /^@vscode\/ripgrep/,
        /^web-tree-sitter/,
        /^tree-sitter-wasms/,
        /^node-llama-cpp/,
        /^@node-llama-cpp\//,
      ],
      output: {
        banner:
          'var __workerUrl = require("node:url").pathToFileURL(__filename).href;',
        // One file: lazily loaded parts of dependencies stay inside it.
        codeSplitting: false,
      },
    },
  },
});
