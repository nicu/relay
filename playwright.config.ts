import { defineConfig } from '@playwright/test';

// End-to-end tests: the real app on the demo's seeded data (src/main/demo),
// its own folder, offline, secrets in memory. It never reaches Jira; the Jira
// flows give it a fake one (e2e/fake-jira/), the only host it reaches.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  // One Electron at a time: performance numbers mean nothing side by side.
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
