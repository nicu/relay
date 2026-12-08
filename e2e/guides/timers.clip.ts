// Dana's timers (docs/plans/docs-tutorials.md › Personas): she has two AI
// agents working on two issues at once, and each starts its own timer
// (Relay's start_timer tool), so each issue counts its own time. Then she
// switches and stops them herself, and turns one into a worklog on the
// Timesheet. The clips of website/guide/time-tracking/timers.mdx,
// each a small story: her need, how, what it means, the takeaway.

import type { Page } from '@playwright/test';
import { issueRow, ready, run, show } from '../helpers';
import { expect, test } from './clips';

const timerRow = (page: Page, key: string) =>
  page.locator(`[data-testid="sidebar-timer"][data-issue-key="${key}"]`);

/** The menu row of a command, as menus name them (`timers.start`). */
const menuRow = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

test('timers: start, several, switch, stop, onto the Timesheet', async ({
  page,
  clip,
}) => {
  await ready(page);
  // The app opens on Inbox: the story is on My work, her list of issues.
  await page
    .locator('[data-testid="sidebar-nav"][data-nav-id="my-work"]')
    .click();
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(issueRow(page, 'NW-112')).toBeVisible();

  /**
   * What an agent does when it picks up an issue: Relay's `start_timer`
   * tool runs this command, marked as the agent's. Started earlier in the
   * morning, as the shots' clock is held still (a timer started now would
   * show 0:00 throughout).
   */
  const agentStarts = (key: string, at: string) =>
    run(page, 'timers.start', {
      key,
      startedAt: new Date(`2026-10-28T${at}`).getTime(),
      source: 'agent',
      from: 'mcp',
    });

  await clip.record('timers/start', async () => {
    await clip.caption(
      'Dana asks two AI agents, like Claude Code, to work on two issues at once.',
    );
    await clip.caption(
      'How long does each issue take? Each agent starts a timer of its own.',
    );
    await agentStarts('NW-118', '09:00');
    await expect(timerRow(page, 'NW-118')).toBeVisible();
    await clip.spotlight(timerRow(page, 'NW-118'));
    await clip.caption(
      'The first agent picked up NW-118, the price list error states. Its timer appears in the sidebar.',
      { flash: issueRow(page, 'NW-118') },
    );
    await agentStarts('NW-112', '09:45');
    await expect(timerRow(page, 'NW-112')).toBeVisible();
    await clip.spotlight(timerRow(page, 'NW-112'));
    await clip.caption(
      'The second agent took NW-112, the price list import, and started a second timer.',
      { flash: issueRow(page, 'NW-112') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Both run side by side, so each issue only counts the time spent on it.',
      { flash: [timerRow(page, 'NW-118'), timerRow(page, 'NW-112')] },
    );
    // The second agent is done: its tool stops its own timer.
    await run(page, 'timers.stop', { key: 'NW-112' });
    await expect(timerRow(page, 'NW-112')).toHaveAttribute(
      'data-running',
      'false',
    );
    await clip.spotlight(timerRow(page, 'NW-112'));
    await clip.caption(
      'When the second agent finishes, it stops its timer. The time stays on NW-112.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'You can still start and stop timers yourself, from any issue or right here in the sidebar.',
      { flash: timerRow(page, 'NW-112') },
    );
    await clip.caption(
      'Every agent’s work is timed on its own issue, ready for Dana’s Timesheet.',
    );
  });

  // The next clip picks up with both timers running.
  await agentStarts('NW-112', '09:45');
  await expect(timerRow(page, 'NW-112')).toHaveAttribute(
    'data-running',
    'true',
  );

  await clip.record('timers/switch', async () => {
    await clip.caption(
      'Dana has two timers running in the sidebar, but she’s only on the price list import now.',
      { flash: [timerRow(page, 'NW-118'), timerRow(page, 'NW-112')] },
    );
    await clip.caption(
      'She right-clicks the import’s timer, NW-112, and picks Stop other timers.',
      { flash: timerRow(page, 'NW-112') },
    );
    await clip.click(timerRow(page, 'NW-112'), { button: 'right' });
    await clip.click(menuRow(page, 'timers-switch'));
    await expect(timerRow(page, 'NW-118')).toHaveAttribute(
      'data-running',
      'false',
    );
    await clip.spotlight(timerRow(page, 'NW-118'));
    await clip.caption(
      'The other timer, on NW-118, stops and keeps the time it already counted.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Back on NW-118 later? Its Start button picks up where the timer left off.',
    );
    await clip.point(timerRow(page, 'NW-118'));
    await clip.click(
      timerRow(page, 'NW-118').getByTestId('sidebar-timer-start'),
    );
    await expect(timerRow(page, 'NW-118')).toHaveAttribute(
      'data-running',
      'true',
    );
    await clip.beat();
    await clip.caption('Done with NW-118 for today? Its Stop button ends it.');
    await clip.point(timerRow(page, 'NW-118'));
    await clip.click(
      timerRow(page, 'NW-118').getByTestId('sidebar-timer-stop'),
    );
    await expect(timerRow(page, 'NW-118')).toHaveAttribute(
      'data-running',
      'false',
    );
    await clip.caption(
      'Switch, pause and resume, without losing a minute in between.',
    );
  });

  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  const block = page
    .locator('[data-testid="worklog-block"][data-timer]')
    .filter({ hasText: 'NW-118' })
    .first();
  await expect(block).toBeVisible();
  await clip.record('timers/timesheet', async () => {
    await clip.caption(
      'At the end of the day, Dana wants her timer’s time logged in Jira.',
    );
    await clip.spotlight(block);
    await clip.caption(
      'On the Timesheet, her calendar of hours, the NW-118 timer is a block where it ran.',
    );
    await clip.caption(
      'She selects the block and presses Space to open it in a panel beside the calendar.',
    );
    await clip.spotlight(null);
    await clip.click(block);
    await clip.keys('Space');
    const reason = page.getByTestId('issue-reason');
    await expect(reason).toContainText('Timer:');
    await clip.spotlight(reason);
    const accept = reason.locator(
      '[data-testid="issue-reason-action"][data-action="Accept"]',
    );
    await clip.caption(
      'At the top, the panel says how long the timer ran, and offers Accept.',
      { flash: accept, label: 'Accept' },
    );
    await clip.spotlight(null);
    await clip.click(
      reason.locator(
        '[data-testid="issue-reason-action"][data-action="Accept"]',
      ),
    );
    // Today's column (the demo's clock: Wed 28 Oct): the week already has a
    // worklog on NW-118, on Monday.
    await expect(
      page
        .locator(
          '[data-testid="week-day"][data-day="2026-10-28"] [data-testid="worklog-block"][data-issue-key="NW-118"]:not([data-timer])',
        )
        .first(),
    ).toBeVisible();
    await clip.caption(
      'Accepting turns the timer into a worklog, rounded up to her 15-minute step.',
    );
    await clip.caption(
      'Timed when she wanted a clock, and logged like any other day.',
    );
  });
});
