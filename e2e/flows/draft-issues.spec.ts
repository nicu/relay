import type { Page } from '@playwright/test';
import { API, expect, test } from '../fake-jira';
import { issueRow, ready, show, toast, waiting } from '../helpers';

// Publishing a draft from its own page: it waits for Jira, then opens the
// issue Jira made, its comment and file after it; refused, it stays the
// draft, on its page, with Jira's reason.

const drafts = (page: Page) =>
  page.getByTestId('group-header').filter({ hasText: 'Drafts' });

/** A draft from My work's New issue, its page open. */
async function draftWithCommentAndFile(page: Page, summary: string) {
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill(summary);
  await page.getByTestId('new-issue-draft').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');

  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('Check how long we keep old prices');
  await page.getByTestId('issue-composer-comment').click();
  await expect(page.getByTestId('comment-body')).toContainText('old prices');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('issue-page-header-attach').click();
  await (
    await chooser
  ).setFiles({
    name: 'price-history.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Keep: 12 months.\n'),
  });
  await expect(
    page
      .getByTestId('issue-attachment')
      .filter({ hasText: 'price-history.txt' }),
  ).toBeVisible();
}

test('publishing a draft opens the issue Jira made, its comment and file after it', async ({
  page,
  jira,
}) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await draftWithCommentAndFile(page, 'Price history for each product');

  await page.getByTestId('draft-publish').click();

  // The fake Jira keys it after the project's last issue.
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(made);
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Price history for each product',
  );
  const created = await jira.request({ method: 'POST', path: `${API}/issue` });
  expect(created.body).toMatchObject({
    fields: { summary: 'Price history for each product' },
  });
  const posted = await jira.request({
    method: 'POST',
    path: `${API}/issue/${made}/comment`,
  });
  expect(JSON.stringify(posted.body)).toContain(
    'Check how long we keep old prices',
  );
  await jira.request({
    method: 'POST',
    path: `${API}/issue/${made}/attachments`,
  });
  await expect(waiting(page)).toHaveCount(0, { timeout: 20_000 });
  expect(
    jira.state.issues.get(made)?.attachments.map((file) => file.filename),
  ).toEqual(['price-history.txt']);

  await show(page, 'myWork');
  await expect(drafts(page)).toHaveCount(0);
  await expect(issueRow(page, made)).toBeVisible();
});

test('a draft Jira refuses stays the draft, on its page, with Jira’s reason', async ({
  page,
  jira,
}) => {
  await ready(page);
  await draftWithCommentAndFile(page, 'Price history for each product');
  jira.failNext({ method: 'POST', path: `${API}/issue` }, 400, [], {
    summary: 'Summaries need a product code.',
  });

  await page.getByTestId('draft-publish').click();

  await expect(toast(page)).toContainText(
    'Couldn’t publish D-1: Summaries need a product code.',
  );
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');
  await expect(page.getByTestId('draft-publish')).toBeVisible();
  await expect(page.getByTestId('comment-body')).toContainText('old prices');
  // Nothing waits for Jira, and nothing of it went.
  await expect(waiting(page)).toHaveCount(0);
  expect(jira.received({ method: 'POST', path: /\/comment$/ })).toEqual([]);
  expect(jira.received({ method: 'POST', path: /\/attachments$/ })).toEqual([]);

  await show(page, 'myWork');
  await expect(drafts(page).getByTestId('group-header-count')).toHaveText('1');
  await expect(issueRow(page, 'D-1')).toBeVisible();
});

test('a draft peeked on My work publishes from its header', async ({
  page,
  jira,
}) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Price history export');
  await page.getByTestId('new-issue-draft').click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('D-1');
  await show(page, 'myWork');

  await issueRow(page, 'D-1').click();
  await page.keyboard.press('Space');
  await page
    .getByTestId('inbox-detail-header')
    .getByTestId('draft-publish')
    .click();

  const created = await jira.request({ method: 'POST', path: `${API}/issue` });
  expect(created.body).toMatchObject({
    fields: { summary: 'Price history export' },
  });
  await expect(drafts(page)).toHaveCount(0);
  await expect(issueRow(page, made)).toBeVisible();
});
