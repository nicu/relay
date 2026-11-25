import type { Page } from '@playwright/test';
import { expect, test } from './app';
import {
  issueRow,
  PAGES,
  PAGES_WITHOUT_MODEL,
  type PageName,
  openPage,
  press,
  ready,
  show,
} from './helpers';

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

/**
 * Every page the demo has (no model, so no Assistant or Skills), Inbox last:
 * the app opens on it, so each step shows another page.
 */
const WALK: PageName[] = [
  ...PAGES_WITHOUT_MODEL.filter((name) => name !== 'inbox'),
  'inbox',
];

/** The page the window shows (`nav.shown`). */
const shownPage = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { relay: { stores: { get(id: string): unknown } } }
    ).relay.stores.get('app.page'),
  );

/**
 * Shows `name` by its shortcut, and waits until it has: the window says it
 * shows another page, and that page's own mark is drawn (Triage and Releases
 * share My work's title, hence the page too).
 */
async function showPage(page: Page, name: PageName) {
  const [how, shown] = PAGES[name];
  const was = await shownPage(page);
  await openPage(page, how);
  await page.waitForFunction(
    ([testId, before]) =>
      (
        window as unknown as {
          relay: { stores: { get(id: string): unknown } };
        }
      ).relay.stores.get('app.page') !== before &&
      [...document.querySelectorAll(`[data-testid="${testId}"]`)].some(
        (element) => element.checkVisibility(),
      ),
    [shown, was] as const,
    { polling: 'raf' },
  );
}

/** Which of the strip's tabs shows, by its place. */
const shownTabIndex = (page: Page) =>
  page
    .getByTestId('strip-tab')
    .evaluateAll((tabs) =>
      tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'),
    );

/** The next tab (⌘⇧]), once the strip shows it. */
async function nextTab(page: Page) {
  const before = await shownTabIndex(page);
  await press(page, 'Mod+Shift+]');
  await expect.poll(() => shownTabIndex(page)).not.toBe(before);
}

async function memory(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
  await cdp.detach();
  return { mb: usedSize / 1024 / 1024, nodes, listeners: jsEventListeners };
}

test('switching pages stays quick', async ({ page }) => {
  await ready(page);
  const times: number[] = [];
  for (const name of WALK) {
    const started = Date.now();
    await showPage(page, name);
    times.push(Date.now() - started);
  }
  console.log(
    'page switches (ms):',
    WALK.map((name, i) => `${name} ${times[i]}`).join(', '),
  );
  expect(Math.max(...times)).toBeLessThan(PAGE_SWITCH_MS);
});

test('search shows its first results quickly', async ({ page }) => {
  await ready(page);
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
  await ready(page);
  const walk = async (times: number) => {
    for (let round = 0; round < times; round++) {
      for (const name of WALK) await showPage(page, name);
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
    await show(page, WALK[i % WALK.length]);
  }
}

test('switching tabs stays quick', async ({ page }) => {
  await ready(page);
  await openTabs(page, WALK.length);
  const times: number[] = [];
  for (let i = 0; i < WALK.length; i++) {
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
  await ready(page);
  const before = await memory(page);
  await openTabs(page, 20);
  // Each shown once more, as a user going through them would.
  for (let i = 0; i < 21; i++) await nextTab(page);
  const after = await memory(page);
  console.log('memory with one tab', before, 'with twenty-one', after);
  expect(after.mb - before.mb).toBeLessThan(TWENTY_TABS_MB);
  expect(after.nodes - before.nodes).toBeLessThan(NODE_GROWTH * 4);
});
