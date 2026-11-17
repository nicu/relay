import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  inboxRow,
  issueRow,
  press,
  ready,
  show,
  syncKnowledge,
  toast,
  undo,
} from '../helpers';

// Release readiness on the demo (src/main/demo/knowledge.ts): Northwind's
// 4.2 against its candidate tag v4.2.0-rc1, after product knowledge has
// read the repository. NW-199 is Done but its commits sit on an unmerged
// branch; NW-210's merged branch is in the tag though it's in 4.3, as are
// the fixes of NW-215 (in 4.1), NW-221 and NW-250 (no release): the Bugs
// and possible regression demos' commits, made before the tag.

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

/** The project's page as a list, filtered to 4.2, once git has been read. */
async function release42(page: Page) {
  await ready(page);
  // Product knowledge reads the demo repository .
  await syncKnowledge(page);
  await page.getByTestId('sidebar-project').click();
  await page.getByTestId('view-mode-switch-list').click();
  await page.locator('[data-testid="release-row"][data-release="4.2"]').click();
  await expect(group(page, 'Done in Jira, not in the tag')).toBeVisible({
    timeout: 60_000,
  });
}

test('a release’s readiness: still open, done but not in its tag, in its tag but not in it', async ({
  page,
}) => {
  await release42(page);
  await expect(page.getByTestId('epic-summary')).toContainText(
    'tag v4.2.0-rc1 in northwind',
  );
  await expect(group(page, 'Still open')).toBeVisible();
  await expect(pill(page, 'NW-118')).toHaveText('open');
  // Done in Jira, its commits on a branch never merged.
  await expect(pill(page, 'NW-199')).toHaveText('not merged');
  // In the candidate tag, though its release is 4.3.
  await expect(group(page, 'In the tag, not in the release')).toBeVisible();
  await expect(pill(page, 'NW-210')).toHaveText('in 4.3');

  // Add to this release (⇧⌥⌘V): in the tag and in 4.2 now, still open.
  await issueRow(page, 'NW-210').click();
  await press(page, 'Mod+Alt+Shift+V');
  await expect(pill(page, 'NW-210')).toHaveText('open');
  // The tag still holds the fixes of NW-215, NW-221 (the Bugs demo) and
  // NW-250 (the possible regression's), not NW-210's any more.
  await expect(
    group(page, 'In the tag, not in the release').getByTestId(
      'group-header-count',
    ),
  ).toHaveText('3');
  await undo(page, /NW-210/);
  await expect(pill(page, 'NW-210')).toHaveText('in 4.3');

  // Move to the next release (⌥⌘V): it leaves 4.2, but its commit is in
  // the candidate tag, so it now ships without being listed.
  await issueRow(page, 'NW-118').click();
  await press(page, 'Mod+Alt+V');
  await expect(toast(page)).toContainText('NW-118');
  await expect(pill(page, 'NW-118')).toHaveText('in 4.3');
  await undo(page, /NW-118/);
  await expect(pill(page, 'NW-118')).toHaveText('open');

  // Reopen (⇧⌥⌘R): back to work, so still open.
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
  await expect(noteLine(page, 'NW-199')).toContainText('not in tag');
  await expect(noteLine(page, 'NW-210')).toContainText('not in release');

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

test('Merged, not moved reaches Inbox only through its rule', async ({
  page,
}) => {
  await release42(page);
  // NW-118's feature branch is merged: main gained a commit naming it after
  // the branch began (a squash), yet it's still In Progress.
  const merged = (key: string) =>
    inboxRow(page, key).filter({ hasText: 'Merged, not moved' });
  await show(page, 'inbox');
  await expect(merged('NW-118')).toHaveCount(0);

  await show(page, 'rules');
  // Low in the list, below the fold: brought into view, then turned on.
  const row = page.locator(
    '[data-testid="rule-row"][data-rule-name="Merged, not moved"]',
  );
  await row.scrollIntoViewIfNeeded();
  await row.getByTestId('rule-row-enabled').click();
  await expect(row.getByTestId('rule-row-enabled')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await show(page, 'inbox');
  await expect(merged('NW-118')).toBeVisible();
});
