// The Timesheet (website/guide/time-tracking/timesheet.mdx): last week as logged, and the
// month.

import { ready, show } from '../helpers';
import { expect, test } from './shots';

test('the week and the month', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'timesheet');
  // Last week is the one the demo has logged in full.
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();
  await expect(page.getByTestId('week-summary-row').first()).toBeVisible();
  await shot('timesheet/week');

  await page.getByTestId('week-header-range-month').click();
  await expect(page.getByTestId('month-chip').first()).toBeVisible();
  await shot('timesheet/month');
});
