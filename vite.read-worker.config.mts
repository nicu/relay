import { defineConfig } from 'vite';

// Relay's data process (src/main/reads/worker.ts), built to
// .vite/build/read-worker.cjs, which features/read-worker.ts forks.
// https://vitejs.dev/config
export default defineConfig({
  build: {
    lib: {
      entry: 'src/main/reads/worker.ts',
      fileName: () => 'read-worker.cjs',
      formats: ['cjs'],
    },
    rollupOptions: {
      external: ['electron', /^node:/],
      output: { codeSplitting: false },
    },
  },
});
