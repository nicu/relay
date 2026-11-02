import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  issueRow,
  press,
  ready,
  redo,
  show,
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
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');
}

test('a new issue stays a draft in My work until published', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await expect(drafts(page)).toHaveCount(0);

  await saveDraft(page, 'Empty basket copy');

  await expect(page.getByTestId('issue-title')).toHaveText('Empty basket copy');
  await expect(page.getByTestId('issue-page-header-publish')).toBeVisible();

  await show(page, 'myWork');
  await expect(drafts(page).getByTestId('group-header-count')).toHaveText('1');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty basket copy',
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
  await page.getByTestId('new-issue-summary').fill('Empty basket copy');
  await page.getByTestId('new-issue-create').click();
  const created = page.getByTestId('issue-title');
  await expect(created).toHaveText('Empty basket copy');

  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('Worth a look');
  await page.getByTestId('issue-composer-comment').click();
  await expect(page.getByTestId('comment-body')).toContainText('Worth a look');
  await expect(waiting(page)).toHaveText('2');

  await page.getByTestId('sync-status').click();
  const change = page
    .getByTestId('outbox-change')
    .filter({ hasNotText: 'Worth a look' })
    .first();
  await change.hover();
  await change.getByRole('button', { name: 'Discard' }).click();

  await expect(toast(page)).toContainText(
    'Discarded new issue “Empty basket copy” and 1 comment',
  );
  await expect(waiting(page)).toHaveCount(0);

  await undo(page, 'Empty basket copy');
  await expect(waiting(page)).toHaveText('2');
  // Showing it again opened its tab, but that is no step of its own: the
  // discard is still the one to redo.
  await expect(page.getByTestId('issue-title')).toHaveText('Empty basket copy');
  await redo(page, 'Empty basket copy');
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
  await saveDraft(page, 'Empty basket copy');

  await show(page, 'myWork');
  await draftRow(page).dblclick();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');

  await page.getByTestId('issue-title').click();
  await page.getByTestId('issue-title-input').fill('Empty cart copy');
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-title')).toHaveText('Empty cart copy');

  await show(page, 'myWork');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty cart copy',
  );
});

test('discard a draft, and undo', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await saveDraft(page, 'Empty basket copy');

  await page.getByTestId('issue-page-header-discard').click();

  await expect(toast(page)).toHaveText('Discarded draft “Empty basket copy”');
  await expect(page.getByTestId('issue-page-header-key')).toHaveCount(0);
  await expect(page.getByTestId('sidebar-issue')).toHaveCount(0);
  await show(page, 'myWork');
  await expect(drafts(page)).toHaveCount(0);

  await undo(page, 'Empty basket copy');

  await show(page, 'myWork');
  await expect(draftRow(page).getByTestId('issue-row-title')).toHaveText(
    'Empty basket copy',
  );
});
