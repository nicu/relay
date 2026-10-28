import { defineConfig, loadEnv } from 'vite';

/**
 * Build-time settings (docs/plans/email.md › Gmail setup): the
 * organisation's Desktop OAuth client for Gmail and, optionally, its
 * Workspace domain. From the environment or a gitignored `.env.local` when
 * the app is built (`RELAY_GOOGLE_CLIENT_ID=… npm run make`); empty by
 * default, which leaves Gmail's sign-in off until Settings has a client.
 */
const BUILD_SETTINGS = [
  'RELAY_GOOGLE_CLIENT_ID',
  'RELAY_GOOGLE_CLIENT_SECRET',
  'RELAY_GOOGLE_DOMAIN',
] as const;

// https://vitejs.dev/config
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'RELAY_GOOGLE_');
  return {
    define: Object.fromEntries(
      BUILD_SETTINGS.map((name) => [
        `__${name}__`,
        JSON.stringify((env[name] ?? '').trim()),
      ]),
    ),
    build: {
      rollupOptions: {
        // Native addon: loaded from node_modules at runtime, never bundled.
        // forge.config.mts ships it in the package.
        external: ['@napi-rs/keyring'],
      },
    },
  };
});
