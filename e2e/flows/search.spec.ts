import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, palette, press, ready } from '../helpers';

// The Search page (docs/ui-structure.md › Search): every kind the demo
// stores, a chip each, Search Jira's remote issues (demo/remote.ts), and
// opening a result here or in a new tab.

const chip = (page: Page, id: string) =>
  page.locator(`[data-testid="search-chip"][data-chip="${id}"]`);
const hits = (page: Page, kind: string) =>
  page.locator(`[data-testid="search-hit"][data-kind="${kind}"]`);
const section = (page: Page, title: string) =>
  page.getByTestId('group-header').filter({ hasText: title });

/** The Search page on `query`, from ⌘K's Search for “…”. */
async function searchFor(page: Page, query: string) {
  await palette(page, query);
  const row = page
    .getByTestId('palette-item')
    .filter({ hasText: `Search for “${query}”` });
  await row.click();
  await expect(page.getByTestId('search-query')).toHaveValue(query);
}

test('finds every kind, and each chip shows its own', async ({ page }) => {
  await ready(page);
  // "CSV": NW-112 and its comment, its commit, the price list docs.
  await searchFor(page, 'csv');

  await expect(issueRow(page, 'NW-112')).toBeVisible();
  await expect(hits(page, 'comment').first()).toContainText('NW-112');
  await expect(hits(page, 'comment').first()).toContainText('CSV');
  // Product knowledge reads the demo's repository after the app opens.
  await expect(hits(page, 'commit').first()).toContainText(
    'Parse supplier CSV columns',
    { timeout: 30_000 },
  );
  await expect(hits(page, 'doc').first()).toBeVisible();
  for (const title of [
    'Issues',
    'Comments and descriptions',
    'Commits and code',
    'Docs and decisions',
  ]) {
    await expect(section(page, title)).toBeVisible();
  }
  // Each chip counts what its kind found.
  await expect(
    chip(page, 'issues').getByTestId('search-chip-count'),
  ).not.toHaveText('0');

  await chip(page, 'issues').click();
  await expect(chip(page, 'issues')).toHaveAttribute('aria-pressed', 'true');
  await expect(issueRow(page, 'NW-112')).toBeVisible();
  await expect(page.getByTestId('search-hit')).toHaveCount(0);

  await chip(page, 'comments').click();
  await expect(hits(page, 'comment').first()).toBeVisible();
  await expect(page.getByTestId('issue-row')).toHaveCount(0);

  await chip(page, 'code').click();
  await expect(hits(page, 'commit').first()).toBeVisible();
  await expect(hits(page, 'comment')).toHaveCount(0);

  await chip(page, 'docs').click();
  await expect(hits(page, 'doc').first()).toBeVisible();
  await expect(hits(page, 'commit')).toHaveCount(0);

  // The chip chosen stays: All again for the next test's sake is a click.
  await chip(page, 'all').click();
  await expect(section(page, 'Issues')).toBeVisible();
});

test('Search Jira finds the issues not stored here', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+Shift+K');
  await page.getByTestId('search-query').fill('customs');
  // Nothing stored says customs: Issues holds only Search Jira.
  const jira = page.getByTestId('search-jira');
  await expect(jira).toContainText('Search Jira for “customs”');
  await expect(page.getByTestId('issue-row')).toHaveCount(0);

  await jira.click();
  await page.keyboard.press('Enter');
  await expect(issueRow(page, 'NW-141')).toBeVisible();
  await expect(issueRow(page, 'NW-142')).toBeVisible();
  await expect(jira).toContainText('Found 2 in Jira');
  await expect(page.getByTestId('search-match').first()).toContainText(
    'From Jira',
  );
});

test('↵ opens a result here, ⌘↵ in a new tab', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+Shift+K');
  const field = page.getByTestId('search-query');
  await field.fill('lead times');
  // ↵ in the field: the list takes the keys.
  await field.press('Enter');
  await expect(issueRow(page, 'NW-121')).toBeVisible();

  // ⌘↵: the issue opens in a tab of its own; the search stays.
  await issueRow(page, 'NW-121').click();
  await press(page, 'Mod+Enter');
  await expect(
    page.getByTestId('sidebar-issue').filter({ hasText: 'NW-121' }),
  ).toBeVisible();
  await expect(field).toHaveValue('lead times');

  // ↵: it shows here, and back comes to the search.
  await issueRow(page, 'NW-121').click();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('search-query')).toHaveCount(0);
  await expect(page.getByTestId('issue-title').first()).toContainText(
    'Supplier lead times page',
  );
  await press(page, 'Mod+[');
  await expect(page.getByTestId('search-query')).toHaveValue('lead times');
});
