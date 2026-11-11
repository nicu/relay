import { defineConfig } from 'vite';

// Product knowledge's utility process (src/main/knowledge/worker.ts), built
// to .vite/build/knowledge-worker.cjs, which features/knowledge.ts forks.
// https://vitejs.dev/config
export default defineConfig({
  // ESM code that finds files beside itself (createRequire(import.meta.url))
  // keeps working once built to CommonJS: the banner sets this file's URL.
  define: { 'import.meta.url': '__workerUrl' },
  build: {
    lib: {
      entry: 'src/main/knowledge/worker.ts',
      fileName: () => 'knowledge-worker.cjs',
      formats: ['cjs'],
    },
    rollupOptions: {
      // tree-sitter's runtime and grammars find their .wasm files beside
      // their own code, and node-llama-cpp (search by meaning's embedding
      // model) its native binaries and platform packages, so they load from
      // node_modules at runtime, never bundled. forge.config.mts ships them
      // in the package.
      external: [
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
