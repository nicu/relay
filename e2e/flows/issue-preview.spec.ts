import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../app';
import { inboxRow, issueRow, openIssue, ready, show } from '../helpers';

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

// An issue's epic chip previews the epic, as a key does: its header, title
// and how far along it is, as its page draws it; a hover card, no tooltip.
test('resting on an issue’s epic chip previews the epic and its progress', async ({
  page,
}) => {
  // A peek keeps the chips under its title (an issue's page has Details').
  await ready(page);
  await inboxRow(page, 'NW-118').click();
  const chip = page.getByTestId('issue-panel-header').getByTestId('issue-epic');
  await expect(chip).not.toHaveAttribute('data-tooltip');
  await restOn(page, chip);
  const preview = page.getByTestId('issue-preview');
  await expect(preview.getByTestId('issue-header-key')).toContainText('NW-100');
  await expect(preview.getByTestId('issue-preview-title')).toContainText(
    'Supplier portal',
  );
  await expect(preview.getByTestId('epic-progress-label')).toContainText(
    /\d+%/,
  );
  // A hover card, so no tooltip over it.
  await expect(page.getByTestId('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
});

// The epic previews the same from a row's pill and the details' Epic value.
test('a row’s epic pill and the details’ Epic preview the epic', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  const preview = page.getByTestId('issue-preview');
  await restOn(page, issueRow(page, 'NW-118').getByTestId('issue-row-epic'));
  await expect(preview.getByTestId('issue-header-key')).toContainText('NW-100');
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);

  await openIssue(page, 'NW-118');
  const value = page.getByTestId('issue-rail').getByTestId('issue-epic-value');
  await expect(value).toContainText('Supplier portal');
  await expect(value).not.toHaveAttribute('data-tooltip');
  await restOn(page, value);
  await expect(preview.getByTestId('issue-header-key')).toContainText('NW-100');
});
