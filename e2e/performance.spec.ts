import type { Page } from '@playwright/test';
import { expect, test } from './app';
import { issueRow, press } from './helpers';

// Budgets for the seeded data on a developer's machine: what a user would
// feel as slow, not a benchmark. Raise one only for a reason.
const PAGE_SWITCH_MS = 500;
const MEMORY_GROWTH_MB = 8;
const NODE_GROWTH = 500;
/** Showing another tab (its page mounted again from its snapshot). */
const TAB_SWITCH_MS = 500;
/** Twenty tabs open, on pages of every kind, beside one. */
const TWENTY_TABS_MB = 24;
/** From a query typed to its first issue row on the Search page. */
const SEARCH_FIRST_MS = 500;

const PAGES = [1, 2, 3, 4, 5, 6, 7];

const showPage = (page: Page, number: number) =>
  page.keyboard.press(`Control+${number}`);

async function memory(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
  await cdp.detach();
  return { mb: usedSize / 1024 / 1024, nodes, listeners: jsEventListeners };
}

test('switching pages stays quick', async ({ page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  const times: number[] = [];
  for (const number of PAGES) {
    const started = Date.now();
    await showPage(page, number);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => done(null))),
    );
    times.push(Date.now() - started);
  }
  console.log('page switches (ms):', times.join(' '));
  expect(Math.max(...times)).toBeLessThan(PAGE_SWITCH_MS);
});

test('search shows its first results quickly', async ({ page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  await press(page, 'Mod+Shift+K');
  const field = page.getByTestId('search-query');
  await expect(field).toBeVisible();
  const times: number[] = [];
  // Each query finds an issue the one before it didn't.
  for (const [query, key] of [
    ['lead times', 'NW-121'],
    ['error states', 'NW-118'],
    ['import', 'NW-112'],
  ]) {
    const started = Date.now();
    await field.fill(query);
    await expect(issueRow(page, key)).toBeVisible();
    times.push(Date.now() - started);
  }
  console.log('search first results (ms):', times.join(' '));
  expect(Math.max(...times)).toBeLessThan(SEARCH_FIRST_MS);
});

test('walking the pages again and again holds nothing back', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await expect(page.getByText('My work').first()).toBeVisible();
  const walk = async (times: number) => {
    for (let round = 0; round < times; round++) {
      for (const number of PAGES) {
        await showPage(page, number);
        await page.waitForTimeout(30);
      }
    }
  };
  // Warm first: caches filling isn't a leak.
  await walk(3);
  const before = await memory(page);
  await walk(15);
  const after = await memory(page);
  console.log('memory before', before, 'after', after);
  expect(after.mb - before.mb).toBeLessThan(MEMORY_GROWTH_MB);
  expect(after.nodes - before.nodes).toBeLessThan(NODE_GROWTH);
  expect(after.listeners - before.listeners).toBeLessThan(NODE_GROWTH);
});

/** Opens a tab on each page in turn (⌘T, then the page's ⌘N), `count` in all. */
async function openTabs(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    await press(page, 'Mod+T');
    await showPage(page, PAGES[i % PAGES.length]);
    await page.waitForTimeout(30);
  }
}

test('switching tabs stays quick', async ({ page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  await openTabs(page, PAGES.length);
  const times: number[] = [];
  for (let i = 0; i < PAGES.length; i++) {
    const started = Date.now();
    await press(page, 'Mod+Shift+]');
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => done(null))),
    );
    times.push(Date.now() - started);
  }
  console.log('tab switches (ms):', times.join(' '));
  expect(Math.max(...times)).toBeLessThan(TAB_SWITCH_MS);
});

test('twenty tabs open hold memory in check', async ({ page }) => {
  test.setTimeout(120_000);
  await expect(page.getByText('My work').first()).toBeVisible();
  const before = await memory(page);
  await openTabs(page, 20);
  // Each shown once more, as a user going through them would.
  for (let i = 0; i < 21; i++) {
    await press(page, 'Mod+Shift+]');
    await page.waitForTimeout(30);
  }
  const after = await memory(page);
  console.log('memory with one tab', before, 'with twenty-one', after);
  expect(after.mb - before.mb).toBeLessThan(TWENTY_TABS_MB);
  expect(after.nodes - before.nodes).toBeLessThan(NODE_GROWTH * 4);
});
