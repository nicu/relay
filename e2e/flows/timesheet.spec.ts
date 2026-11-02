import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  openIssue,
  pick,
  press,
  ready,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

// The seed's dates are relative to today, and today may be any weekday, so
// these read last week (always logged) and log on today (always shown).
const blocks = (page: Page) => page.getByTestId('worklog-block');

test('week and month show what was logged', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await expect(page.getByTestId('week-title')).toContainText('Week of');
  await expect(page.getByTestId('week-header-range-week')).toHaveAttribute(
    'aria-checked',
    'true',
  );

  await page.getByTestId('week-header-previous').click();

  await expect(blocks(page).first()).toBeVisible();
  await expect(page.getByTestId('day-header')).toHaveCount(5);
  await expect(page.getByTestId('week-summary-logged')).toHaveText(/\d+h/);
  await expect(page.getByTestId('week-summary-row').first()).toBeVisible();

  await page.getByTestId('week-header-range-month').click();
  await expect(page.getByTestId('month-calendar')).toBeVisible();
  await expect(page.getByTestId('week-calendar')).toHaveCount(0);
  await expect(page.getByTestId('week-title')).toHaveText(/^\w+ \d{4}$/);
  await expect(page.getByTestId('month-chip').first()).toBeVisible();
  await expect(page.getByTestId('week-summary-logged')).toHaveText(/\d+h/);

  await page.getByTestId('week-header-range-week').click();
  await expect(page.getByTestId('week-calendar')).toBeVisible();
  await expect(page.getByTestId('month-calendar')).toHaveCount(0);
});

test('stepping through time and back to today', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  const title = page.getByTestId('week-title');
  const today = await title.innerText();

  await page.getByTestId('week-header-previous').click();
  await expect(title).not.toHaveText(today);
  await page.getByTestId('week-header-next').click();
  await expect(title).toHaveText(today);
  await page.getByTestId('week-header-previous').click();
  await page.getByTestId('week-header-today').click();
  await expect(title).toHaveText(today);
});

test('picking a block shows its issue beside the calendar', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();

  await blocks(page).first().click();

  await expect(page.getByTestId('issue-title')).toBeVisible();
  await expect(page.getByTestId('week-summary')).toHaveCount(0);
});

test('log time on an issue, see the block, delete it, undo', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('issue-tabs-worklogs-count')).toHaveText('0');

  await page.getByTestId('issue-page-header-log-time').click();
  await expect(page.getByTestId('log-time-title')).toContainText('NW-118');
  await page.getByTestId('worklog-fields-duration').fill('2h 30m');
  await page.getByTestId('worklog-fields-comment').fill('Unknown-product copy');
  await page.getByTestId('log-time-submit').click();

  await expect(page.getByTestId('log-time')).toHaveCount(0);
  await expect(toast(page)).toHaveText('Logged 2h 30m on NW-118');
  await expect(page.getByTestId('issue-tabs-worklogs-count')).toHaveText('1');
  await expect(waiting(page)).toHaveText('1');

  await show(page, 'timesheet');
  const logged = blocks(page).filter({
    has: page.getByTestId('worklog-block-mark'),
  });
  await expect(logged).toHaveCount(1);
  await expect(logged).toHaveAttribute('data-issue-key', 'NW-118');
  await expect(logged.getByTestId('worklog-block-duration')).toHaveText(
    '2h 30m',
  );

  await logged.click();
  await press(page, 'Backspace');
  await expect(toast(page)).toHaveText('Deleted 2h 30m on NW-118');
  await expect(waiting(page)).toHaveCount(0);

  await expect(logged).toHaveCount(0);

  await undo(page, 'Delete 2h 30m on NW-118');
  await expect(logged).toHaveCount(1);
  await expect(waiting(page)).toHaveText('1');
});

test('a deleted block leaves the calendar at once', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  // That week's blocks are read after the switch.
  await expect(blocks(page).first()).toBeVisible();
  const count = await blocks(page).count();
  await blocks(page).first().click();
  await press(page, 'Backspace');
  await expect(toast(page)).toContainText('Deleted');
  await expect(blocks(page)).toHaveCount(count - 1);
});

test('edit a block through its dialog', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  const block = blocks(page).first();
  await block.click();
  await block.dblclick();
  await expect(page.getByTestId('log-time')).toBeVisible();

  await page.getByTestId('worklog-fields-duration').fill('5h');
  await page.getByTestId('log-time-submit').click();

  await expect(page.getByTestId('log-time')).toHaveCount(0);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText('5h');
});

test('a block’s menu edits and deletes it, on the week and the month', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();

  await blocks(page).first().click({ button: 'right' });
  await pick(page, 'edit-worklog');
  await expect(page.getByTestId('log-time')).toBeVisible();
  await page.getByTestId('log-time-cancel').click();

  // The keyboard's way to the same menu.
  await blocks(page).first().click();
  await press(page, 'Shift+F10');
  await expect(page.getByTestId('menu-item-delete-worklog')).toBeVisible();
  await press(page, 'Escape');

  await page.getByTestId('week-header-range-month').click();
  await expect(page.getByTestId('month-calendar')).toBeVisible();
  await expect(blocks(page).first()).toBeVisible();
  const count = await blocks(page).count();
  await blocks(page).first().click({ button: 'right' });
  await pick(page, 'delete-worklog');
  await expect(toast(page)).toContainText('Deleted');
  await expect(blocks(page)).not.toHaveCount(count);
});

test('a time that makes no sense is refused', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await page.getByTestId('issue-page-header-log-time').click();
  await page.getByTestId('worklog-fields-duration').fill('nonsense');
  await page.getByTestId('log-time-submit').click();
  await expect(page.getByTestId('log-time')).toBeVisible();
  await expect(page.getByTestId('issue-tabs-worklogs-count')).toHaveText('0');
});
