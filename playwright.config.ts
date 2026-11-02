import { defineConfig } from '@playwright/test';

// End-to-end tests: the real app on the demo's seeded data (src/main/demo),
// its own folder, offline, secrets in memory. It never reaches Jira; the Jira
// flows give it a fake one (e2e/fake-jira/), the only host it reaches.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  // Each test launches its own app in its own folder, so flows run side by
  // side; CI machines are small, so one at a time there.
  workers: process.env.CI ? 1 : '50%',
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // Every project here runs on a plain `playwright test`, and a file filter
  // doesn't narrow a dependency, so naming performance.spec.ts runs every
  // flow first: `--project=performance --no-deps` runs it alone. Something
  // that isn't a test (the docs' guide scripts) gets a config of its own.
  projects: [
    {
      name: 'flows',
      testIgnore: /performance\.spec\.ts$/,
    },
    // Budgets mean nothing beside other apps: they run alone, after the rest.
    {
      name: 'performance',
      testMatch: /performance\.spec\.ts$/,
      dependencies: ['flows'],
      fullyParallel: false,
    },
  ],
});
