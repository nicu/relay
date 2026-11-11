import { defineConfig } from 'vite';

// The code index's utility process (src/main/code/worker.ts), built
// to .vite/build/code-worker.cjs, which features/code-index.ts forks.
// https://vitejs.dev/config
export default defineConfig({
  // ESM code that finds files beside itself (createRequire(import.meta.url))
  // keeps working once built to CommonJS: the banner sets this file's URL.
  define: { 'import.meta.url': '__workerUrl' },
  build: {
    lib: {
      entry: 'src/main/code/worker.ts',
      fileName: () => 'code-worker.cjs',
      formats: ['cjs'],
    },
    rollupOptions: {
      // tree-sitter's runtime and grammars find their .wasm files beside
      // their own code, so they load from node_modules at runtime, never
      // bundled. forge.config.mts ships them in the package.
      external: [/^web-tree-sitter/, /^tree-sitter-wasms/],
      output: {
        banner:
          'var __workerUrl = require("node:url").pathToFileURL(__filename).href;',
        // One file: lazily loaded parts of dependencies stay inside it.
        codeSplitting: false,
      },
    },
  },
});
