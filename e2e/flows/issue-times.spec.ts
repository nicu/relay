import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { palette, ready, show } from '../helpers';

// My work's and Standup's Timeline (docs/epic-page.md › My work's
// Timeline): the list's rows on the epic Timeline's weeks, each a bar from
// when the issue became the user's, a mark where it went into progress,
// and the words when hovered. On the demo's own events.

const timelineRow = (page: Page, key: string) =>
  page.locator(`[data-testid="timeline-row"][data-issue-key="${key}"]`);

test('My work’s Timeline says how long each issue has been yours and in progress', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  const listed = await page.getByTestId('issue-row').count();

  await page.getByTestId('view-mode-switch-timeline').click();
  await expect(page.getByTestId('epic-timeline-gantt')).toBeVisible();
  // The list's rows, each once.
  await expect(page.getByTestId('timeline-row')).toHaveCount(listed);

  // Assigned to you by a teammate a day or so ago, not started.
  const assigned = timelineRow(page, 'NW-209');
  await expect(assigned.getByTestId('timeline-row-bar')).toHaveAttribute(
    'title',
    /^Assigned (today|yesterday) · not started$/,
  );
  await expect(assigned.getByTestId('timeline-row-note')).toHaveAttribute(
    'title',
    /^Assigned /,
  );
  await expect(assigned.getByTestId('timeline-row-mark')).toHaveCount(0);

  // Yours from its creation, moved into progress since: a mark where.
  const started = timelineRow(page, 'NW-118');
  await expect(started.getByTestId('timeline-row-mark')).toHaveCount(1);
  await expect(started.getByTestId('timeline-row-bar')).toHaveAttribute(
    'title',
    /^Yours since created \d+ days ago · in progress (for \d+ days?|since today)$/,
  );

  // The choice is kept, and the list is a click away.
  await page.getByTestId('view-mode-switch-list').click();
  await expect(page.getByTestId('timeline-row')).toHaveCount(0);
  await expect(page.getByTestId('issue-row')).toHaveCount(listed);
});

test('Standup’s Timeline draws its issues, grouped by its sections', async ({
  page,
}) => {
  await ready(page);
  await palette(page, 'Show Standup');
  await page.keyboard.press('Enter');
  const list = page.getByTestId('list-issues');
  await expect(list.getByTestId('group-header-title')).toHaveText([
    /\S/,
    'Today',
    'Blockers',
  ]);
  const listed = await list.getByTestId('issue-row').count();

  await page.getByTestId('view-mode-switch-timeline').click();
  await expect(page.getByTestId('timeline-row')).toHaveCount(listed);
  // The page's own groups: Standup's rail groups its signals by issue too.
  const main = page.getByTestId('window-frame-main');
  await expect(main.getByTestId('group-header-title')).toHaveText([
    /\S/,
    'Today',
    'Blockers',
  ]);
  await expect(page.getByTestId('timeline-row-bar').first()).toHaveAttribute(
    'title',
    /^(Assigned|Yours since created|Not assigned)/,
  );

  // ⌘K reaches it too, as on an epic's page.
  await page.getByTestId('view-mode-switch-list').click();
  await palette(page, 'Show as Timeline');
  await page.keyboard.press('Enter');
  // A row per issue the view counts: a background read may have brought
  // another issue since the list was counted above.
  await expect
    .poll(async () => {
      const shown = await page.getByTestId('timeline-row').count();
      const counted = Number(
        await page.getByTestId('issues-view-count').textContent(),
      );
      return shown > 0 && shown === counted;
    })
    .toBe(true);
});
