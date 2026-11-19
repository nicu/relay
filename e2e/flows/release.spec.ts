import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, press, ready, toast, undo } from '../helpers';

// Release readiness on the demo (src/main/demo/seed.ts): Northwind's 4.2,
// due in ten days, from Jira alone. NW-118 is still open; NW-199 is done.

const group = (page: Page, title: string) =>
  page.getByTestId('group-header').filter({
    has: page.getByTestId('group-header-title').getByText(title, {
      exact: true,
    }),
  });
const pill = (page: Page, key: string) =>
  issueRow(page, key).getByTestId('issue-row-tag');
const noteLine = (page: Page, key: string) =>
  page.locator(`[data-testid="release-note-line"][data-issue-key="${key}"]`);

/** The project's page as a list, filtered to 4.2. */
async function release42(page: Page) {
  await ready(page);
  await page.getByTestId('sidebar-project').click();
  await page.getByTestId('view-mode-switch-list').click();
  await page.locator('[data-testid="release-row"][data-release="4.2"]').click();
  await expect(group(page, 'Still open')).toBeVisible();
}

test('a release’s readiness: its date, what is still open, moved and reopened', async ({
  page,
}) => {
  await release42(page);
  const head = page.getByTestId('epic-summary');
  await expect(head).toContainText('releases');
  await expect(head).toContainText('still open');
  await expect(pill(page, 'NW-118')).toHaveText('open');

  // Move to the next release (⌥⌘V): it leaves 4.2.
  await issueRow(page, 'NW-118').click();
  await press(page, 'Mod+Alt+V');
  await expect(toast(page)).toContainText('NW-118');
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
  await undo(page, /NW-118/);
  await expect(pill(page, 'NW-118')).toHaveText('open');

  // Reopen (⇧⌥⌘O): back to work, so still open.
  await issueRow(page, 'NW-199').click();
  await press(page, 'Mod+Alt+Shift+O');
  await expect(pill(page, 'NW-199')).toHaveText('open');
});

test('a release’s notes: grouped by epic, edited here, copied', async ({
  page,
}) => {
  await release42(page);
  const notes = page.getByTestId('release-notes');
  await expect(
    notes.locator(
      '[data-testid="release-notes-group"][data-group="Order tracking"]',
    ),
  ).toBeVisible();
  await expect(noteLine(page, 'NW-118')).toContainText('still open');

  // A line edited in place, kept locally, undone.
  await noteLine(page, 'NW-118').click();
  await press(page, 'Enter');
  const field = page.locator(
    '[data-testid="release-note-edit"][data-issue-key="NW-118"]',
  );
  await field.fill('Import errors show next to their row');
  await field.press('Enter');
  await expect(noteLine(page, 'NW-118')).toContainText(
    'Import errors show next to their row',
  );
  await expect(noteLine(page, 'NW-118')).toHaveAttribute('data-edited', 'true');
  await undo(page, /NW-118/);
  await expect(noteLine(page, 'NW-118')).toContainText(
    'Price list error states',
  );

  // ⇧⌥⌘N copies them.
  await press(page, 'Mod+Alt+Shift+L');
  await expect(toast(page)).toContainText('Copied the notes for 4.2');
});
