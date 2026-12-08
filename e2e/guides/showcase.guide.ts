// Automatic timesheets (website/guide/timesheets-and-inbox.mdx): the month's
// drafts made, the Drafts menu that holds every draft action, and the week
// once they're accepted.

import type { Page } from '@playwright/test';
import { pick, press, ready, show } from '../helpers';
import { expect, test } from './shots';

const drafts = (page: Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

test('create drafts, then accept them all', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-month').click();
  // ⌥⌘G: drafts for what the Timesheet shows.
  await press(page, 'Mod+Alt+G');
  await expect(drafts(page).first()).toBeVisible();
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

  // The Drafts menu: every draft action, with its key.
  await page.getByTestId('week-header-drafts').click();
  await expect(
    page.getByTestId('menu-item-timesheet-accept-all-drafts'),
  ).toBeVisible();
  await shot('showcase/drafts-menu');
  await page.keyboard.press('Escape');

  // This week, then Accept all: logged, one undo step.
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  await expect(drafts(page).first()).toBeVisible();
  await page.getByTestId('week-header-drafts').click();
  await pick(page, 'timesheet-accept-all-drafts');
  await expect(drafts(page)).toHaveCount(0);
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });
  await shot('showcase/accepted');
});
