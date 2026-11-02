// Tabs (website/guide/tabs.mdx): issues opened in tabs, gathered by epic in
// the sidebar's Open section, two pinned, a tab's menu searched for its
// Close entries, and ⌘P showing only the pinned ones.

import type { Page } from '@playwright/test';
import { openIssue, press, ready } from '../helpers';
import { expect, test } from './shots';

const sidebarTab = (page: Page, key: string) =>
  page.getByTestId('sidebar-issue').filter({ hasText: key });

const quiet = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

test('tabs by epic, pinned ones, and ⌘P’s Pinned', async ({ page, shot }) => {
  await ready(page);
  // Each opened from My work with a double-click: a tab, in its epic's group.
  for (const key of ['NW-118', 'NW-121', 'NW-204', 'NW-209', 'NW-220'])
    await openIssue(page, key);

  // Two pinned: one from its header's star, one with ⌥⌘P.
  await page.getByTestId('issue-page-header-pin').click();
  await expect(page.getByTestId('toast-message')).toHaveText('Pinned NW-220');
  await sidebarTab(page, 'NW-204').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-204');
  await press(page, 'Mod+Alt+P');
  await expect(page.getByTestId('issue-page-header-pin')).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Back on a tab of the Checkout redesign group.
  await sidebarTab(page, 'NW-118').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-118');
  await expect(page.getByTestId('sidebar-group')).toHaveCount(2);
  await quiet(page);
  await shot('tabs/sidebar', page.getByTestId('window-frame-sidebar'));
  await shot('tabs/issue-tab');

  // A tab's menu: the issue's, then its own; typing finds the Close entries.
  await sidebarTab(page, 'NW-118').click({ button: 'right' });
  await expect(page.getByTestId('menu-item-pin')).toBeVisible();
  await page.keyboard.type('close');
  await expect(page.getByTestId('menu-item-close-all-tabs')).toBeVisible();
  await expect(page.getByTestId('menu-item-pin')).toHaveCount(0);
  await shot('tabs/tab-menu');
  await press(page, 'Escape');
  await press(page, 'Escape');

  // ⌘P with only the pinned issues.
  await press(page, 'Mod+P');
  const sheet = page.getByTestId('quick-open');
  await expect(sheet.getByText('Recent')).toBeVisible();
  await page
    .locator('[data-testid="quick-open-pill"][data-pill-id="tabs:pinned"]')
    .click();
  // The tab filters narrow a search: with nothing typed ⌘P lists Recent.
  await page.getByTestId('quick-open-input').fill('NW');
  await expect(
    sheet.locator('[data-testid="palette-item"][data-item-id*=":NW-"]'),
  ).toHaveCount(2);
  await shot('tabs/quick-open-pinned');
});
