import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  build: {
    rollupOptions: {
      // Native addon: loaded from node_modules at runtime, never bundled.
      // forge.config.mts ships it in the package.
      external: ['@napi-rs/keyring'],
    },
  },
});
