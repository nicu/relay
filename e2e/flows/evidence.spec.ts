import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  choose,
  issueRow,
  issueStatus,
  openIssue,
  palette,
  press,
  ready,
  show,
  toast,
  undo,
} from '../helpers';

// Evidence on an issue's code (docs/plans/product-knowledge.md › 10) on the
// demo (src/main/demo/knowledge.ts), once Sync (⌥⌘K) has indexed it: NW-250,
// a Suppliers bug created two days ago, changes the emails NW-247 (closed,
// Suppliers) changed and shipped in 4.1.1 eight days ago; NW-248 (closed,
// Orders) changed the shared sender too. No commit of NW-250 changed a test.

const rail = (page: Page) => page.getByTestId('issue-rail');
const row = (within: Locator, key: string) =>
  within.locator(`[data-testid="related-row"][data-issue-key="${key}"]`);

/** NW-250's page, once its evidence shows. */
async function bugPage(page: Page) {
  await ready(page);
  await press(page, 'Mod+Alt+K');
  await openIssue(page, 'NW-250');
  const regression = rail(page).getByTestId('issue-regression');
  await expect(regression).toBeVisible({ timeout: 60_000 });
  return regression;
}

test('a bug shows what it may be a regression of; Not related keeps it away until undone, Link links it', async ({
  page,
}) => {
  const regression = await bugPage(page);
  await expect(row(regression, 'NW-247')).toContainText(
    'Retry failed supplier emails',
  );
  // Why: the component, the files, the release, and how soon after.
  await expect(
    regression.getByTestId('issue-regression-evidence-text'),
  ).toHaveText(
    /^Same component \(Suppliers\) and files: NW-247 changed src\/emails\/send\.ts, src\/suppliers\/emails\.ts\. Shipped in 4\.1\.1 on \d{4}-\d{2}-\d{2}; NW-250 was created 6 days later\.$/,
  );
  // NW-248 changed the sender too, but it's Orders': no regression of it.
  await expect(row(regression, 'NW-248')).toHaveCount(0);

  await regression.getByTestId('issue-regression-dismiss').click();
  await expect(regression).toHaveCount(0);
  await undo(page, 'Mark NW-247 not related to NW-250');
  await expect(row(regression, 'NW-247')).toBeVisible();

  // The demo's site has no "is caused by": Relates, as Linked work.
  await expect(regression.getByTestId('issue-regression-link')).toHaveText(
    'Link: relates to',
  );
  await regression.getByTestId('issue-regression-link').click();
  await expect(regression).toHaveCount(0);
  await expect(
    row(rail(page).getByTestId('issue-related'), 'NW-247'),
  ).toBeVisible();
});

test('closed work its commits may affect: newest first, a retest list, a comment for QA', async ({
  page,
}) => {
  await bugPage(page);
  const closed = rail(page).getByTestId('issue-closed-work');
  await expect(closed.getByTestId('related-row')).toHaveCount(2);
  await expect(closed.getByTestId('related-row').first()).toHaveAttribute(
    'data-issue-key',
    'NW-247',
  );
  await expect(closed.getByTestId('related-row').last()).toHaveAttribute(
    'data-issue-key',
    'NW-248',
  );

  await closed.getByTestId('issue-closed-work-copy').click();
  await expect(toast(page)).toHaveText('Copied 2 issues to retest');

  await closed.getByTestId('issue-closed-work-comment').click();
  const box = page.getByTestId('editor-comment');
  await expect(box).toContainText('Please retest these closed issues');
  await expect(box).toContainText('NW-248 Order confirmation email');

  // ⌘K offers both on the issue shown.
  await palette(page, 'retest list');
  await expect(
    page
      .getByTestId('palette-item')
      .filter({ hasText: 'Copy the retest list of NW-250' }),
  ).toBeVisible();
  await press(page, 'Escape');
});

test('moving to Done when its commits changed no test asks first; Move anyway moves it', async ({
  page,
}) => {
  await bugPage(page);
  await choose(page, issueStatus(page), 'done');
  const dialog = page.getByTestId('move-issue');
  await expect(dialog.getByTestId('move-issue-no-tests')).toHaveText(
    'Its commit changed no test files (*.test.*, *.spec.*, __tests__/, e2e/, test/).',
  );
  await expect(issueStatus(page)).not.toHaveText('Done');
  await dialog.getByTestId('move-issue-submit').click();
  await expect(dialog).toHaveCount(0);
  await expect(issueStatus(page)).toHaveText('Done');
});

test('My work’s panel shows the same evidence', async ({ page }) => {
  await bugPage(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-250').click();
  const panel = page.getByTestId('issue-panel');
  await expect(
    row(panel.getByTestId('issue-regression'), 'NW-247'),
  ).toBeVisible();
  await expect(panel.getByTestId('issue-closed-work')).toBeVisible();
});
