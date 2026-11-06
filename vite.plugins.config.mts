import { defineConfig } from 'vite';

// The built-in plugins (src/plugins/<id>/index.ts), each built to
// .vite/build/plugins/<id>.cjs: one file holding everything it imports, run
// by a plugin's utility process (src/main/plugins/worker.ts) in a context
// with no `require`, so nothing may stay external.
// https://vitejs.dev/config
export default defineConfig({
  build: {
    lib: {
      entry: {
        'worklogs-csv': 'src/plugins/worklogs-csv/index.ts',
        'issue-tools': 'src/plugins/issue-tools/index.ts',
      },
      fileName: (_format, name) => `plugins/${name}.cjs`,
      formats: ['cjs'],
    },
    rollupOptions: {
      output: { exports: 'named' },
    },
  },
});
