import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../app';
import { openIssue, ready, show } from '../helpers';

/**
 * Rests the pointer on `key` until its preview shows. The page may still
 * be settling (its comments loading) and move the key from under the
 * pointer before the preview's delay, so it rests again until it opens.
 */
async function restOn(page: Page, key: Locator) {
  await expect(async () => {
    await page.mouse.move(0, 0);
    await key.hover();
    await expect(page.getByTestId('issue-preview')).toBeVisible({
      timeout: 1500,
    });
  }).toPass();
}

// Resting on an issue key in text previews that issue; its text wraps to
// the preview's width, its latest comment too, so it only scrolls down.
test('an issue key’s preview, with its latest comment, never scrolls sideways', async ({
  page,
}) => {
  await openIssue(page, 'NW-209');
  const link = page
    .getByTestId('linked-text-issue-link')
    .filter({ hasText: 'NW-204' })
    .first();
  await restOn(page, link);
  await expect(
    page.getByTestId('issue-preview').getByTestId('issue-header-key'),
  ).toContainText('NW-204');
  await expect(page.getByTestId('issue-preview-comments')).toBeVisible();
  const sideways = await page
    .getByTestId('issue-preview-body')
    .evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(sideways).toBe(0);
});

// A row's key previews too; the issue's own header key doesn't.
test('resting on a row’s key previews its issue', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  const key = page.getByTestId('issue-row-key-link').first();
  const shown = await key.getAttribute('data-issue-key');
  await restOn(page, key);
  await expect(
    page.getByTestId('issue-preview').getByTestId('issue-header-key'),
  ).toContainText(shown ?? '');
});

// Escape closes the preview, and only the preview.
test('Escape closes an issue’s preview', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await restOn(page, page.getByTestId('issue-row-key-link').first());
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('issue-preview')).toHaveCount(0);
});
