// Search (website/guide/finding-issues.mdx, index.mdx): the Search page on
// what you typed, every kind it found.

import { issueRow, palette, ready } from '../helpers';
import { expect, test } from './shots';

test('the Search page', async ({ page, shot }) => {
  await ready(page);
  // ⌘K's last row: Search for “…”.
  await palette(page, 'price list');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Search for “price list”' })
    .click();
  await expect(page.getByTestId('search-query')).toHaveValue('price list');
  await expect(issueRow(page, 'NW-112')).toBeVisible();
  await expect(
    page.locator('[data-testid="search-hit"][data-kind="comment"]').first(),
  ).toBeVisible();
  await shot('search/page');
});
