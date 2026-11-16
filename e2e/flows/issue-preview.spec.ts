import { expect } from '@playwright/test';
import { test } from '../app';
import { openIssue } from '../helpers';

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
