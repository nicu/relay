import { expect } from '@playwright/test';
import { test } from '../app';
import { openIssue, ready } from '../helpers';

// Resting on an issue key in text previews that issue; its text wraps to
// the preview's width, its latest comment too, so it only scrolls down.
test('an issue key’s preview, with its latest comment, never scrolls sideways', async ({
  page,
}) => {
  await openIssue(page, 'NW-209');
  await page
    .getByTestId('linked-text-issue-link')
    .filter({ hasText: 'NW-204' })
    .first()
    .hover();
  await expect(page.getByTestId('issue-preview-key')).toContainText('NW-204');
  await expect(page.getByTestId('issue-preview-comments')).toBeVisible();
  const sideways = await page
    .getByTestId('issue-preview-body')
    .evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(sideways).toBe(0);
});

// A row's key previews too; the issue's own header key doesn't.
test('resting on a row’s key previews its issue', async ({ page }) => {
  await ready(page);
  const key = page.getByTestId('issue-row-key-link').first();
  const shown = await key.getAttribute('data-issue-key');
  await key.hover();
  await expect(page.getByTestId('issue-preview-key')).toContainText(
    shown ?? '',
  );
});

// Escape closes the preview, and only the preview.
test('Escape closes an issue’s preview', async ({ page }) => {
  await ready(page);
  await page.getByTestId('issue-row-key-link').first().hover();
  await expect(page.getByTestId('issue-preview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('issue-preview')).toHaveCount(0);
});
