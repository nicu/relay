import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  issueRow,
  press,
  ready,
  redo,
  show,
  sidebarStatus,
  stripTab,
  toast,
  undo,
  waiting,
} from '../helpers';

const draftRow = (page: Page) => issueRow(page, 'D-1');
const drafts = (page: Page) =>
  page.getByTestId('group-header').filter({ hasText: 'Drafts' });

async function saveDraft(page: Page, summary: string) {
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill(summary);
  await page.getByTestId('new-issue-draft').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('D-1');
}

test('a new issue stays a draft in My work until published', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await expect(drafts(page)).toHaveCount(0);

  await saveDraft(page, 'Empty price list copy');

  await expect(page.getByTestId('issue-title')).toHaveText(
    'Empty price list copy',
  );
  await expect(page.getByTestId('draft-publish')).toBeVisible();

  await show(page, 'myWork');
  await expect(drafts(page).getByTestId('group-header-count')).toHaveText('1');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty price list copy',
  );
});

test('Ctrl+N opens the form, Esc leaves nothing', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await press(page, 'Mod+N');
  await expect(page.getByTestId('new-issue')).toBeVisible();
  await expect(page.getByTestId('new-issue-summary')).toBeFocused();

  await page.getByTestId('new-issue-cancel').click();

  await expect(page.getByTestId('new-issue')).toHaveCount(0);
  await expect(drafts(page)).toHaveCount(0);
});

test('discarding a waiting new issue takes its comment, and undo brings both back', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty price list copy');
  await page.getByTestId('new-issue-create').click();
  const created = page.getByTestId('issue-title');
  await expect(created).toHaveText('Empty price list copy');

  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('Worth a look');
  await page.getByTestId('issue-composer-comment').click();
  await expect(page.getByTestId('comment-body')).toContainText('Worth a look');
  await expect(waiting(page)).toHaveText('2');

  await sidebarStatus(page).getByTestId('sync-status').click();
  const change = sidebarStatus(page)
    .getByTestId('outbox-change')
    .filter({ hasNotText: 'Worth a look' })
    .first();
  // Hovered once the list has settled over the status.
  await expect(async () => {
    await change.hover();
    await change
      .getByRole('button', { name: 'Discard' })
      .click({ timeout: 1000 });
  }).toPass();

  await expect(toast(page)).toContainText(
    'Discarded new issue “Empty price list copy” and 1 comment',
  );
  await expect(waiting(page)).toHaveCount(0);

  await undo(page, 'Empty price list copy');
  await expect(waiting(page)).toHaveText('2');
  // Showing it again opened its tab, but that is no step of its own: the
  // discard is still the one to redo.
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Empty price list copy',
  );
  await redo(page, 'Empty price list copy');
  await expect(waiting(page)).toHaveCount(0);
});

test('a draft cannot be saved without a summary', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await expect(page.getByTestId('new-issue-create')).toBeDisabled();
  await page.getByTestId('new-issue-summary').fill('Now it has one');
  await expect(page.getByTestId('new-issue-create')).toBeEnabled();
});

test('edit a draft from its page', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await saveDraft(page, 'Empty price list copy');

  await show(page, 'myWork');
  await draftRow(page).dblclick();
  await expect(page.getByTestId('issue-header-key')).toHaveText('D-1');

  await page.getByTestId('issue-title').click();
  await page.getByTestId('issue-title-input').fill('Empty stock list copy');
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Empty stock list copy',
  );

  await show(page, 'myWork');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty stock list copy',
  );
});

test('select two drafts, discard both from the menu, and undo both at once', async ({
  page,
}) => {
  await ready(page);
  for (const summary of ['Price history for each product', 'Ask design']) {
    await show(page, 'myWork');
    await page.getByTestId('issue-view-controls-new-issue').click();
    await page.getByTestId('new-issue-summary').fill(summary);
    await page.getByTestId('new-issue-draft').click();
    await expect(page.getByTestId('issue-title')).toHaveText(summary);
  }
  await show(page, 'myWork');
  // ⌘-click (Ctrl on Windows and Linux) adds a row to the selection.
  await issueRow(page, 'D-1').click();
  await issueRow(page, 'D-2').click({ modifiers: ['ControlOrMeta'] });

  // A right-click inside the selection acts on all of it.
  await issueRow(page, 'D-1').click({ button: 'right' });
  await expect(page.getByText('2 selected')).toBeVisible();
  await page
    .locator(
      '[data-testid^="menu-item-issues-discard-drafts"]:not([data-testid$="-label"])',
    )
    .click();
  await expect(drafts(page)).toHaveCount(0);
  await expect(issueRow(page, 'D-1')).toHaveCount(0);
  await expect(issueRow(page, 'D-2')).toHaveCount(0);

  // One undo step brings both back.
  await press(page, 'Mod+Z');
  await expect(issueRow(page, 'D-1')).toBeVisible();
  await expect(issueRow(page, 'D-2')).toBeVisible();
});

test('discard a draft, and undo', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await saveDraft(page, 'Empty price list copy');

  await page.getByTestId('draft-discard').click();

  await expect(toast(page)).toHaveText(
    'Discarded draft “Empty price list copy”',
  );
  await expect(page.getByTestId('issue-header-key')).toHaveCount(0);
  // Its page leaves the tabs.
  await expect(stripTab(page, 'Empty price list copy')).toHaveCount(0);
  await show(page, 'myWork');
  await expect(drafts(page)).toHaveCount(0);

  await undo(page, 'Empty price list copy');

  await show(page, 'myWork');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty price list copy',
  );
});

test('a draft peeked on My work discards from its header, a published issue offers neither', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await saveDraft(page, 'Empty price list copy');
  await show(page, 'myWork');
  const panel = page.getByTestId('issue-header');

  // Peeked (Space); the peek follows the row picked next.
  await issueRow(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await expect(panel.getByTestId('issue-header-key')).toHaveText('NW-118');
  await expect(panel.getByTestId('draft-publish')).toHaveCount(0);
  await expect(panel.getByTestId('draft-discard')).toHaveCount(0);

  await draftRow(page).click();
  await expect(panel.getByTestId('draft-publish')).toBeVisible();
  await panel.getByTestId('draft-discard').click();

  await expect(toast(page)).toHaveText(
    'Discarded draft “Empty price list copy”',
  );
  await expect(drafts(page)).toHaveCount(0);
  // Its page leaves the tabs with it.
  await expect(stripTab(page, 'Empty price list copy')).toHaveCount(0);

  await undo(page, 'Empty price list copy');
  // Undo shows its page again: wait for that before going on, or it
  // lands over My work.
  await expect(
    page.getByTestId('window-frame-main').getByTestId('issue-header-key'),
  ).toHaveText('D-1');
  await show(page, 'myWork');
  await expect(draftRow(page)).toBeVisible();
});
