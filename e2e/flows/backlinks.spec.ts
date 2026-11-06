import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { openIssue, palette, pick, press, ready, undo } from '../helpers';

// Backlinks (docs/plans/notion-obsidian.md § 1) on the demo, offline: NW-221's
// description names NW-112 and NW-209's names NW-204, neither linked.

const mentions = (page: Page) =>
  page.getByTestId('issue-rail').getByTestId('issue-mentions');
const mentioner = (page: Page, key: string) =>
  mentions(page).locator(
    `[data-testid="related-row"][data-issue-key="${key}"]`,
  );

test('an issue lists where others name it; Link links one, and undo takes it back', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-112');

  await expect(mentions(page).getByTestId('issue-mentions-title')).toHaveText(
    'Mentioned in',
  );
  await expect(mentions(page).getByTestId('issue-mentions-count')).toHaveText(
    '1',
  );
  const row = mentioner(page, 'NW-221');
  await expect(row.getByTestId('related-row-label')).toHaveText(
    'Supplier invoice totals off by a cent',
  );
  await expect(row.getByTestId('related-row-meta')).toHaveText('Not linked');
  // Where it is, with the key in bold.
  const place = mentions(page).getByTestId('mention-row');
  await expect(place.getByTestId('mention-row-meta')).toHaveText('Description');
  await expect(place.getByTestId('mention-row-label')).toContainText(
    'with prices from the NW-112 import.',
  );
  await expect(place.locator('strong')).toHaveText('NW-112');

  await row.getByTestId('related-row-link').click();
  await expect(row.getByTestId('related-row-meta')).toHaveText('Linked');
  await expect(row.getByTestId('related-row-link')).toHaveCount(0);
  // The link is a Jira link like any other: NW-221 relates to NW-112 now.
  await expect(page.getByTestId('issue-mentions-hint')).toHaveCount(0);

  await undo(page, 'Link NW-112: Relates to NW-221');
  await expect(row.getByTestId('related-row-meta')).toHaveText('Not linked');
  await expect(row.getByTestId('related-row-link')).toBeVisible();
});

test('Link as picks another link type, and a place opens its issue', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-204');
  const row = mentioner(page, 'NW-209');
  await expect(row.getByTestId('related-row-meta')).toHaveText('Not linked');

  await row.getByTestId('related-row-link-as').click();
  await pick(page, 'blocks-nw-209');
  await expect(row.getByTestId('related-row-meta')).toHaveText('Linked');

  await mentions(page).getByTestId('mention-row').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-209');
});

test('⌘K links an issue that mentions the one shown', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  await palette(page, 'Link an issue that mentions');
  await press(page, 'Enter');
  await page
    .locator('[data-testid="menu-item-issue"][data-issue-key="NW-221"]')
    .click();
  await expect(
    mentioner(page, 'NW-221').getByTestId('related-row-meta'),
  ).toHaveText('Linked');
});

test('mentioned: finds the issues that name a key', async ({ page }) => {
  await ready(page);
  await palette(page, 'mentioned:NW-112');
  await expect(
    page.locator('[data-testid="palette-item"][data-item-id$=":NW-221"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="palette-item"][data-item-id$=":NW-209"]'),
  ).toHaveCount(0);
});
