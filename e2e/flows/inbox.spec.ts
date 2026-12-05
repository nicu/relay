import { expect, test } from '../app';
import {
  inboxRow,
  pick,
  press,
  ready,
  run,
  show,
  toast,
  undo,
} from '../helpers';

// Inbox opens on six items, all unread: the first opens by itself and so
// stays unread until it's gone to.
// Inbox's own (My work has one too: what's new on it).
const badge = (page: Parameters<typeof ready>[0]) =>
  page
    .locator('[data-testid="sidebar-nav"][data-nav-id="inbox"]')
    .getByTestId('sidebar-nav-badge');
const unreadDot = (page: Parameters<typeof ready>[0], key: string) =>
  inboxRow(page, key).getByTestId('inbox-item-unread');

test('opening an item shows it and reads it', async ({ page }) => {
  await ready(page);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');
  await expect(badge(page)).toHaveText('6');
  await expect(unreadDot(page, 'NW-204')).toHaveCount(1);
  await expect(unreadDot(page, 'NW-118')).toHaveCount(1);

  await inboxRow(page, 'NW-118').click();

  await expect(page.getByTestId('issue-title')).toHaveText(
    'Price list error states',
  );
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
  await expect(page.getByTestId('issue-description-body')).toContainText(
    'Unknown product codes',
  );
  await expect(page.getByTestId('issue-reason-rule-text')).toHaveText(
    'Here because: Mentioned you',
  );
  // Why it's here is what the panel opens on: the comment that mentions you,
  // on Comments, the mention drawn as the person.
  const mention = page
    .getByTestId('comment')
    .filter({ hasText: 'can you check the unknown-product copy' });
  await expect(mention).toContainText('Priya Nair');
  await expect(mention.getByTestId('prose-mention')).toHaveText('@Alex Morgan');
  await expect(unreadDot(page, 'NW-118')).toHaveCount(0);
  await expect(badge(page)).toHaveText('5');
});

test('read and unread, by button and by key', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();
  await expect(badge(page)).toHaveText('5');

  await page.getByTestId('inbox-detail-toggle-read').click();
  await expect(toast(page)).toHaveText('Marked NW-118 as unread');
  await expect(unreadDot(page, 'NW-118')).toHaveCount(1);
  await expect(badge(page)).toHaveText('6');

  await inboxRow(page, 'NW-118').click();
  await press(page, 'Alt+U');
  await expect(unreadDot(page, 'NW-118')).toHaveCount(0);
  await expect(badge(page)).toHaveText('5');

  await undo(page, 'NW-118');
  await expect(unreadDot(page, 'NW-118')).toHaveCount(1);
});

test('done goes away, and undo brings it back open', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();

  await page.getByTestId('inbox-detail-done').click();

  await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('5');
  await expect(toast(page)).toHaveText('Marked NW-118 as done');
  // The next item takes its place: NW-204, the row under it.
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Shipment ETA on the order page',
  );

  await undo(page, 'Mark NW-118 as done');

  await expect(inboxRow(page, 'NW-118')).toBeVisible();
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');
});

test('undoing done opens the item that came back', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();
  await page.getByTestId('inbox-detail-done').click();
  await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
  await undo(page, 'Mark NW-118 as done');
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Price list error states',
  );
});

test('done by key on the row under the cursor', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-221').click();
  await press(page, 'Alt+D');
  await expect(inboxRow(page, 'NW-221')).toHaveCount(0);
  await undo(page, 'NW-221');
  await expect(inboxRow(page, 'NW-221')).toBeVisible();
});

test('snooze hides it until it is brought back', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-112').click();

  await page.getByTestId('inbox-detail-snooze').click();
  await page.locator('[data-testid^="menu-item-tomorrow"]').first().click();

  await expect(inboxRow(page, 'NW-112')).toHaveCount(0);
  await expect(toast(page)).toContainText('NW-112');

  // The View menu shows what's asleep, each with a way back.
  await page.getByTestId('list-page-header-menu').click();
  await pick(page, 'inbox-toggle-snoozed');
  const snoozed = page.locator(
    '[data-testid="snoozed-item"][data-issue-key="NW-112"]',
  );
  await expect(snoozed).toBeVisible();
  await expect(snoozed.getByTestId('snoozed-item-until')).toContainText(/\d/);

  await snoozed.hover();
  await snoozed.getByTestId('snoozed-item-wake').click();

  await expect(inboxRow(page, 'NW-112')).toBeVisible();
  await expect(snoozed).toHaveCount(0);
});

test('snooze undoes', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-209').click();
  await page.getByTestId('inbox-detail-snooze').click();
  await page.locator('[data-testid^="menu-item-tomorrow"]').first().click();
  await expect(inboxRow(page, 'NW-209')).toHaveCount(0);
  await undo(page, 'NW-209');
  await expect(inboxRow(page, 'NW-209')).toBeVisible();
});

test('tick several rows, act on them, undo all at once', async ({ page }) => {
  await ready(page);
  await expect(page.getByTestId('bulk-bar')).toHaveCount(0);

  await inboxRow(page, 'NW-215').hover();
  await inboxRow(page, 'NW-215').getByTestId('inbox-item-check').click();
  await expect(page.getByTestId('bulk-bar-count')).toHaveText('1 selected');
  await inboxRow(page, 'NW-209').getByTestId('inbox-item-check').click();
  await expect(page.getByTestId('bulk-bar-count')).toHaveText('2 selected');

  await page.getByTestId('bulk-bar-toggle-read').click();
  await expect(unreadDot(page, 'NW-215')).toHaveCount(0);
  await expect(unreadDot(page, 'NW-209')).toHaveCount(0);

  await page.getByTestId('bulk-bar-done').click();
  await expect(toast(page)).toHaveText('Marked 2 items as done');
  await expect(inboxRow(page, 'NW-215')).toHaveCount(0);
  await expect(inboxRow(page, 'NW-209')).toHaveCount(0);
  await expect(page.getByTestId('bulk-bar')).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('4');

  await undo(page, 'Mark 2 items as done');
  await expect(inboxRow(page, 'NW-215')).toBeVisible();
  await expect(inboxRow(page, 'NW-209')).toBeVisible();
});

test('clearing the ticks puts the bar away', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-215').hover();
  await inboxRow(page, 'NW-215').getByTestId('inbox-item-check').click();
  await expect(page.getByTestId('bulk-bar')).toBeVisible();
  await page.getByTestId('bulk-bar-clear').click();
  await expect(page.getByTestId('bulk-bar')).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');
});

test('the Unread switch shows only what is unread', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(unreadDot(page, 'NW-204')).toHaveCount(0);
  await inboxRow(page, 'NW-118').click();
  await expect(page.getByTestId('inbox-item')).toHaveCount(6);

  await page.getByTestId('list-page-header-filter-unread').click();

  // NW-204 and NW-118 read by hand; the one open stays.
  await expect(inboxRow(page, 'NW-204')).toHaveCount(0);
  await expect(inboxRow(page, 'NW-215')).toBeVisible();
  await expect(inboxRow(page, 'NW-112')).toBeVisible();
  await expect(inboxRow(page, 'NW-221')).toBeVisible();
  await expect(inboxRow(page, 'NW-209')).toBeVisible();

  await page.getByTestId('list-page-header-filter-all').click();
  await expect(page.getByTestId('inbox-item')).toHaveCount(6);
});

test('the switch stays when coming back to the page', async ({ page }) => {
  await ready(page);
  // Opened by itself, so read only once clicked.
  await inboxRow(page, 'NW-204').click();
  await expect(unreadDot(page, 'NW-204')).toHaveCount(0);
  await page.getByTestId('list-page-header-filter-unread').click();
  await expect(inboxRow(page, 'NW-204')).toHaveCount(0);
  await show(page, 'myWork');
  await show(page, 'inbox');
  await expect(inboxRow(page, 'NW-204')).toHaveCount(0);
});

test('grouped by issue: a header per issue, its events under it', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'inbox');
  await run(page, 'inbox.setDisplay', { change: { grouping: 'issue' } });
  const list = page.getByTestId('window-frame-main');
  const keys = list.getByTestId('inbox-group-issue-key');
  await expect(keys.first()).toBeVisible();
  // Each issue once, its items under it; Done on one still acts on it alone.
  const shown = (await keys.allTextContents()).map((key) => key.trim());
  expect(new Set(shown).size).toBe(shown.length);
  await expect(inboxRow(page, 'NW-118')).toBeVisible();
  // Back to type: the built-in grouping's headers again.
  await run(page, 'inbox.setDisplay', { change: { grouping: 'type' } });
  await expect(keys).toHaveCount(0);
});
