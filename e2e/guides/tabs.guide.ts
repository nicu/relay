// Tabs (website/guide/tabs.mdx): pages and issues in the title bar's
// strip, one pinned, Recently viewed under the clock, a tab's menu searched
// for its Close entries, and ⌘P showing only the pinned ones.

import { expect as baseExpect } from '@playwright/test';
import { openEpic, openIssue, press, ready, show } from '../helpers';
import { expect, test } from './shots';

const quiet = (page: import('@playwright/test').Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

test('the strip, Recently viewed, a pinned tab, ⌘P’s Pinned', async ({
  page,
  shot,
}) => {
  await ready(page);
  // A pinned issue, then Inbox, an issue and an epic in tabs.
  await openIssue(page, 'NW-220');
  await press(page, 'Mod+Alt+P');
  await expect(page.getByTestId('toast-message')).toHaveText('Pinned NW-220');
  await press(page, 'Mod+T');
  await press(page, 'Mod+T');
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await openEpic(page, 'NW-100');
  await quiet(page);
  await shot('tabs/strip', page.getByTestId('title-bar'));
  await shot('tabs/sidebar', page.getByTestId('window-frame-sidebar'));

  // Recently viewed: any page, newest first.
  await page.getByTestId('history-nav-recent').click();
  await baseExpect(page.getByTestId('menu-item-timesheet')).toBeVisible();
  await shot('tabs/recent');
  await press(page, 'Escape');

  // A tab's menu: the issue's, then its own; typing finds the Close entries.
  await page
    .getByTestId('strip-tab')
    .filter({ hasText: 'NW-118' })
    .click({ button: 'right' });
  await expect(page.getByTestId('menu-item-pin')).toBeVisible();
  await page.keyboard.type('close');
  await expect(page.getByTestId('menu-item-close-all-tabs')).toBeVisible();
  await shot('tabs/tab-menu');
  await press(page, 'Escape');
  await press(page, 'Escape');

  // ⌘P with only the pinned issues.
  await press(page, 'Mod+P');
  const sheet = page.getByTestId('quick-open');
  await page
    .locator('[data-testid="quick-open-pill"][data-pill-id="tabs:pinned"]')
    .click();
  await expect(
    sheet.locator('[data-testid="palette-item"][data-item-id*=":NW-"]'),
  ).toHaveCount(1);
  await shot('tabs/quick-open-pinned');
});
