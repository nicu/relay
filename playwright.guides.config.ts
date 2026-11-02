import { defineConfig } from '@playwright/test';

// The Guide's screenshot scripts (e2e/guides/, docs/plans/docs-site.md):
// apart from the test suite, so `npx playwright test` never runs them. They
// run the packaged build (`npx electron-forge package` first), each in its
// own demo folder against its own fake Jira, so they run side by side.
export default defineConfig({
  testDir: 'e2e/guides',
  testMatch: '*.guide.ts',
  outputDir: 'test-results/guides',
  timeout: 120_000,
  workers: process.env.CI ? 1 : '50%',
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
