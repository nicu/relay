import { expect, test } from '../app';
import {
  boardColumn,
  choose,
  inboxRow,
  issueAssignee,
  issueCard,
  issueRow,
  issueStatus,
  openEpic,
  palette,
  paletteIssue,
  press,
  ready,
  run,
  show,
  sidebarStatus,
  toast,
  undo,
  waiting,
} from '../helpers';

test('triage in Inbox, change the issue, see it in My work, undo from there', async ({
  page,
}) => {
  await ready(page);

  // Triage: read one, deal with another.
  await inboxRow(page, 'NW-215').click();
  await page.getByTestId('inbox-detail-done').click();
  await expect(inboxRow(page, 'NW-215')).toHaveCount(0);

  // Jump to the issue that needs work.
  await inboxRow(page, 'NW-118').click();
  await page.getByTestId('issue-header-key-link').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');

  // Change it.
  await choose(page, issueStatus(page), 'in-review');
  await expect(issueStatus(page)).toHaveText('In Review');

  // My work has it in its new place, marked as not in Jira yet: To Do,
  // In Progress less it, In Review with it, Done (issue.spec.ts has them
  // before: 3, 5, 1, 1).
  await show(page, 'myWork');
  await run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });
  await expect(page.getByTestId('group-header-count')).toHaveText([
    '3',
    '4',
    '2',
    '1',
  ]);
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-status-mark'),
  ).toBeVisible();

  // Undo from here goes back to where the step was made.
  await undo(page, 'Move NW-118 to In Review');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
  await expect(issueStatus(page)).toHaveText('In Progress');
  await expect(waiting(page)).toHaveCount(0);

  // And the step before it (opening the issue browsed the tab: no step),
  // back on Inbox, with its item.
  await undo(page, 'Mark NW-215 as done');
  await expect(page.getByTestId('list-page-header-heading')).toBeVisible();
  await expect(inboxRow(page, 'NW-215')).toBeVisible();
});

test('a change made on one page shows on every page that has the issue', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();
  await issueCard(page, 'NW-121').click();
  await press(page, 'Shift+ArrowRight');
  await expect(
    boardColumn(page, 'In Progress').locator(issueCard(page, 'NW-121')),
  ).toHaveCount(1);

  // My work, by status: To Do less it.
  await show(page, 'myWork');
  await run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });
  await expect(
    issueRow(page, 'NW-121').getByTestId('issue-row-status-mark'),
  ).toBeVisible();
  await expect(page.getByTestId('group-header-count').first()).toHaveText('2');

  // The search.
  await palette(page, 'NW-121');
  await expect(paletteIssue(page, 'NW-121')).toContainText('In Progress');
  await press(page, 'Escape');

  // Its page.
  await issueRow(page, 'NW-121').dblclick();
  await expect(issueStatus(page)).toHaveText('In Progress');
});

test('a morning: inbox zero, log the time, and it all stays offline', async ({
  page,
}) => {
  await ready(page);

  // Take the first thing on, and give the second away.
  await inboxRow(page, 'NW-204').click();
  // An item opens at its event, in Activity; the comment box is in Comments.
  await page.getByTestId('issue-tabs-comments').click();
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('On it');
  await page.getByTestId('issue-composer-comment').click();
  await expect(waiting(page)).toHaveText('1');

  await inboxRow(page, 'NW-209').click();
  await choose(page, issueAssignee(page), 'sam-okafor');
  await expect(issueAssignee(page)).toHaveText(/Sam Okafor/);
  await expect(waiting(page)).toHaveText('2');

  // The rest is done in one go.
  await inboxRow(page, 'NW-112').click();
  await press(page, 'Alt+Shift+U');
  await expect(
    page
      .locator('[data-testid="sidebar-nav"][data-nav-id="inbox"]')
      .getByTestId('sidebar-nav-badge'),
  ).toHaveCount(0);

  // Log it against the issue, from Ctrl+K.
  await palette(page, 'NW-204');
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-204');
  await press(page, 'Mod+Shift+L');
  await page.getByTestId('worklog-fields-duration').fill('1h');
  await page.getByTestId('log-time-submit').click();
  await expect(toast(page)).toHaveText('Logged 1h on NW-204');
  await expect(waiting(page)).toHaveText('3');

  await show(page, 'timesheet');
  await expect(
    page.locator('[data-testid="worklog-block"][data-issue-key="NW-204"]', {
      has: page.getByTestId('worklog-block-mark'),
    }),
  ).toHaveCount(1);
  await expect(sidebarStatus(page).getByTestId('sync-status')).toContainText(
    'Offline',
  );
});
