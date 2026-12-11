import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  group,
  issueRow,
  openIssue,
  palette,
  pick,
  press,
  ready,
  run,
  show,
  toast,
  undo,
} from '../helpers';

// A release's page on the demo (src/main/demo/seed.ts), across projects:
// Northwind's 4.2, due in ten days, and Shipping's v4.2.0, two days later,
// from Jira alone. NW-118 and SHIP-34 are still open; NW-199 and SHIP-31
// are done. Northwind has a next release (4.3); Shipping has none.

const pill = (page: Page, key: string) =>
  issueRow(page, key).getByTestId('issue-row-tag');
const noteLine = (page: Page, key: string) =>
  page.locator(`[data-testid="release-note-line"][data-issue-key="${key}"]`);
const projectPill = (page: Page) =>
  page.locator(
    '[data-testid="issue-filter-bar-pill"][data-filter-id="project"]',
  );

/** Release 4.2's page, from its group on Releases. */
async function release42(page: Page) {
  await ready(page);
  await show(page, 'releases');
  await group(page, '4.2').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await expect(group(page, 'Still open')).toBeVisible();
}

test('a release across projects: its dates, what is still open, moved and reopened', async ({
  page,
}) => {
  await release42(page);
  const head = page.getByTestId('epic-summary');
  await expect(head).toContainText('2 projects');
  await expect(head).toContainText('still open');
  await expect(pill(page, 'NW-118')).toHaveText('open');
  await expect(pill(page, 'SHIP-34')).toHaveText('open');

  // Move to the next release (⌥⌘V): NW-118 to Northwind's 4.3, leaving 4.2.
  await issueRow(page, 'NW-118').click();
  await press(page, 'Mod+Alt+V');
  await expect(toast(page)).toContainText('NW-118');
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
  await undo(page, /NW-118/);
  await expect(pill(page, 'NW-118')).toHaveText('open');

  // Shipping has no release after it: SHIP-34 stays, and says why.
  await issueRow(page, 'SHIP-34').click();
  await press(page, 'Mod+Alt+V');
  await expect(toast(page)).toContainText('No release after 4.2');
  await expect(pill(page, 'SHIP-34')).toHaveText('open');

  // Reopen (⇧⌥⌘O): back to work, so still open.
  await issueRow(page, 'NW-199').click();
  await press(page, 'Mod+Alt+Shift+O');
  await expect(pill(page, 'NW-199')).toHaveText('open');
});

test('a release’s Project pill narrows the page, its Notes edit across projects', async ({
  page,
}) => {
  await release42(page);
  // The Project pill is always there; a pick shows only that project's.
  await expect(projectPill(page)).toHaveText(/Project: any/);
  await projectPill(page).click();
  await pick(page, 'shipping');
  await expect(projectPill(page)).toHaveText(/Project: Shipping/);
  await expect(issueRow(page, 'SHIP-34')).toBeVisible();
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
  await projectPill(page).click();
  await pick(page, 'any');
  await expect(issueRow(page, 'NW-118')).toBeVisible();

  // Notes, from the toolbar: grouped by project and epic, edited there,
  // undone.
  await page.getByTestId('button-releases-show-notes').click();
  const notes = page
    .getByTestId('release-notes-popover')
    .getByTestId('release-notes');
  await expect(
    notes.locator(
      '[data-testid="release-notes-group"][data-group="SHIP · Other changes"]',
    ),
  ).toBeVisible();
  await expect(noteLine(page, 'SHIP-34')).toContainText('still open');
  await noteLine(page, 'SHIP-34').click();
  await press(page, 'Enter');
  const field = page.locator(
    '[data-testid="release-note-edit"][data-issue-key="SHIP-34"]',
  );
  await field.fill('Orders ship from two warehouses');
  await field.press('Enter');
  await expect(noteLine(page, 'SHIP-34')).toHaveAttribute(
    'data-edited',
    'true',
  );
  await undo(page, /SHIP-34/);
  await expect(noteLine(page, 'SHIP-34')).toContainText(
    'Split shipments across warehouses',
  );

  // ⇧⌥⌘L copies them.
  await press(page, 'Mod+Alt+Shift+L');
  await expect(toast(page)).toContainText('Copied the notes for 4.2');
});

test('an issue’s Fix version opens its release; the value still picks versions', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const field = page
    .getByTestId('issue-rail')
    .getByTestId('issue-fix-versions');
  await field.getByTestId('issue-fix-versions-value').click();
  await expect(page.getByTestId('menu-item-4-3')).toBeVisible();
  await page.keyboard.press('Escape');
  await field
    .locator('[data-testid="issue-fix-versions-open"][data-value="4.2"]')
    .click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await expect(issueRow(page, 'SHIP-34')).toBeVisible();
});

test('⌘K goes to an upcoming release', async ({ page }) => {
  await ready(page);
  await palette(page, 'Go to Release 4.2');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await expect(issueRow(page, 'SHIP-34')).toBeVisible();
});

test('a release’s Timeline: a row per epic holding its issues, each folding out those, and No epic', async ({
  page,
}) => {
  await release42(page);
  await page.getByTestId('view-mode-switch-timeline').click();
  const row = (key: string) =>
    page.locator(`[data-testid="timeline-row"][data-issue-key="${key}"]`);
  // Northwind's two epics, from the release's issues alone.
  const epics = page
    .getByTestId('timeline-row')
    .filter({ has: page.getByTestId('timeline-row-count') });
  await expect(epics).toHaveCount(2);
  await expect(row('NW-100').getByTestId('timeline-row-count')).toHaveText(
    '0/3',
  );
  await expect(row('NW-200').getByTestId('timeline-row-count')).toHaveText(
    '1/2',
  );
  // A release starts open: each epic's issues under it, each with its bar.
  await expect(row('NW-118').getByTestId('timeline-row-bar')).toBeVisible();
  // Shipping's are in no epic: their own rows, so every issue has one.
  await expect(group(page, 'No epic')).toBeVisible();
  await expect(row('SHIP-34')).toBeVisible();
  await expect(row('SHIP-31')).toBeVisible();
  // The burn-up counts every issue in the release, Shipping's too.
  await expect(page.getByTestId('epic-burnup')).toBeVisible();

  // An epic's chevron folds its issues away.
  await row('NW-100').getByTestId('timeline-row-fold').click();
  await expect(row('NW-118')).toHaveCount(0);
  await row('NW-100').getByTestId('timeline-row-fold').click();
  await expect(row('NW-118')).toBeVisible();

  // A filter narrows the rows as it narrows the list: Shipping's, in no epic.
  await projectPill(page).click();
  await pick(page, 'shipping');
  await expect(epics).toHaveCount(0);
  await expect(row('SHIP-34')).toBeVisible();
  await expect(page.getByTestId('roadmap-filtered')).toHaveCount(0);
});

test('a release grouped by Readiness, moved on from the bar', async ({
  page,
}) => {
  await release42(page);
  await run(page, 'issues.setDisplay', {
    view: 'release:#4.2',
    change: { grouping: 'readiness' },
  });
  const main = page.getByTestId('window-frame-main');
  // Blocked and Not started hold nothing in 4.2: a list leaves them out.
  await expect(main.getByTestId('group-header-title')).toHaveText([
    'In review or QA',
    'In progress',
    'Done',
  ]);
  // Its groups say what Still open would: nothing is pinned over them.
  await expect(group(page, 'Still open')).toHaveCount(0);
  await expect(issueRow(page, 'NW-199')).toBeVisible();

  // Move to next release from the bar, on the selected row, undoable.
  await issueRow(page, 'NW-118').click();
  await page.getByTestId('button-releases-move-to-next-selected').click();
  await expect(toast(page)).toContainText('NW-118');
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
  await undo(page, /NW-118/);
  await expect(issueRow(page, 'NW-118')).toBeVisible();

  // Grouped by status again: Still open pinned again.
  await run(page, 'issues.setDisplay', {
    view: 'release:#4.2',
    change: { grouping: 'status' },
  });
  await expect(group(page, 'Still open')).toBeVisible();
});
