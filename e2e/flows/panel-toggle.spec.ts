import type { Page } from '@playwright/test';
import { expect, relaunch, test } from '../app';
import {
  group,
  issueRow,
  openIssue,
  palette,
  press,
  putOn,
  ready,
  run,
  show,
  stripTab,
} from '../helpers';

// The window's right side has one rule (docs/ui-structure.md › Page
// layouts): a peek while one is open, else what the page's layout gives it
// (a split page's selected item, an issue's Details), else closed. Never a
// switch, and a page's own details never share it with a peek.

const panel = (page: Page) => page.getByTestId('window-frame-inspector');
/** ⌘K's row for the toggle (not "Look up … in Jira"). */
const toggleRow = (page: Page) =>
  page.locator(
    '[data-testid="palette-item"][data-item-id="palette:view.toggleSidePanel"]',
  );

/** The toggle on the page's own header, not the title bar's. */
const toggle = (page: Page) =>
  page.getByTestId('window-frame-main').getByTestId('panel-toggle-right');

test('a split page’s item hides and shows with its toggle and ⌘I, per page', async ({
  page,
}) => {
  await ready(page);
  // Inbox's right side is its item, shown until hidden.
  await expect(panel(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  // Triage keeps its own: still shown there.
  await show(page, 'triage');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await show(page, 'inbox');
  await expect(panel(page)).toHaveCount(0);
  await press(page, 'Mod+I');
  await expect(panel(page)).toBeVisible();
});

test('Space on a Triage row shows it beside the list, never its page', async ({
  page,
}) => {
  await ready(page);
  await putOn(page, 'triage', ['NW-310', 'NW-312']);
  await show(page, 'triage');
  await issueRow(page, 'NW-310').click();
  // Hidden, Space shows the side panel again, on the row under the cursor.
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await issueRow(page, 'NW-312').click();
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-312');
  // Still Triage: the list beside it, no issue page opened.
  await expect(issueRow(page, 'NW-310')).toBeVisible();
});

test('the Timesheet’s time hides and shows with its toggle and ⌘I', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  // Its time, shown until hidden: a rail, not an empty panel.
  await expect(panel(page).getByTestId('time-totals').first()).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await press(page, 'Mod+I');
  await expect(panel(page).getByTestId('time-totals').first()).toBeVisible();
});

test('My work shows nothing beside it until a peek: its toggle, Space, Esc', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // A list: no right side; its header's toggle is the peek's, off.
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  // Picking a row doesn't open it.
  await issueRow(page, 'NW-118').click();
  await expect(panel(page)).toHaveCount(0);

  // Space peeks at it, beside the list, with no way back (nothing under it).
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toBeVisible();
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-118');
  await expect(page.getByTestId('peek-crumb')).toHaveCount(0);
  // Space on it again closes it.
  await page.keyboard.press('Space');
  await expect(panel(page)).toHaveCount(0);

  // Esc, with no rows ticked, closes it too.
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);

  // The header's toggle peeks at the row under the cursor, and closes it.
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-118');
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
});

test('an issue page’s rail toggles with ⌘I and its header’s toggle, through a restart', async ({
  app,
  page,
  folder,
}) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  await expect(panel(page).getByTestId('pane-header-title')).toHaveText(
    'Details',
  );
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  // Here ⌘K offers it.
  await palette(page, 'Show/hide side panel');
  await expect(toggleRow(page)).toHaveCount(1);
  await page.keyboard.press('Escape');

  // The header's toggle hides it; ⌘I shows it again, and hides it.
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await press(page, 'Mod+I');
  await expect(panel(page)).toBeVisible();
  await press(page, 'Mod+I');
  await expect(panel(page)).toHaveCount(0);

  // Another issue's page keeps it hidden: one state for every issue's.
  await openIssue(page, 'NW-118');
  await expect(panel(page)).toHaveCount(0);

  // A restart keeps it.
  await app.close();
  const { app: again, page: next } = await relaunch(folder);
  try {
    // It opens where it was left: on NW-118's page.
    await expect(next.getByTestId('issue-header-key')).toHaveText('NW-118');
    await expect(panel(next)).toHaveCount(0);
    await expect(toggle(next)).toHaveAttribute('aria-pressed', 'false');
    // Inbox's item still shows: its side has no toggle.
    await show(next, 'inbox');
    await expect(panel(next)).toBeVisible();
  } finally {
    await again.close();
  }
});

test('Releases keeps its releases beside it, a peek over them; a release’s page only a peek', async ({
  page,
}) => {
  await ready(page);
  // Releases: its rail, the releases by role, the toggle pressed.
  await show(page, 'releases');
  await expect(
    panel(page).getByTestId('release-lane-row').first(),
  ).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  // Space peeks at a row over it, under the way back; Esc goes back.
  await group(page, '4.2').getByTestId('group-header-title').click();
  await issueRow(page, 'SHIP-34').click();
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('SHIP-34');
  await expect(page.getByTestId('peek-crumb-page')).toHaveText('Releases');
  await page.keyboard.press('Escape');
  await expect(
    panel(page).getByTestId('release-lane-row').first(),
  ).toBeVisible();
  // Its toggle hides it, and shows it again.
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(
    panel(page).getByTestId('release-lane-row').first(),
  ).toBeVisible();

  // Release 4.2's page, from its group: nothing beside it but a peek.
  await group(page, '4.2').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await expect(panel(page)).toHaveCount(0);
  await issueRow(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-118');
  await expect(page.getByTestId('peek-crumb')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
});

test('a peek stays with its tab, through another tab and back', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-118');

  // A second tab, on Inbox: its own right side.
  await run(page, 'tabs.new');
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await show(page, 'inbox');
  await expect(page.getByTestId('inbox-page')).toBeVisible();

  // Back on My work's tab: the peek, on the same issue.
  await stripTab(page, /My work/).click();
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await expect(panel(page).getByTestId('issue-panel')).toContainText('NW-118');
});
