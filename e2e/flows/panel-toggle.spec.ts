import { _electron as electron, type Page } from '@playwright/test';
import { expect, mainWindow, test } from '../app';
import {
  issueRow,
  openIssue,
  palette,
  press,
  ready,
  setPreference,
  show,
} from '../helpers';

// The right panel's toggle is the page's: it ends each toolbar whose page
// has a panel that hides, and each kind of page keeps whether its panel is
// open, through a restart (docs/plans/shell-redesign.md › 2).

const panel = (page: Page) => page.getByTestId('window-frame-inspector');
/** ⌘K's row for the toggle (not "Look up … in Jira"). */
const toggleRow = (page: Page) =>
  page.locator(
    '[data-testid="palette-item"][data-item-id="palette:view.toggleInspector"]',
  );

/** The toggle on the page's own toolbar, not the title bar's. */
const toggle = (page: Page) =>
  page.getByTestId('window-frame-main').getByTestId('panel-toggle-right');

test('each page kind keeps its own right panel, through a restart', async ({
  app,
  page,
  folder,
}) => {
  await ready(page);
  // Kept open while empty, so each page's own choice shows.
  await setPreference(page, 'panelAutoHide', false);
  // Inbox's panel is its item: it has no toggle, and ⌘K doesn't offer one.
  await expect(toggle(page)).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  await palette(page, 'Toggle Right Panel');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await expect(toggleRow(page)).toHaveCount(0);
  await page.keyboard.press('Escape');

  // My work's toggle hides its panel.
  await show(page, 'myWork');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  // Here ⌘K offers it.
  await palette(page, 'Toggle Right Panel');
  await expect(toggleRow(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');

  // The Timesheet keeps its own, open.
  await show(page, 'timesheet');
  await expect(panel(page)).toBeVisible();
  // ⌥⌘\ is the same toggle.
  await press(page, 'Mod+Alt+\\');
  await expect(panel(page)).toHaveCount(0);

  // An issue's page has its own too.
  await openIssue(page, 'NW-220');
  await expect(panel(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

  // Back on My work, it stays hidden.
  await show(page, 'myWork');
  await expect(panel(page)).toHaveCount(0);

  // A restart keeps each.
  await app.close();
  const again = await electron.launch({
    args: ['.vite/build/main.cjs'],
    env: { ...process.env, RELAY_DEMO_JIRA: '', RELAY_DEMO: folder },
  });
  try {
    const next = await mainWindow(again);
    next.setDefaultTimeout(10_000);
    // It opens where it was left: on My work.
    await expect(next.getByTestId('issues-view-title')).toBeVisible();
    await expect(panel(next)).toHaveCount(0);
    await show(next, 'timesheet');
    await expect(panel(next)).toHaveCount(0);
    await show(next, 'triage');
    await expect(panel(next)).toBeVisible();
  } finally {
    await again.close();
  }
});

test('an empty right panel closes, and opens on a selection', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // Nothing picked: no panel, but the toggle still shows it.
  await expect(panel(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(page.getByTestId('empty-panel')).toBeVisible();
  await toggle(page).click();
  await expect(panel(page)).toHaveCount(0);

  // Picking an issue opens it.
  await issueRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-title')).toBeVisible();

  // A page whose panel has content of its own keeps it open.
  await show(page, 'timesheet');
  await expect(panel(page)).toBeVisible();

  // Off, the empty panel stays.
  await setPreference(page, 'panelAutoHide', false);
  await show(page, 'triage');
  await expect(page.getByTestId('empty-panel')).toBeVisible();
});
