import { defineConfig } from 'vite';

// Main's utility processes and the built-in plugins: Forge's base (Electron
// and node: built-ins outside, CommonJS to .vite/build, each file named
// after its entry in forge.config.mts), each built to one file, lazily
// loaded parts inside it. A plugin runs in a context with no `require`, so
// nothing else may stay outside; the Assistant's worker adds what must
// (vite.assistant-worker.config.mts).
// https://vitejs.dev/config
export default defineConfig({
  build: {
    rollupOptions: {
      output: { codeSplitting: false, exports: 'named' },
    },
  },
});
