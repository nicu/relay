import { expect, test } from '../app';
import {
  inboxRow,
  openIssue,
  palette,
  paletteIssue,
  press,
  ready,
  show,
  toast,
} from '../helpers';

test('Ctrl+K runs a command', async ({ page }) => {
  await ready(page);
  await palette(page, 'timesheet');
  await expect(page.getByTestId('palette-item').first()).toContainText(
    'Timesheet',
  );

  await press(page, 'Enter');

  await expect(page.getByTestId('week-header')).toBeVisible();
  await expect(page.getByTestId('command-palette')).toHaveCount(0);
});

test('Ctrl+K acts on what the page has selected', async ({ page }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();

  await press(page, 'Mod+K');
  await expect(page.getByTestId('command-palette-chip')).toContainText(
    'NW-118',
  );
  await page.getByTestId('command-palette-input').fill('done');
  await page
    .locator('[data-testid="palette-item"][data-item-id$="inbox.doneSelected"]')
    .click();

  await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
  await expect(toast(page)).toHaveText('Marked NW-118 as done');

  await palette(page, 'undo');
  await press(page, 'Enter');
  await expect(toast(page)).toContainText('Undone:');
  await expect(inboxRow(page, 'NW-118')).toBeVisible();
});

test('Ctrl+K finds an issue, by key and by words', async ({ page }) => {
  await ready(page);
  await palette(page, 'NW-204');
  await expect(paletteIssue(page, 'NW-204')).toContainText(
    'Shipment ETA on the order page',
  );

  await page.getByTestId('command-palette-input').fill('invoice totals');
  await expect(paletteIssue(page, 'NW-221')).toBeVisible();

  await press(page, 'Enter');
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-221');
});

test('a query with > lists only commands', async ({ page }) => {
  await ready(page);
  await palette(page, '>lead times');
  await expect(paletteIssue(page, 'NW-121')).toHaveCount(0);
  await page.getByTestId('command-palette-input').fill('lead times');
  await expect(paletteIssue(page, 'NW-121')).toBeVisible();
});

test('an operator search filters issues', async ({ page }) => {
  await ready(page);
  await palette(page, 'is:open');

  await expect(paletteIssue(page, 'NW-118')).toBeVisible();
  await expect(paletteIssue(page, 'NW-204')).toBeVisible();
  // Done issues are not open.
  await expect(paletteIssue(page, 'NW-215')).toHaveCount(0);
  await expect(paletteIssue(page, 'NW-124')).toHaveCount(0);

  await page.getByTestId('command-palette-input').fill('is:done');
  await expect(paletteIssue(page, 'NW-215')).toBeVisible();
  await expect(paletteIssue(page, 'NW-118')).toHaveCount(0);
});

test('the operators are offered as they are typed', async ({ page }) => {
  await ready(page);
  await palette(page, 'is:');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await expect(paletteIssue(page, 'NW-118')).toHaveCount(0);
});

test('Esc closes it and leaves the page as it was', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await palette(page, 'timesheet');
  await press(page, 'Escape');
  await expect(page.getByTestId('command-palette')).toHaveCount(0);
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
});

test('Ctrl+P opens an issue', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+P');
  await expect(page.getByTestId('quick-open')).toBeVisible();
  await page.getByTestId('quick-open-input').fill('Lead times');
  await expect(paletteIssue(page, 'NW-121')).toBeVisible();

  await press(page, 'Enter');

  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-121');
  await expect(page.getByTestId('quick-open')).toHaveCount(0);
});

test('Ctrl+P lists what was opened last first', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+P');
  await page.getByTestId('quick-open-input').fill('Lead times');
  await expect(paletteIssue(page, 'NW-121')).toBeVisible();
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-121');

  await press(page, 'Mod+P');
  await expect(page.getByTestId('palette-item').first()).toContainText(
    'NW-121',
  );
  await press(page, 'Escape');
});

test('Ctrl+P’s Pinned and In tabs list their issues with nothing typed', async ({
  page,
}) => {
  await ready(page);
  // Each in a tab of its own: opening browses the tab shown.
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+T');
  await openIssue(page, 'NW-121');
  await page.getByTestId('issue-page-header-pin').click();
  await expect(toast(page)).toHaveText('Pinned NW-121');

  await press(page, 'Mod+P');
  const sheet = page.getByTestId('quick-open');
  const pill = (id: string) =>
    sheet.locator(`[data-testid="search-pill"][data-pill-id="${id}"]`);
  const rows = sheet.getByTestId('palette-item');
  await expect(sheet.getByText('Recent')).toBeVisible();

  await pill('tabs:pinned').click();
  await expect(sheet.getByText('Recent')).toHaveCount(0);
  await expect(rows).toHaveCount(1);
  await expect(paletteIssue(page, 'NW-121')).toBeVisible();

  // In tabs: every tab, in the sidebar's order (pinned first).
  await pill('tabs:open').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('data-item-id', 'open:NW-121');
  await expect(rows.nth(1)).toHaveAttribute('data-item-id', 'open:NW-118');

  // Typing searches within the filter (Look for's rows aside).
  await page.getByTestId('quick-open-input').fill('NW');
  await expect(
    sheet.locator('[data-testid="palette-item"][data-item-id*=":NW-"]'),
  ).toHaveCount(2);
  await press(page, 'Escape');
});
