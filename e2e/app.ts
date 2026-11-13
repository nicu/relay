import {
  test as base,
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** The main window: the spotlight's is made first, hidden. */
export async function mainWindow(app: ElectronApplication) {
  for (let tries = 0; tries < 100; tries++) {
    for (const page of app.windows()) {
      const kind = await page
        .evaluate(() => document.documentElement.dataset.window)
        .catch(() => undefined);
      if (kind === 'main') return page;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The main window never opened.');
}

/** The real app, freshly seeded for each test. */
export const test = base.extend<{
  folder: string;
  /** More environment for the app (a fake Jira's, e2e/fake-jira/). */
  env: Record<string, string>;
  /** Chromium switches for the app (the Guide's shots fix size and language). */
  switches: string[];
  app: ElectronApplication;
  page: Page;
}>({
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  folder: async ({}, use) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'relay-e2e-'));
    await use(folder);
    rmSync(folder, { recursive: true, force: true });
  },
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  env: async ({}, use) => use({}),
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  switches: async ({}, use) => use([]),
  app: async ({ folder, env, switches }, use) => {
    const app = await electron.launch({
      // Motion reduced, as a user can ask for: nothing slides or waits to
      // leave, so what a step closed is gone when the next one looks.
      args: [
        '.vite/build/main.cjs',
        '--force-prefers-reduced-motion',
        ...switches,
      ],
      // Offline unless a test brings its own Jira.
      env: { ...process.env, RELAY_DEMO_JIRA: '', RELAY_DEMO: folder, ...env },
    });
    await use(app);
    // A test that restarts the app has closed this one already.
    await app.close().catch(() => undefined);
  },
  page: async ({ app }, use) => {
    const page = await mainWindow(app);
    // The switch above reduces motion in every window; this holds for the
    // main one even where it's not honoured.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // A control that isn't there in this long isn't coming.
    page.setDefaultTimeout(10_000);
    await use(page);
  },
});

export { expect } from '@playwright/test';
