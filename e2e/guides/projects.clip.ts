// Priya plans a quarter (docs/plans/docs-tutorials.md › Personas): a
// project's page and its Roadmap, the sidebar's projects pinned and
// hidden, and My work's Timeline. The project clips of
// website/guide/epics-tutorial.mdx, one test each. The demo
// (src/main/demo/seed.ts): Northwind (NW) with two epics, and Shipping
// (SHIP).

import type { Page } from '@playwright/test';
import { group, issueRow, northwind, pick, ready, show } from '../helpers';
import { expect, test } from './clips';

/** Toasts go by themselves; the next clip starts clean. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, { timeout: 20_000 });

const timelineRow = (page: Page, key: string) =>
  page.locator(`[data-testid="timeline-row"][data-issue-key="${key}"]`);

const shipping = (page: Page) =>
  page.locator('[data-testid="sidebar-project"][data-project-key="SHIP"]');

// Planning the quarter: how are Northwind's epics doing? One click from My
// work.
test('a project’s page opens on its Roadmap', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await toastsGone(page);
  await clip.record('projects/roadmap', async () => {
    await clip.caption(
      'It’s time to plan the quarter. How are the Northwind project’s epics doing?',
    );
    await clip.spotlight(northwind(page));
    await clip.caption(
      'Your Jira projects are listed in the sidebar. Click Northwind to open it.',
    );
    await clip.spotlight(null);
    await clip.click(northwind(page));
    await expect(page.getByTestId('epic-burnup')).toBeVisible();
    await clip.caption(
      'A project’s page opens on its Roadmap, a timeline of all its epics.',
    );
    await clip.beat();
    await clip.spotlight(page.getByTestId('epic-summary'));
    await clip.caption(
      'The line at the top sums up the whole project in a few numbers.',
    );
    await clip.spotlight(page.getByTestId('epic-burnup'));
    await clip.caption(
      'The burn-up chart shows the project’s work done, climbing toward its total.',
    );
    await clip.spotlight(null);
    const epic = timelineRow(page, 'NW-100');
    await epic.evaluate((row) => row.scrollIntoView({ block: 'center' }));
    const thin = group(page, 'Not enough progress');
    await expect(thin).toBeVisible();
    await clip.spotlight(thin);
    await clip.caption(
      'Below the chart, the epics are grouped by how they’re doing.',
    );
    await clip.caption(
      'Not enough progress means too little was done lately to predict a finish date.',
    );
    await clip.spotlight(epic);
    await clip.caption(
      'Each epic is drawn as a capsule. Supplier portal’s runs from its start to its target.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Unfold the Supplier portal epic to see the issues inside it.',
    );
    await clip.click(epic.getByTestId('timeline-row-fold'));
    await expect(
      timelineRow(page, 'NW-112').getByTestId('timeline-row-bar'),
    ).toBeVisible();
    await clip.caption('Each issue in the epic gets a bar of its own.', {
      flash: timelineRow(page, 'NW-112').getByTestId('timeline-row-bar'),
    });
    await clip.beat();
    await clip.caption('Every epic’s health on one page, ready for planning.');
  });
});

// Is anything in Northwind slipping through the cracks? The list says
// first.
test('a project’s list: what nobody has, what went quiet', async ({
  page,
  clip,
}) => {
  await ready(page);
  await northwind(page).click();
  await expect(page.getByTestId('epic-burnup')).toBeVisible();
  await toastsGone(page);
  await clip.record('projects/list', async () => {
    await clip.caption(
      'Is anything in the Northwind project slipping through the cracks?',
    );
    await clip.caption(
      'Switch the project’s page to a list. Press ⌥⌘L to switch.',
    );
    await clip.keys('Mod+Alt+L');
    await expect(page.getByTestId('issue-row').first()).toBeVisible();
    await clip.caption('The list shows every issue in the project, in groups.');
    await clip.beat();
    await clip.spotlight(group(page, 'Gone quiet'));
    await clip.caption(
      'The Gone quiet group comes first: issues nobody touched in 60 working days.',
    );
    await clip.spotlight(issueRow(page, 'NW-150'));
    await clip.caption(
      'NW-150, Tom’s return labels, hasn’t been touched in months.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click NW-150 and press Space to peek: open the issue beside the list.',
    );
    await clip.click(issueRow(page, 'NW-150'));
    await clip.keys('Space');
    await expect(page.getByTestId('issue-panel')).toBeVisible();
    await clip.caption(
      'Read it there and decide what happens next. Escape closes the peek.',
      { flash: page.getByTestId('issue-panel') },
    );
    await clip.beat();
    await clip.keys('Escape');
    await clip.caption(
      'Forgotten work comes up by itself, before anyone has to ask.',
    );
  });
});

// Shipping isn't Priya's to plan: out of the sidebar, one click away.
test('pin a project first, or hide it', async ({ page, clip }) => {
  await ready(page);
  await toastsGone(page);
  const hidden = page.getByTestId('sidebar-hidden-projects');
  await clip.record('projects/pin-hide', async () => {
    await clip.spotlight(shipping(page));
    await clip.caption(
      'You don’t plan the Shipping project, but it takes up room in the sidebar.',
    );
    await clip.caption('Right-click Shipping in the sidebar to see its menu.');
    await clip.spotlight(null);
    await clip.click(shipping(page), { button: 'right' });
    await clip.spotlight(page.getByTestId('menu-item-projects-pin'));
    await clip.caption(
      'Pin project would keep Shipping at the top, above the other projects.',
    );
    await clip.spotlight(page.getByTestId('menu-item-projects-hide'));
    await clip.caption(
      'Hide project tucks Shipping away instead, and that’s the one we want.',
    );
    await clip.spotlight(null);
    await clip.point(page.getByTestId('menu-item-projects-hide'));
    await pick(page, 'projects-hide');
    await expect(hidden).toContainText('1');
    await clip.beat();
    await clip.spotlight(hidden);
    await clip.caption(
      'Shipping now waits under Hidden in the sidebar, and leaves the Triage page.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'The sidebar shows only what you plan, and nothing is deleted.',
    );
  });
});

// Which of my issues have I been holding longest? My work, over time.
test('My work’s Timeline: how long each issue has been yours', async ({
  page,
  clip,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await toastsGone(page);
  await clip.record('projects/my-work-timeline', async () => {
    await clip.caption(
      'Which of your issues have you been holding the longest?',
    );
    await clip.caption(
      'My work lists the issues assigned to you. Switch it to a timeline.',
    );
    await clip.click(page.getByTestId('view-mode-switch-timeline'));
    await expect(page.getByTestId('epic-timeline-gantt')).toBeVisible();
    await clip.caption('On the timeline, each of your issues gets a bar.');
    await clip.beat();
    const row = timelineRow(page, 'NW-118');
    await clip.spotlight(row.getByTestId('timeline-row-bar'));
    await clip.caption(
      'NW-118’s bar starts on the day the issue became yours.',
    );
    await clip.spotlight(row.getByTestId('timeline-row-mark'));
    await clip.caption(
      'The tick on the bar marks when work on NW-118 started.',
    );
    await clip.spotlight(row.getByTestId('timeline-row-note'));
    await clip.caption(
      'At the bar’s end, a note says how long NW-118 has been yours.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'The longest bars are the ones to finish, or hand on to someone else.',
    );
  });
});
