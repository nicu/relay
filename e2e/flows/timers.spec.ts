import type { Page } from '@playwright/test';
import { expect, test } from '../fake-jira';
import {
  issueRow,
  openIssue,
  pick,
  ready,
  show,
  toast,
  undo,
} from '../helpers';

// Timers (docs/plans/playbooks.md › Timers): started from an issue's page or
// a row's menu, several at once; the sidebar's Timers section lists them while
// any runs, each row opening its issue, and each start and stop is an undo step.

const timerRows = (page: Page) => page.getByTestId('sidebar-timer');
const timerRow = (page: Page, key: string) =>
  page.locator(`[data-testid="sidebar-timer"][data-issue-key="${key}"]`);
const headerTimer = (page: Page) => page.getByTestId('issue-page-header-timer');

// Two of the demo's issues in My work.
const FIRST = 'NW-118';
const SECOND = 'NW-112';

test('timers run side by side in the sidebar, resume, and leave with ×', async ({
  page,
}) => {
  await ready(page);
  await expect(timerRows(page)).toHaveCount(0);
  const [first, second] = [FIRST, SECOND];

  // From the issue's page.
  await openIssue(page, first);
  await headerTimer(page).click();
  await expect(toast(page)).toContainText(`Started timer on ${first}`);
  await expect(timerRow(page, first)).toBeVisible();
  await expect(
    timerRow(page, first).getByTestId('sidebar-timer-trailing'),
  ).toHaveText(/^\d+:\d\d$/);
  await expect(headerTimer(page)).toHaveAttribute('aria-pressed', 'true');

  // From a row's menu: a second one runs beside it.
  await show(page, 'myWork');
  await issueRow(page, second).click({ button: 'right' });
  await pick(page, 'start-timer');
  await expect(timerRows(page)).toHaveCount(2);

  // Undo takes the second back.
  await undo(page, `Start timer on ${second}`);
  await expect(timerRows(page)).toHaveCount(1);

  // Stopped from the sidebar, it stays for the day; started again, it
  // resumes; × takes it off.
  await timerRow(page, first).hover();
  await timerRow(page, first).getByTestId('sidebar-timer-stop').click();
  await expect(toast(page)).toContainText(`Stopped timer on ${first}`);
  await expect(timerRow(page, first)).toHaveAttribute('data-running', 'false');
  await timerRow(page, first).hover();
  await timerRow(page, first).getByTestId('sidebar-timer-start').click();
  await expect(timerRow(page, first)).toHaveAttribute('data-running', 'true');
  await timerRow(page, first).hover();
  await timerRow(page, first).getByTestId('sidebar-timer-stop').click();
  await timerRow(page, first).hover();
  await timerRow(page, first).getByTestId('sidebar-timer-remove').click();
  await expect(timerRows(page)).toHaveCount(0);
});

test('a timer row opens its issue, and its menu switches to it', async ({
  page,
}) => {
  await ready(page);
  const [first, second] = [FIRST, SECOND];
  await page.evaluate(
    async ([a, b]) => {
      await window.relay.commands.run('timer.start', { key: a });
      await window.relay.commands.run('timer.start', { key: b });
    },
    [first, second],
  );
  await expect(timerRows(page)).toHaveCount(2);

  await timerRow(page, second).click();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(second);

  await timerRow(page, second).click({ button: 'right' });
  await pick(page, 'switch-timer-to-this');
  // The other stops, and stays for the day.
  await expect(timerRow(page, second)).toHaveAttribute('data-running', 'true');
  await expect(timerRow(page, first)).toHaveAttribute('data-running', 'false');
});
