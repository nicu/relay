// Draft issues (website/guide/draft-issues.mdx): issues of your own, kept on
// your computer until you publish them. A plan under an epic, a note to
// yourself, a draft with a comment and a file, and publishing one to Jira.

import type { Page } from '@playwright/test';
import { issueRow, openEpic, palette, ready, show, waiting } from '../helpers';
import { expect, test } from './shots';

const drafts = (page: Page) =>
  page.getByTestId('group-header').filter({ hasText: 'Drafts' });

const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

/** The New issue form, opened from the page's New issue, titled. */
async function fillForm(page: Page, summary: string, description?: string) {
  await page.getByTestId('issue-view-controls-new-issue').click();
  const form = page.getByTestId('new-issue');
  await expect(form).toBeVisible();
  await page.getByTestId('new-issue-summary').fill(summary);
  if (description) {
    await form.getByTestId('editor-description').click();
    await page.keyboard.type(description);
  }
  return form;
}

/** Saves the form as a draft, and sees it open under its own key. */
async function saveDraft(page: Page, key: string) {
  await page.getByTestId('new-issue-draft').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(key);
}

test('drafts: a plan, a note, a comment and a file, then published', async ({
  page,
  shot,
  jira,
}) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');

  // A feature planned under its epic, before anyone sees it.
  await openEpic(page, 'NW-100');
  const form = await fillForm(
    page,
    'Price history for each product',
    'Keep every price a supplier sent for a year, and show the last three beside the current one.',
  );
  await expect(page.getByTestId('new-issue-epic')).toContainText(
    'Supplier portal',
  );
  await shot('draft-issues/new-issue', form);
  await saveDraft(page, 'D-1');

  await openEpic(page, 'NW-100');
  await fillForm(page, 'Bulk stock update from a CSV');
  await saveDraft(page, 'D-2');
  await openEpic(page, 'NW-100');
  await fillForm(page, 'Spike: pick a currency rates provider');
  await saveDraft(page, 'D-3');

  // A note to yourself, from My work.
  await show(page, 'myWork');
  await fillForm(page, 'Ask design about the empty price list copy');
  await saveDraft(page, 'D-4');

  await show(page, 'myWork');
  await expect(drafts(page).getByTestId('group-header-count')).toHaveText('4');
  await toastsGone(page);
  await shot('draft-issues/my-work');

  await openEpic(page, 'NW-100');
  await expect(issueRow(page, 'D-3')).toBeVisible();
  await toastsGone(page);
  await shot('draft-issues/epic');

  // The draft's own page: a comment and a file, both waiting for Publish.
  await show(page, 'myWork');
  await issueRow(page, 'D-1').dblclick();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type(
    'Check with purchasing how long we must keep a supplier’s old prices.',
  );
  await page.getByTestId('issue-composer-comment').click();
  await expect(page.getByTestId('comment-body')).toContainText('purchasing');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('issue-page-header-attach').click();
  await (
    await chooser
  ).setFiles({
    name: 'price-history.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      'Keep: 12 months. Show: last 3 prices, newest first.\n',
    ),
  });
  await expect(
    page
      .getByTestId('issue-attachment')
      .filter({ hasText: 'price-history.txt' }),
  ).toBeVisible();
  await toastsGone(page);
  await shot('draft-issues/draft-page');

  // Publish, from ⌘K.
  await palette(page, 'publish');
  await expect(
    page.getByTestId('palette-item').filter({ hasText: 'Publish' }).first(),
  ).toBeVisible();
  await shot('draft-issues/publish');

  // Published: in Jira under its real key, its comment and file after it.
  await page.keyboard.press('Enter');
  // Once Jira has it, its page opens: the fake Jira keys it after the
  // project's last issue.
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(made, {
    timeout: 20_000,
  });
  await show(page, 'myWork');
  await expect(issueRow(page, made)).toBeVisible();
  await expect(drafts(page).getByTestId('group-header-count')).toHaveText('3');
  await expect(waiting(page)).toHaveCount(0, {
    timeout: 20_000,
  });
  await toastsGone(page);
  await shot('draft-issues/published');
});
