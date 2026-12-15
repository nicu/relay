import {
  test as base,
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** The main window, once it has opened. */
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

/**
 * The app on the demo in `folder`, as every test runs it: motion reduced, as
 * a user can ask for (nothing slides or waits to leave, so what a step
 * closed is gone when the next one looks), and offline unless `env` brings
 * a Jira of its own.
 */
function launch(
  folder: string,
  env: Record<string, string>,
  switches: string[],
  motion: Motion = 'reduce',
) {
  return electron.launch({
    args: [
      // The Guide's runs start their own copy (playwright.guides.config.ts).
      process.env.RELAY_E2E_MAIN ?? '.vite/build/main.cjs',
      ...(motion === 'reduce' ? ['--force-prefers-reduced-motion'] : []),
      ...switches,
    ],
    env: {
      ...process.env,
      RELAY_DEMO_JIRA: '',
      RELAY_DEMO: folder,
      // Only Playwright's mouse: yours can't undo a test's hover.
      RELAY_DEMO_MOUSE: 'off',
      ...env,
    },
    // The system's light or dark, as a person's app follows it: Playwright
    // says light unless told. A test about themes sets its own.
    colorScheme: null,
  });
}

/**
 * Whether the app animates: reduced for tests (nothing waits to leave), full
 * for the Guide's clips (e2e/guides/clips.ts), which show the app as it moves.
 */
export type Motion = 'reduce' | 'full';

/** Its main window, ready to drive. */
async function windowOf(app: ElectronApplication, motion: Motion = 'reduce') {
  const page = await mainWindow(app);
  // The switch above reduces motion in every window; this holds for the
  // main one even where it's not honoured.
  await page.emulateMedia({
    reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference',
  });
  // A control that isn't there in this long isn't coming.
  page.setDefaultTimeout(10_000);
  return page;
}

/**
 * The app started again on the same folder, as the fixture starts it (pass
 * the test's `env` and `switches`): what a restart keeps. Close the test's
 * `app` first, and the one this returns when done.
 */
export async function relaunch(
  folder: string,
  env: Record<string, string> = {},
  switches: string[] = [],
) {
  const app = await launch(folder, env, switches);
  try {
    return { app, page: await windowOf(app) };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/** The real app, freshly seeded for each test. */
export const test = base.extend<{
  folder: string;
  /** More environment for the app (a fake Jira's, e2e/fake-jira/). */
  env: Record<string, string>;
  /** Chromium switches for the app (the Guide's shots fix size and language). */
  switches: string[];
  /** Reduced for tests; full for the Guide's clips. */
  motion: Motion;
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
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  motion: async ({}, use) => use('reduce'),
  app: async ({ folder, env, switches, motion }, use) => {
    const app = await launch(folder, env, switches, motion);
    await use(app);
    // A test that restarts the app has closed this one already.
    await app.close().catch(() => undefined);
  },
  page: async ({ app, motion }, use) => use(await windowOf(app, motion)),
});

export { expect } from '@playwright/test';
