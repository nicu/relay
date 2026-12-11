import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// One time zone for every run, wherever it runs: one with daylight saving
// (last Sundays of March and October), so a day of 23 or 25 hours shows up
// here, not in a user's timesheet. Set before the workers start: they
// inherit it.
process.env.TZ = 'Europe/Bucharest';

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
