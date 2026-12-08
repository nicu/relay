// Epics (website/guide/projects-epics-releases.mdx): an epic's overview from the sidebar, its
// head and progress over its issues, the board, and the timeline with the
// burn-up and the Gantt.

import type { Page } from '@playwright/test';
import { openEpic, press, ready } from '../helpers';
import { expect, test } from './shots';

const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

test('an epic at a glance: list, board and timeline', async ({
  page,
  shot,
}) => {
  await ready(page);

  // From the sidebar's Projects section, in one click.
  await openEpic(page, 'NW-100');
  await expect(page.getByTestId('epic-progress-label')).toContainText('%');
  await expect(page.getByTestId('issue-row').first()).toBeVisible();
  await toastsGone(page);
  await shot('epics/overview');

  // The head: title, summary, status, lead, target, progress by status.
  await shot('epics/head', page.getByTestId('epic-page-top'));

  // The board: a column per status of the epic's project; the right panel
  // closed (⌥⌘\) so every column shows.
  await press(page, 'Mod+I');
  await press(page, 'Mod+Alt+B');
  await expect(page.getByTestId('issue-card').first()).toBeVisible();
  await toastsGone(page);
  await shot('epics/board');

  // The timeline: the burn-up, then a bar per issue.
  await press(page, 'Mod+Alt+T');
  await expect(page.getByTestId('epic-burnup')).toBeVisible();
  await expect(page.getByTestId('timeline-row').first()).toBeVisible();
  await toastsGone(page);
  await shot('epics/timeline');
  await shot('epics/burnup', page.getByTestId('epic-burnup'));

  // Back to the list, the right panel open, for whoever opens it next.
  await press(page, 'Mod+Alt+L');
  await press(page, 'Mod+I');
  await expect(page.getByTestId('issue-row').first()).toBeVisible();
});
