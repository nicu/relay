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
  show,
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
  await expect(page.getByTestId('list-page-header-count')).toHaveText('13');

  await rule(page, 'Mentioned me').click();

  await expect(editor(page)).toHaveValue('Mentioned me');
  await expect(page.getByTestId('rule-when-kind')).toContainText(
    'When something changes',
  );
  await expect(page.getByTestId('rule-action-row')).toBeVisible();
  await expect(page.getByTestId('rule-condition-row').first()).toBeVisible();
});

test('Rules opens from Inbox and the sidebar’s Automation, not a row of its own', async ({
  page,
}) => {
  await ready(page);
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="rules"]'),
  ).toHaveCount(0);
  await page.getByTestId('list-page-header-rules').click();
  await expect(rule(page, 'Mentioned me')).toBeVisible();

  // The sidebar footer's Automation: a menu of Rules, Skills and Playbooks.
  await show(page, 'myWork');
  await page.getByTestId('sidebar-automation').click();
  await expect(page.getByTestId('menu-item-nav-skills')).toBeVisible();
  await expect(page.getByTestId('menu-item-nav-playbooks')).toBeVisible();
  await page.getByTestId('menu-item-nav-rules').click();
  await expect(page.getByTestId('rules-page')).toBeVisible();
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
  await expect(page.getByTestId('list-page-header-count')).toHaveText('14');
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
  await expect(page.getByTestId('list-page-header-count')).toHaveText('13');

  await undo(page, 'New rule');

  await expect(rule(page, 'New rule')).toBeVisible();
  await expect(page.getByTestId('list-page-header-count')).toHaveText('14');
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
  await expect(page.getByTestId('rule-row')).toHaveCount(13);
  await page.getByTestId('list-page-header-filter-hide').click();
  await expect(rule(page, 'Mentioned me')).toHaveCount(0);
  await expect(rule(page, 'My own change clears the item')).toBeVisible();
  await page.getByTestId('list-page-header-filter-all').click();
  await expect(page.getByTestId('rule-row')).toHaveCount(13);
});

test('approving a rule’s move makes the move', async ({ page }) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });

  await expect(page.getByTestId('group-header-title').first()).toHaveText(
    'Asks first',
  );
  const ask = inboxRow(page, 'NW-220');
  await expect(ask.getByTestId('inbox-item-summary')).toHaveText(
    'Move to Done',
  );

  await ask.click();

  await expect(page.getByTestId('issue-reason-ask')).toHaveText('Move to Done');
  await expect(page.getByTestId('issue-reason-ask-note')).toContainText(
    'nothing happens until you approve',
  );
  await expect(issueStatus(page)).toHaveText('In Progress');
  await expect(waiting(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Approve' }).click();

  await expect(toast(page)).toHaveText('Moved NW-220 to Done');
  await expect(ask).toHaveCount(0);
  await expect(waiting(page)).toHaveText('1');

  await page.getByTestId('toast-action').click();
  await expect(toast(page)).toContainText('Undone:');
  await expect(waiting(page)).toHaveCount(0);
  await expect(ask).toBeVisible();

  await show(page, 'myWork');
  await expect(
    page.locator('[data-testid="issue-row"][data-issue-key="NW-220"]'),
  ).toBeVisible();
  // In progress holds NW-210 (release readiness's demo issue) and NW-250
  // (the possible regression's demo bug) too.
  await expect(page.getByTestId('group-header-count')).toHaveText([
    '3',
    '5',
    '1',
    '1',
  ]);
});

test('approving a rule’s comment posts the comment', async ({ page }) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'comment',
    text: 'Blocked until the stock feed survives a restart',
  });
  await inboxRow(page, 'NW-220').click();
  await expect(page.getByTestId('issue-reason-ask')).toContainText(
    'Blocked until the stock feed survives a restart',
  );
  await page.getByRole('button', { name: 'Approve' }).click();

  await expect(waiting(page)).toHaveText('1');
  await openIssue(page, 'NW-220');
  await expect(
    page
      .getByTestId('comment')
      .filter({ hasText: 'Blocked until the stock feed survives a restart' }),
  ).toBeVisible();
});

test('leaving an ask with Done changes nothing', async ({ page }) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  await inboxRow(page, 'NW-220').click();
  await expect(issueStatus(page)).toHaveText('In Progress');

  await page.getByRole('button', { name: 'Done' }).last().click();

  await expect(inboxRow(page, 'NW-220')).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);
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
