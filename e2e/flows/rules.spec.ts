import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  inboxRow,
  issueStatus,
  openIssue,
  paletteRun,
  preferences,
  press,
  ready,
  ruleAsks,
  run,
  show,
  sidebarStatus,
  toast,
  undo,
  waiting,
} from '../helpers';

const rule = (page: Page, name: string) =>
  page.locator(`[data-testid="rule-row"][data-rule-name="${name}"]`);
const editor = (page: Page) => page.getByTestId('input-rule-name');
const enabled = (row: ReturnType<typeof rule>) =>
  row.getByTestId('rule-row-enabled');

test('open a rule and read it', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');
  await expect(page.getByTestId('list-page-header-count')).toHaveText('9');

  await rule(page, 'Mentioned me').click();

  await expect(editor(page)).toHaveValue('Mentioned me');
  await expect(page.getByTestId('rule-when-kind')).toContainText(
    'When something changes',
  );
  await expect(page.getByTestId('rule-action-row')).toBeVisible();
  await expect(page.getByTestId('rule-condition-row').first()).toBeVisible();
});

test('Rules opens from Inbox, not a row of its own', async ({ page }) => {
  await ready(page);
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="rules"]'),
  ).toHaveCount(0);
  await page.getByTestId('list-page-header-rules').click();
  await expect(rule(page, 'Mentioned me')).toBeVisible();
});

test('toggle a rule, and undo', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');
  const row = rule(page, 'Mentioned me');
  await expect(enabled(row)).toHaveAttribute('aria-checked', 'true');

  await enabled(row).click();

  await expect(enabled(row)).toHaveAttribute('aria-checked', 'false');
  await expect(toast(page)).toHaveText('Turned “Mentioned me” on / off');
  // Whether what's stored is decided again is asked, and not done unasked.
  await expect(page.getByTestId('save-impact-text')).toBeVisible();

  await undo(page, 'Turn “Mentioned me” on / off');

  await expect(enabled(row)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('save-impact-text')).toHaveCount(0);
});

test('a rule turned off and applied takes its items out of Inbox', async ({
  page,
}) => {
  await ready(page);
  await expect(inboxRow(page, 'NW-118')).toBeVisible();
  await show(page, 'rules');

  await enabled(rule(page, 'Mentioned me')).click();
  await page.getByTestId('save-impact-apply').click();

  await show(page, 'inbox');
  await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
});

test('create a rule, and see it in the list', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');

  await page.getByTestId('list-page-header-new').click();

  await expect(toast(page)).toHaveText('Added “New rule”');
  await expect(page.getByTestId('list-page-header-count')).toHaveText('10');
  await expect(editor(page)).toHaveValue('New rule');

  await editor(page).fill('Comments on my work');
  await page.getByTestId('rule-condition-row-value').first().click();
  await page.getByTestId('picker-item-comment').click();
  await press(page, 'Escape');
  await page.getByTestId('editor-toolbar-save').click();

  const row = rule(page, 'Comments on my work');
  await expect(row).toBeVisible();
  await expect(row.getByTestId('rule-row-sentence')).toContainText('Comment');
  await expect(rule(page, 'New rule')).toHaveCount(0);
});

test('delete a rule, and undo', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');
  await page.getByTestId('list-page-header-new').click();
  await expect(rule(page, 'New rule')).toBeVisible();

  await page.getByTestId('editor-toolbar-lead').click();
  const confirm = page.getByTestId('confirm-accept');
  await expect(confirm.or(toast(page).getByText('Deleted'))).toBeVisible();
  if (await confirm.isVisible()) await confirm.click();

  await expect(rule(page, 'New rule')).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('9');

  await undo(page, 'New rule');

  await expect(rule(page, 'New rule')).toBeVisible();
  await expect(page.getByTestId('list-page-header-count')).toHaveText('10');
});

test('built-in rules cannot be deleted', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');
  await rule(page, 'Mentioned me').click();
  await expect(page.getByTestId('editor-toolbar-lead')).not.toHaveText(
    'Delete',
  );
});

test('the list filters by what rules do', async ({ page }) => {
  await ready(page);
  await show(page, 'rules');
  await expect(page.getByTestId('rule-row')).toHaveCount(9);
  await page.getByTestId('list-page-header-filter-hide').click();
  await expect(rule(page, 'Mentioned me')).toHaveCount(0);
  await expect(rule(page, 'My own change clears the item')).toBeVisible();
  await page.getByTestId('list-page-header-filter-all').click();
  await expect(page.getByTestId('rule-row')).toHaveCount(9);
});

// A rule's Jira action that asks first waits in the review with MCP
// requests and change sets, never Inbox (Inbox is for Jira).
const reviewStatus = (page: Page) =>
  sidebarStatus(page).getByTestId('review-status');
const askDialog = (page: Page) => page.getByTestId('rule-ask-dialog');

test('approving a rule’s move makes the move, from the review', async ({
  page,
}) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });

  // Nothing in Inbox: it waits in the review.
  await expect(inboxRow(page, 'NW-220')).toHaveCount(0);
  await expect(reviewStatus(page)).toHaveText(/1 to review/);
  // Its review opens by itself.
  await expect(page.getByTestId('rule-ask-dialog-title')).toHaveText(
    'Move to Done',
  );
  await expect(page.getByTestId('rule-ask-note')).toContainText(
    'The rule “Wants a Jira change” asks before changing Jira',
  );
  await expect(waiting(page)).toHaveCount(0);

  await page.getByTestId('rule-ask-approve').click();

  await expect(toast(page)).toHaveText('Moved NW-220 to Done');
  await expect(askDialog(page)).toHaveCount(0);
  await expect(reviewStatus(page)).toHaveCount(0);
  await expect(waiting(page)).toHaveText('1');

  await page.getByTestId('toast-action').click();
  await expect(toast(page)).toContainText('Undone:');
  await expect(waiting(page)).toHaveCount(0);
  // Back, its review opens again; closed, it waits in the count.
  await expect(askDialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reviewStatus(page)).toHaveText(/1 to review/);

  await openIssue(page, 'NW-220');
  await expect(issueStatus(page)).toHaveText('In Progress');
});

test('approving a rule’s comment posts the comment', async ({ page }) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'comment',
    text: 'Blocked until the stock feed survives a restart',
  });
  await expect(askDialog(page)).toBeVisible();
  await expect(page.getByTestId('rule-ask-row')).toContainText(
    'Blocked until the stock feed survives a restart',
  );
  await page.getByTestId('rule-ask-approve').click();

  await expect(waiting(page)).toHaveText('1');
  await openIssue(page, 'NW-220');
  await expect(
    page
      .getByTestId('comment')
      .filter({ hasText: 'Blocked until the stock feed survives a restart' }),
  ).toBeVisible();
});

test('dismissing a rule’s change writes nothing, and undo brings it back', async ({
  page,
}) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  await expect(askDialog(page)).toBeVisible();
  await page.getByTestId('rule-ask-dismiss').click();

  await expect(askDialog(page)).toHaveCount(0);
  await expect(reviewStatus(page)).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);

  await undo(page, 'Dismiss the rule’s change');
  await expect(askDialog(page)).toBeVisible();
  await expect(reviewStatus(page)).toHaveText(/1 to review/);
});

test('rules after sync turn off and on again from ⌘K', async ({ page }) => {
  await ready(page);
  expect((await preferences(page)).rulesRunAfterSync).toBe(true);

  await paletteRun(page, '>Run Rules After Sync');
  await expect
    .poll(async () => (await preferences(page)).rulesRunAfterSync)
    .toBe(false);

  await paletteRun(page, '>Run Rules After Sync');
  await expect
    .poll(async () => (await preferences(page)).rulesRunAfterSync)
    .toBe(true);
});

test('Testing instructions’ template is set where the condition is', async ({
  page,
}) => {
  await ready(page);
  await paletteRun(page, '>Testing Instructions Field');
  const dialog = page.getByTestId('testing-instructions-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('settings-select')).toBeVisible();

  await dialog
    .getByTestId('input-testing-instructions-template')
    .fill('Steps to test:');
  await dialog.getByTestId('edit-dialog-done').click();

  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => (await preferences(page)).testTemplate)
    .toBe('Steps to test:');
});

test('Re-check Inbox moves only the issues left ticked', async ({ page }) => {
  await ready(page);
  // Mentioned me off: its older mention, NW-118, would leave Inbox.
  await show(page, 'rules');
  await enabled(rule(page, 'Mentioned me')).click();
  await page.getByTestId('save-impact-dismiss').click();
  await show(page, 'inbox');
  await expect(inboxRow(page, 'NW-118')).toBeVisible();

  void run(page, 'rules.resort');
  const dialog = page.getByTestId('confirm');
  const issue = dialog.locator(
    '[data-testid="related-row"][data-issue-key="NW-118"]',
  );
  const leave = dialog.locator(
    '[data-testid="save-impact-group"][data-group="Leave"]',
  );
  const apply = page.getByTestId('confirm-accept');
  await expect(issue).toBeVisible();
  await expect(apply).toHaveText('Apply');
  // Unticked, it stays: nothing left to move.
  await issue.click();
  await expect(apply).toHaveText('Apply 0 of 1');
  await expect(apply).toBeDisabled();
  // Its group's name ticks all of it, then none.
  await leave.click();
  await expect(apply).toHaveText('Apply');
  await leave.click();
  await expect(apply).toHaveText('Apply 0 of 1');
  await issue.click();
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
});
