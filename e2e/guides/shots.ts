// The Guide's screenshots (docs/plans/docs-site.md › Screenshots come from
// guide scripts): the real app in demo mode against the fake Jira, driven as
// a user would, and `shot()` taking what's shown in the light and the dark
// theme into website/static/shots/. The Guide shows a Mac on any computer:
// the demo draws the Mac's frame itself (RELAY_DEMO_FRAME=macos, as the
// Developer menu's preview does), with ⌘ for its keys, and scrollbars stay
// hidden as a Mac's do when nothing scrolls. And every run is the same
// moment (NOW): main's clock starts there (RELAY_DEMO_NOW) and the window's
// is held at it, so "3h ago" and "Week of Oct 26" never move (the fake
// Jira's clock starts there too), and a shot changes only when the app does
// (npm run docs:refresh says which did).

import type { Locator, Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, test as online } from '../fake-jira';

const SHOTS = path.resolve('website/static/shots');

/** The moment every shot shows: a Wednesday morning, local time. */
const NOW = '2026-10-28T10:30';

/** The window every shot is taken in, so images change only when the app does. */
const SIZE = { width: 1280, height: 800 };

const THEMES = ['light', 'dark'] as const;

/** A Mac's scrollbars: there only while scrolling. */
const MAC_SCROLLBARS = '::-webkit-scrollbar { width: 0; height: 0; }';

/**
 * How long an Assistant answer took, as every shot shows it. The app times a
 * turn in its worker with the real clock (src/main/assistant/worker.ts): the
 * fake model's pace makes it about the same each run, but a tenth of a
 * second either way (the machine's scheduling, not the app) would change the
 * shot every time. So, in the shots only, its durations read these: the
 * whole answer, its first words (the fake model's 0.6s pace) and its tools.
 */
const STEADY_TIMING = { total: '1.8s', first: '0.6s', tools: '0.1s' };

/** Every answer's timing on the page, with STEADY_TIMING's durations. */
const steadyTimings = (page: Page) =>
  page.evaluate((steady) => {
    const duration = String.raw`\d+(?:\.\d)?s|\d+m(?: \d+s)?`;
    for (const detail of document.querySelectorAll(
      '[data-testid="turn-calls-summary-detail"]',
    )) {
      const text = detail.textContent ?? '';
      const steadied = text
        .replace(new RegExp(`^(?:${duration})`), steady.total)
        .replace(
          new RegExp(`first words after (?:${duration})`),
          `first words after ${steady.first}`,
        )
        .replace(new RegExp(`tools (?:${duration})`), `tools ${steady.tools}`);
      if (steadied !== text) detail.textContent = steadied;
    }
  }, STEADY_TIMING);

/**
 * The same pixels as a smaller PNG: zlib at its most, about a quarter off
 * Playwright's, and the same bytes from the same pixels every run. Never a
 * palette: sharp's (asked for, or implied by `effort`, `quality`, `colours`
 * or `dither`) quantises, and a shot has thousands of colours.
 */
const smallest = (png: Buffer) =>
  sharp(png).png({ compressionLevel: 9, palette: false }).toBuffer();

/** Runs a command by id in the window, as a click or a shortcut would. */
export const run = (page: Page, id: string, params?: unknown) =>
  page.evaluate(
    ({ id, params }) =>
      (
        window as unknown as {
          relay: {
            commands: { run(id: string, params: unknown): Promise<unknown> };
          };
        }
      ).relay.commands.run(id, params),
    { id, params },
  );

/** The page in `theme`, once it has drawn it. */
async function inTheme(page: Page, theme: (typeof THEMES)[number]) {
  await run(page, 'app.setTheme', { theme });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.evaluate(() => document.fonts.ready);
  // Two frames: the theme's colours, then anything laid out from them.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

export const test = online.extend<{
  /**
   * Takes what's shown (the window, or one part of it) in both themes as
   * `<name>.light.png` and `<name>.dark.png`; `name` is `<page>/<what>`.
   */
  shot: (name: string, target?: Locator) => Promise<void>;
}>({
  // Jira's clock at the same moment, so what it stamps (a comment's time,
  // an issue's Updated) reads as the app's own.
  jiraNow: NOW,
  // The same pixels on any screen and system: 1× (a Retina Mac would make
  // 2× images) and US English (dates as "Oct 28" whatever the system says).
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the pattern.
  switches: async ({}, use) =>
    use(['--force-device-scale-factor=1', '--lang=en-US']),
  env: async ({ jira }, use) =>
    use({
      RELAY_DEMO_JIRA: jira.origin,
      RELAY_DEMO_FRAME: 'macos',
      RELAY_DEMO_NOW: NOW,
    }),
  page: async ({ page, app }, use) => {
    const window = await app.browserWindow(page);
    await window.evaluate((win, size) => {
      win.setContentSize(size.width, size.height);
      win.center();
    }, SIZE);
    // The window's clock held at NOW from its first script on.
    await page.clock.setFixedTime(new Date(NOW));
    await page.reload();
    // The Mac's frame, drawn by the page: its traffic lights are in the shot.
    await expect(page.locator('html')).toHaveAttribute(
      'data-platform',
      'macos',
    );
    // A constructed sheet: the CSP refuses a <style> (docs/security.md).
    await page.evaluate((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }, MAC_SCROLLBARS);
    await use(page);
  },
  shot: async ({ page }, use) => {
    await use(async (name, target) => {
      for (const theme of THEMES) {
        await inTheme(page, theme);
        await steadyTimings(page);
        const file = path.join(SHOTS, `${name}.${theme}.png`);
        mkdirSync(path.dirname(file), { recursive: true });
        const taken = await (target ?? page).screenshot({
          animations: 'disabled',
          caret: 'hide',
        });
        writeFileSync(file, await smallest(taken));
      }
      await run(page, 'app.setTheme', { theme: 'system' });
    });
  },
});

export { expect };
