import { defineConfig, mergeConfig } from 'vite';
import processConfig from './vite.process.config.mts';

// The Assistant's utility process (src/main/assistant/worker.ts): one file
// as every utility process is (vite.process.config.mts), and what it must
// load from node_modules at runtime.
// https://vitejs.dev/config
export default mergeConfig(
  processConfig,
  defineConfig({
    // ESM code that finds files beside itself (createRequire(import.meta.url))
    // keeps working once built to CommonJS: the banner sets this file's URL.
    define: { 'import.meta.url': '__workerUrl' },
    build: {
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
        },
      },
    },
  }),
);
