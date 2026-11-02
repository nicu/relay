// Time tracking without timers (website/guide/time-tracking/): what you did
// becomes signals, signals become drafts on the Timesheet, each saying why,
// and only what you accept reaches Jira.

import { palette, press, ready, show } from '../helpers';
import { expect, test } from './shots';

const drafts = (page: import('@playwright/test').Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

test('signals, drafts, and why each is there', async ({ page, shot }) => {
  await ready(page);

  // What you did: Jira and your commits, day by day.
  await show(page, 'activity');
  await expect(page.getByTestId('activity-page')).toBeVisible();
  await shot('time-tracking/activity');

  // Drafts for the month, from those signals.
  await show(page, 'timesheet');
  // ⇧⌘G: this month's drafts.
  await press(page, 'Mod+Shift+G');
  await expect(page.getByTestId('week-summary-drafts-text')).toBeVisible();
  // Generating's toast goes by itself; the shots are of the drafts.
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.getByTestId('week-header-range-month').click();
  await expect(drafts(page).first()).toBeVisible();
  await shot('time-tracking/drafts-month');

  // This week, today's beside the days drafted.
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  await expect(drafts(page).first()).toBeVisible();
  await shot('time-tracking/drafts-week');

  // Why a draft is there: the reason over its issue, then its signals.
  await drafts(page).filter({ hasText: 'NW-118' }).last().click();
  await expect(page.getByText(/Drafted because/)).toBeVisible();
  await shot('time-tracking/draft-why');
  await page.getByRole('button', { name: 'Signals' }).click();
  await expect(page.getByTestId('draft-summary')).toBeVisible();
  await shot('time-tracking/draft-signals');
  await press(page, 'Escape');

  // How drafts share out a day: Settings › Timesheet.
  await palette(page, 'Worklog steps');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Signal weights')).toBeVisible();
  await shot('time-tracking/settings');
  await press(page, 'Escape');

  // Where commits come from: Settings › Repositories, the demo's northwind
  // clone linked, and the commit emails under it.
  await palette(page, 'Commit emails');
  await page.keyboard.press('Enter');
  const settings = page.getByRole('dialog');
  const add = settings.getByRole('button', { name: 'Add a repository…' });
  await expect(add).toBeVisible();
  await expect(settings.getByText('Git repository')).toBeVisible();
  // The demo's folder is a temporary one, on this computer: the shot shows
  // where a clone usually is instead, the same on every run.
  await settings.getByTestId('settings-list-item-meta').evaluate((meta) => {
    meta.textContent = '~/code/northwind · Git repository';
  });
  await expect(settings.getByText('~/code/northwind')).toBeVisible();
  await shot('time-tracking/repositories');
  // The linked list alone: the repository's row and Add a repository….
  const linked = settings.getByTestId('settings-list-item').locator('xpath=..');
  await shot('time-tracking/repositories-add', linked);
});
