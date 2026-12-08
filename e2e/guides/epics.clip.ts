// Priya plans a quarter (docs/plans/docs-tutorials.md › Personas): an epic
// at a glance, will it make its target, who's on it. The epic clips of
// website/guide/epics-tutorial.mdx, one test each (docs/epic-page.md). The
// demo (src/main/demo/seed.ts): Supplier portal (NW-100, Priya's, due in 24
// days, six issues, one done) and Order tracking (NW-200).

import type { Locator, Page } from '@playwright/test';
import { boardColumn, issueRow, northwind, ready, show } from '../helpers';
import { expect, test, type Clip } from './clips';

/** Toasts go by themselves; the next clip starts clean. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, { timeout: 20_000 });

const sidebarEpic = (page: Page, key: string) =>
  page.locator(`[data-testid="sidebar-epic"][data-epic-id$="${key}"]`);

/** Supplier portal's page, from the sidebar, on `layout`. */
async function supplierPortal(page: Page, layout: 'list' | 'timeline') {
  await ready(page);
  await sidebarEpic(page, 'NW-100').click();
  await expect(page.getByTestId('epic-title')).toHaveText('Supplier portal');
  await page.getByTestId(`view-mode-switch-${layout}`).click();
  if (layout === 'timeline')
    await expect(page.getByTestId('epic-burnup')).toBeVisible();
  await toastsGone(page);
}

/** Into view, then the ring around it. */
async function ring(clip: Clip, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await clip.spotlight(target);
}

// A new quarter: where does Supplier portal stand? From My work, one click.
test('an epic at a glance: head, progress, board', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await toastsGone(page);
  const top = page.getByTestId('epic-page-top');
  await clip.record('epics/overview', async () => {
    await clip.caption(
      'A new quarter starts. Where does the Supplier portal epic stand?',
    );
    await clip.spotlight(sidebarEpic(page, 'NW-100'));
    await clip.caption(
      'Every epic is listed in the sidebar, under the project it belongs to.',
      { flash: northwind(page) },
    );
    await clip.caption('Click Supplier portal to open the epic’s own page.');
    await clip.spotlight(null);
    await clip.click(sidebarEpic(page, 'NW-100'));
    await expect(page.getByTestId('epic-title')).toHaveText('Supplier portal');
    await clip.beat();
    await ring(clip, top.getByTestId('issue-assignee'));
    await clip.caption(
      'Priya leads this epic, so landing it on time is her job.',
    );
    await ring(clip, top.getByTestId('issue-due-date'));
    await clip.caption(
      'The epic’s target date is a little over three weeks away.',
    );
    await ring(clip, page.getByTestId('epic-progress'));
    await clip.caption(
      'The progress bar shows its issues by status, and one of the six is done.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'To see every issue, show the epic as a board. Press ⌥⌘B to switch.',
    );
    await clip.keys('Mod+Alt+B');
    await expect(page.getByTestId('issue-card').first()).toBeVisible();
    await clip.caption(
      'The board has a column for each status, and a card for each issue.',
    );
    await clip.beat();
    await clip.spotlight(boardColumn(page, 'In Progress'));
    await clip.caption('Two of the epic’s issues are in progress right now.', {
      flash: boardColumn(page, 'In Progress').getByTestId('board-column-count'),
    });
    await clip.spotlight(null);
    await clip.caption(
      'Five issues to go and three weeks left: worth a closer look.',
    );
  });
});

// Will Supplier portal make its date? The burn-up says, or says why not.
test('the burn-up and its honest pace', async ({ page, clip }) => {
  await supplierPortal(page, 'list');
  const legend = (key: string) =>
    page.locator(`[data-testid="epic-burnup-legend"][data-key="${key}"]`);
  await clip.record('epics/burnup', async () => {
    await clip.caption('Will the Supplier portal epic make its target date?');
    await clip.caption(
      'Switch the epic’s page to a timeline. Press ⌥⌘T to switch.',
    );
    await clip.keys('Mod+Alt+T');
    const chart = page.getByTestId('epic-burnup-chart');
    await expect(chart).toBeVisible();
    await clip.caption(
      'The timeline opens on a burn-up chart: work done, climbing toward the total.',
    );
    await clip.beat();
    await ring(clip, legend('scope'));
    await clip.caption(
      'The dashed line is the scope, every issue in the epic.',
    );
    await clip.spotlight(legend('done'));
    await clip.caption(
      'The filled line is the work done so far, week by week.',
    );
    await clip.spotlight(chart);
    await clip.caption('The red line marks the epic’s target date.');
    await clip.spotlight(null);
    await clip.point(chart);
    await clip.caption('Hover over a week to read its exact numbers.');
    await clip.beat();
    const pace = page.getByTestId('epic-burnup-pace');
    await expect(pace).toContainText('too little done lately');
    await clip.spotlight(pace);
    await clip.caption(
      'The pace says too little was done lately to promise a finish date.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Relay never invents a date. It gives one, or says why it can’t yet.',
    );
  });
});

// Done moves slowly: how much has at least reached review?
test('Burn-up line: a third line for a status you pick', async ({
  page,
  clip,
}) => {
  await supplierPortal(page, 'timeline');
  const reached = page.locator(
    '[data-testid="epic-burnup-legend"][data-key="reached"]',
  );
  await clip.record('epics/status-line', async () => {
    await clip.spotlight(page.getByTestId('epic-burnup-chart'));
    await clip.caption(
      'On the Supplier portal epic’s burn-up chart, the done line climbs slowly.',
    );
    await clip.caption('How much of the work has at least reached review?');
    await clip.spotlight(null);
    await clip.caption('Open the View menu at the top of the page.');
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.point(page.getByTestId('menu-item-burn-up-line'));
    await clip.caption(
      'Burn-up line adds a line for a status you choose. Pick In Review.',
    );
    await clip.click(page.getByTestId('menu-item-in-review'));
    await expect(reached).toBeVisible();
    await clip.beat();
    await ring(clip, page.getByTestId('epic-burnup-chart'));
    await clip.caption(
      'A third line appears: issues that reached In Review, or got past it.',
    );
    await clip.spotlight(reached);
    await clip.caption('Its entry in the legend counts them as of today.');
    await clip.spotlight(null);
    await clip.caption(
      'Work that’s nearly finished shows up before it counts as done.',
    );
  });
});

// Which of the epic's issues are due when? A bar each, close up or whole.
test('the Gantt: a bar per issue, zoom and today', async ({ page, clip }) => {
  await supplierPortal(page, 'timeline');
  const rows = page.getByTestId('timeline-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().evaluate((row) => row.scrollIntoView({ block: 'center' }));
  const due = page
    .locator('[data-testid="timeline-row"][data-issue-key="NW-118"]')
    .getByTestId('timeline-row-bar');
  await clip.record('epics/gantt', async () => {
    await clip.caption(
      'Which issues in the Supplier portal epic are due soonest?',
    );
    await clip.spotlight(page.getByTestId('epic-timeline-gantt'));
    await clip.caption(
      'Under the burn-up chart, each issue has a bar from its start to its due date.',
    );
    await clip.spotlight(null);
    await clip.caption('Press ⌥⌘= to zoom in for a closer look.');
    await clip.keys('Mod+Alt+=');
    await clip.keys('Mod+Alt+=');
    await clip.beat();
    await clip.caption('Press ⌥⌘N to scroll the timeline to today.');
    await clip.keys('Mod+Alt+N');
    await clip.beat();
    await clip.spotlight(due);
    await clip.caption('NW-118’s bar ends today, so NW-118 is due now.');
    await clip.spotlight(null);
    await clip.caption('Press ⌥⌘0 to fit the whole epic on screen again.');
    await clip.keys('Mod+Alt+0');
    await clip.beat();
    await clip.caption(
      'Every issue’s dates at once, up close or across the whole epic.',
    );
  });
});

// What is Sam doing in this epic, and what's left for me?
test('filter by person, and only mine', async ({ page, clip }) => {
  await supplierPortal(page, 'list');
  const count = page.getByTestId('issue-filter-bar-count');
  await clip.record('epics/people', async () => {
    await clip.caption('What is Sam working on in the Supplier portal epic?');
    await clip.caption(
      'Filter the epic’s issues by person. Press ⌥⌘F to choose people.',
    );
    await clip.keys('Mod+Alt+F');
    await expect(page.getByTestId('menu-item-unassigned')).toBeVisible();
    await clip.caption('Pick Sam from the list of people.', {
      flash: page.getByTestId('menu-item-sam-okafor'),
    });
    await clip.click(page.getByTestId('menu-item-sam-okafor'));
    await clip.keys('Escape');
    await expect(count).toHaveText('1 of 6 issues');
    await clip.spotlight(count);
    await clip.caption('The count says one of the epic’s six issues is Sam’s.');
    await clip.spotlight(issueRow(page, 'NW-127'));
    await clip.caption(
      'Sam’s issue is NW-127, the audit events, still in progress.',
    );
    await clip.spotlight(null);
    await clip.caption('Clear the filter to see everyone’s issues again.');
    await clip.click(page.getByTestId('issue-filter-bar-clear'));
    await expect(count).toHaveText('6 issues');
    // ⌥M is the list's key: it works while the list has focus.
    await clip.caption(
      'Click an issue in the list, then press ⌥M to show only the issues assigned to you.',
    );
    await clip.click(issueRow(page, 'NW-121'));
    await clip.keys('Alt+M');
    await expect(count).toHaveText('4 of 6 issues');
    await clip.spotlight(count);
    await clip.caption('Four of the epic’s six issues are yours.');
    await clip.spotlight(null);
    await clip.caption('Press ⌥M again to bring back everyone’s issues.');
    await clip.keys('Alt+M');
    await expect(count).toHaveText('6 issues');
    await clip.caption('Who has what, in two keys, without leaving the epic.');
  });
});
