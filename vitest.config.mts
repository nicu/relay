import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Component and flow tests: jsdom, the real hooks and containers, and a fake
// preload bridge (src/test/bridge.ts). End-to-end tests are in e2e/.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'examples/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    restoreMocks: true,
  },
});
