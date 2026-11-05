import { defineConfig } from 'vite';

// A plugin's utility process (src/main/plugins/worker.ts), built to
// .vite/build/plugin-host.cjs, which features/plugins.ts forks once per plugin.
// https://vitejs.dev/config
export default defineConfig({
  build: {
    lib: {
      entry: 'src/main/plugins/worker.ts',
      fileName: () => 'plugin-host.cjs',
      formats: ['cjs'],
    },
    rollupOptions: {
      output: { codeSplitting: false },
    },
  },
});
