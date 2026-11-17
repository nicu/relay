import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, palette, press, ready } from '../helpers';

// The Search page (docs/ui-structure.md › Search): every kind the demo
// stores, a chip each, Search Jira's remote issues (demo/remote.ts), and
// opening a result here or in a new tab.

const chip = (page: Page, id: string) => page.getByTestId(`search-kinds-${id}`);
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
  test.setTimeout(90_000);
  await ready(page);
  // "price list": NW-112 and its comment, its commit, the portal's docs.
  await searchFor(page, 'price list');

  await expect(issueRow(page, 'NW-112')).toBeVisible();
  await expect(hits(page, 'comment').first()).toContainText('NW-112');
  await expect(hits(page, 'comment').first()).toContainText('price list');
  // Product knowledge reads the demo's repository after the app opens.
  await expect(hits(page, 'commit').first()).toContainText(
    'Price list import',
    { timeout: 60_000 },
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
    chip(page, 'issues').getByTestId('search-kinds-issues-count'),
  ).not.toHaveText('0');

  await chip(page, 'issues').click();
  await expect(chip(page, 'issues')).toHaveAttribute('aria-checked', 'true');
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

test('a found comment shows its issue at that comment, its words marked', async ({
  page,
}) => {
  await ready(page);
  await searchFor(page, 'price list');
  await chip(page, 'comments').click();
  await hits(page, 'comment')
    .filter({ hasText: 'NW-112' })
    .filter({ hasText: 'Wired the CSV upload' })
    .click();
  // The issue itself, not a result beside it.
  await expect(page.getByTestId('issue-panel')).toBeVisible();
  await expect(page.getByTestId('search-preview')).toHaveCount(0);
  const comments = page.getByTestId('issue-panel').getByTestId('comment');
  await expect(
    comments.filter({ hasText: 'Wired the CSV upload' }),
  ).toHaveAttribute('data-focused', 'true');
  await expect(
    comments.filter({ hasText: 'Design is final' }),
  ).not.toHaveAttribute('data-focused', 'true');
  // `price` and `list` are marked in the issue, as find in page marks them.
  await expect
    .poll(() =>
      page.evaluate(() => CSS.highlights.get('search-match')?.size ?? 0),
    )
    .toBeGreaterThan(0);
});

test('the Search button lists recent searches, to search again or forget', async ({
  page,
}) => {
  await ready(page);
  await page.getByTestId('sidebar-search').click();
  const field = page.getByTestId('search-query');
  await expect(field).toBeFocused();
  // ↵ keeps a search: it's the page's now, in Recently viewed.
  await field.fill('lead times');
  await field.press('Enter');
  await expect(issueRow(page, 'NW-121')).toBeVisible();

  // An empty Search page lists it; opening it searches again.
  await field.fill('');
  const recent = page.getByTestId('search-recent');
  await expect(recent).toHaveCount(1);
  await expect(recent).toContainText('lead times');
  await recent.click();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('lead times');
  await expect(issueRow(page, 'NW-121')).toBeVisible();

  // Clear History forgets it; ⌘Z brings it back.
  await field.fill('');
  await page.getByTestId('search-clear-history').click();
  await page.keyboard.press('Enter');
  await expect(recent).toHaveCount(0);
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await press(page, 'Mod+Z');
  await expect(recent).toHaveCount(1);
});

test('⌘P’s pills narrow the search, and a kept search opens with them', async ({
  page,
}) => {
  await ready(page);
  await page.getByTestId('sidebar-search').click();
  const field = page.getByTestId('search-query');
  const pill = (id: string) =>
    page.locator(`[data-testid="search-pill"][data-pill-id="${id}"]`);
  await field.fill('lead times');
  await expect(issueRow(page, 'NW-121')).toBeVisible();

  // Summary only: the words must be in its summary, as they are in NW-121's.
  await pill('scope:summary').click();
  await expect(pill('scope:summary')).toHaveAttribute('aria-pressed', 'true');
  await expect(issueRow(page, 'NW-121')).toBeVisible();
  await expect(field).toHaveValue('lead times');

  // ↵ keeps it: the recent search holds the pill's operator, and opening
  // it picks the pill again, the field holding the words alone.
  await field.press('Enter');
  await field.fill('');
  await expect(pill('scope:summary')).toHaveAttribute('aria-pressed', 'true');
  await pill('scope:summary').click();
  const recent = page.getByTestId('search-recent');
  // It reads as its words and its pill's name.
  await expect(recent.first().getByTestId('search-recent-label')).toHaveText(
    'lead times',
  );
  await expect(recent.first().getByTestId('search-recent-detail')).toHaveText(
    'Summary',
  );
  await recent.first().click();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('lead times');
  await expect(pill('scope:summary')).toHaveAttribute('aria-pressed', 'true');

  // ⌫ in the empty field takes the last pill off.
  await field.fill('');
  await field.press('Backspace');
  await expect(pill('scope:summary')).toHaveAttribute('aria-pressed', 'false');
});

test('Search Jira finds the issues not stored here', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+Shift+K');
  await page.getByTestId('search-query').fill('tariff');
  // Nothing stored says tariff: the list is Search Jira alone.
  const jira = page.getByTestId('search-jira');
  await expect(jira).toContainText('Search Jira for “tariff”');
  await expect(page.getByTestId('issue-row')).toHaveCount(0);

  await jira.click();
  await page.keyboard.press('Enter');
  await expect(issueRow(page, 'NW-141')).toBeVisible();
  await expect(issueRow(page, 'NW-142')).toBeVisible();
  await expect(jira).toContainText('Found 2 in Jira');
  // Stored now, as a lookup's are: they're found here from now on.
  await expect(
    chip(page, 'issues').getByTestId('search-kinds-issues-count'),
  ).toHaveText('2');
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
  await expect(page.getByTestId('tab-strip')).toContainText('NW-121');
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
