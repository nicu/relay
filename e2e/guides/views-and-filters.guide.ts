// Views and filters (website/guide/views-and-filters.mdx): My work as a list
// grouped by status with an issue selected, the same as a board, the View
// menu, and the filter bar with a filter in place and its values. Then an
// issue's page, with what GitHub reports on it in the rail's Development.

import type { Page } from '@playwright/test';
import { issueCard, issueRow, openIssue, ready, show } from '../helpers';
import { expect, test } from './shots';

const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

test('a list, a board, the View menu and the filter bar', async ({
  page,
  shot,
}) => {
  await ready(page);
  await show(page, 'myWork');

  // The list, grouped by status, with an issue peeked beside it (Space).
  await expect(page.getByTestId('view-mode-switch-list')).toBeVisible();
  await issueRow(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await toastsGone(page);
  await shot('views/list');

  // The same issues as a board, a column per status; the peek closed
  // (Space on its card again) so every column shows.
  await page.getByTestId('view-mode-switch-board').click();
  await expect(page.getByTestId('issue-card').first()).toBeVisible();
  await issueCard(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-panel-header')).toHaveCount(0);
  await toastsGone(page);
  await shot('views/board');
  await page.getByTestId('view-mode-switch-list').click();
  await expect(issueRow(page, 'NW-118')).toBeVisible();

  // View: grouping, ordering, a board's columns.
  await page.getByTestId('issue-view-controls-display').click();
  await page.getByTestId('menu-item-grouping').hover();
  await expect(page.getByTestId('menu-item-status-group')).toBeVisible();
  await shot('views/view-menu');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // A filter: Priority › High, then its values again from its pill.
  await page.getByTestId('issue-filter-bar-add').click();
  await page.getByTestId('menu-item-priority').hover();
  await page.getByTestId('menu-item-high').click();
  const pill = page.locator(
    '[data-testid="issue-filter-bar-pill"][data-filter-id="priority"]',
  );
  await expect(pill).toBeVisible();
  await expect(page.getByTestId('issue-filter-bar-count')).toContainText('of');
  await toastsGone(page);
  await shot('views/filtered');
  await pill.click();
  await page.getByTestId('menu-item-priority').hover();
  await expect(page.getByTestId('menu-item-medium')).toBeVisible();
  await shot('views/filter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByTestId('issue-filter-bar-clear').click();

  // An issue's page: Development, from GitHub through Jira, in its rail.
  await openIssue(page, 'NW-118');
  const development = page.getByTestId('issue-development');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="pull-request"]'),
  ).toContainText('#44');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="checks"]'),
  ).toContainText('Checks passed');
  await toastsGone(page);
  await page.mouse.move(0, 0);
  await shot('issues/development-page');
  await shot('issues/development', development);
});
