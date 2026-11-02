import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { press, ready, show, waiting } from '../helpers';

// Time tracking without timers: what you did becomes drafts on the
// Timesheet, each saying why, and only what you accept is logged.

const drafts = (page: Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

async function draftsThisWeek(page: Page) {
  await show(page, 'timesheet');
  await press(page, 'Mod+Shift+G');
  await expect(page.getByTestId('week-summary-drafts-text')).toContainText(
    'drafts',
  );
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  await expect(drafts(page).first()).toBeVisible();
}

test('drafts come from what you did, and say why', async ({ page }) => {
  await ready(page);
  await draftsThisWeek(page);
  await expect(page.getByTestId('week-summary-drafts-text')).toContainText(
    'if accepted',
  );

  await drafts(page).last().click();
  await expect(page.getByText(/Drafted because: \d+ \w+/)).toBeVisible();
  await page.getByRole('button', { name: 'Signals' }).click();
  await expect(page.getByTestId('draft-summary-title')).toContainText('Draft');
  await expect(page.getByTestId('draft-summary-strength')).toBeVisible();
  // Nothing has gone to Jira.
  await expect(waiting(page)).toHaveCount(0);
});

test('accept a draft to log it, and undo to have the draft back', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  const count = await drafts(page).count();

  await drafts(page).last().click();
  await page.getByRole('button', { name: 'Accept' }).click();

  await expect(drafts(page)).toHaveCount(count - 1);
  await expect(waiting(page)).toHaveText('1');

  await press(page, 'Mod+Z');
  await expect(drafts(page)).toHaveCount(count);
  await expect(waiting(page)).toHaveCount(0);
});
