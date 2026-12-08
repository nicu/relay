import { defineConfig } from '@playwright/test';

// The Guide's screenshot scripts (e2e/guides/, docs/plans/docs-site.md):
// apart from the test suite, so `npx playwright test` never runs them. They
// run the Guide's build (`npm run docs:build-app` first), each in its
// own demo folder against its own fake Jira, so they run side by side.
// Two projects: `shots` (*.guide.ts, the screenshots docs:refresh compares)
// and `clips` (*.clip.ts, the videos, made only when asked: npm run
// docs:clips; a video's bytes differ every run).
// They start the Guide's own build (npm run docs:build-app copies it to
// .vite-guide/), which npm start's rebuilds of .vite/ never touch.
process.env.RELAY_E2E_MAIN = '.vite-guide/build/main.cjs';

export default defineConfig({
  testDir: 'e2e/guides',
  projects: [
    { name: 'shots', testMatch: '*.guide.ts' },
    // A clip runs at a person's pace and speaks each caption (the first
    // time, the voice is made then): longer than a shot.
    { name: 'clips', testMatch: '*.clip.ts', timeout: 600_000 },
  ],
  outputDir: 'test-results/guides',
  timeout: 120_000,
  workers: process.env.CI ? 1 : '50%',
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
