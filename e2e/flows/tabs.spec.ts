// Tabs (docs/commands.md › Tabs): every tab a page with its own history,
// in the title bar's strip; pinned ones first and in the sidebar's Pinned;
// Recently viewed under the clock; all of it back after a restart.

import type { Page } from '@playwright/test';
import { expect, relaunch, test } from '../app';
import {
  issueRow,
  modKey,
  openEpic,
  openIssue,
  pick,
  press,
  ready,
  show,
  shownTab,
  stripTab,
  toast,
  undo,
} from '../helpers';

const back = (page: Page) => page.getByTestId('history-nav-back');
const forward = (page: Page) => page.getByTestId('history-nav-forward');

test('pages, issues, epics and a search in tabs, each with its own back and forward', async ({
  page,
}) => {
  await ready(page);
  // One tab, on Inbox, in the strip: it has no × (a window keeps a tab).
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);
  await expect(page.getByTestId('strip-tab-close')).toHaveCount(0);
  // The sidebar's rows browse it.
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);
  await expect(shownTab(page)).toContainText('NW-118');

  // ⌘T: a new tab on the Open to page (Inbox), with nothing to go back to.
  await press(page, 'Mod+T');
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
  await expect(back(page)).toBeDisabled();
  await openEpic(page, 'NW-100');
  await expect(back(page)).toBeEnabled();

  // A search in that tab: named after its query, back goes to the epic.
  await press(page, 'Mod+Shift+K');
  await page.getByTestId('search-query').fill('price');
  await page.keyboard.press('Enter');
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Search: price');
  await back(page).click();
  await expect(shownTab(page)).not.toHaveAttribute(
    'aria-label',
    'Search: price',
  );

  // A plain click on a row's key selects the row, as anywhere on it: no
  // tab, no page.
  await show(page, 'myWork');
  await issueRow(page, 'NW-121').getByTestId('issue-row-key').click();
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await expect(
    page
      .locator('[aria-selected="true"]')
      .locator('[data-testid="issue-row"][data-issue-key="NW-121"]'),
  ).toHaveCount(1);

  // ⌘-click on it: a new tab, shown.
  await issueRow(page, 'NW-121')
    .getByTestId('issue-row-key')
    .click({ modifiers: [await modKey(page)] });
  await expect(page.getByTestId('strip-tab')).toHaveCount(3);
  await expect(shownTab(page)).toContainText('NW-121');

  // The first tab still has its own history: back from NW-118 to My work.
  await stripTab(page, 'NW-118').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
  await back(page).click();
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await forward(page).click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');

  // ⇧⌘] walks the tabs in strip order.
  await press(page, 'Mod+Shift+]');
  await expect(shownTab(page)).toBeVisible();
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
});

test('pin, close, undo, Recently viewed, and a restart keeps them', async ({
  page,
  app,
  folder,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await press(page, 'Mod+T');
  await openIssue(page, 'NW-118');

  // Pinned: first in the strip, icon only.
  await press(page, 'Mod+Alt+P');
  await expect(toast(page)).toHaveText('Pinned NW-118');
  await expect(page.getByTestId('strip-tab').first()).toHaveAttribute(
    'data-pinned',
    'true',
  );

  // Closed from its menu, then back with ⌘Z.
  await stripTab(page, 'Timesheet').click({ button: 'right' });
  await pick(page, 'tabs-close');
  await expect(stripTab(page, 'Timesheet')).toHaveCount(0);
  await undo(page, 'Close Timesheet');
  await expect(stripTab(page, 'Timesheet')).toHaveCount(1);

  // Close all keeps the pinned tab, alone; Recently viewed opens a page
  // beside it (a pinned tab keeps its page).
  await press(page, 'Mod+K');
  await page.keyboard.type('Close All Tabs');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);
  await expect(shownTab(page)).toHaveAttribute('data-pinned', 'true');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
  await page.getByTestId('history-nav-recent').click();
  await expect(page.getByTestId('menu-item-timesheet')).toBeVisible();
  // Its button toggles it, as every menu button does.
  await page.getByTestId('history-nav-recent').click();
  await expect(page.getByTestId('menu-item-timesheet')).toBeHidden();
  await page.getByTestId('history-nav-recent').click();
  await expect(page.getByTestId('menu-item-timesheet')).toBeVisible();
  await pick(page, 'timesheet');
  await expect(page.getByTestId('week-header')).toBeVisible();
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Timesheet');

  // A new tab on Rules, then a restart: the tabs, their order and the one
  // shown come back.
  await press(page, 'Mod+T');
  await show(page, 'rules');
  const before = await page
    .getByTestId('strip-tab')
    .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('aria-label')));
  await app.close();
  const { app: again, page: next } = await relaunch(folder);
  try {
    await expect(next.getByTestId('strip-tab')).toHaveCount(before.length);
    expect(
      await next
        .getByTestId('strip-tab')
        .evaluateAll((tabs) =>
          tabs.map((tab) => tab.getAttribute('aria-label')),
        ),
    ).toEqual(before);
    await expect(shownTab(next)).toHaveAttribute(
      'aria-label',
      'Settings › Rules',
    );
    await expect(next.getByTestId('rules-page')).toBeVisible();
  } finally {
    await again.close();
  }
});

test('the strip scrolls once its tabs are as narrow as they go', async ({
  page,
}) => {
  await ready(page);
  for (let i = 0; i < 14; i++) await press(page, 'Mod+T');
  await expect(page.getByTestId('strip-tab')).toHaveCount(15);
  const strip = page.getByTestId('tab-strip');
  const { scrolls, shownInView } = await strip.evaluate((el) => {
    const shown = el.querySelector('[aria-selected="true"]')!;
    const box = el.getBoundingClientRect();
    const tab = shown.getBoundingClientRect();
    return {
      scrolls: el.scrollWidth > el.clientWidth,
      shownInView: tab.left >= box.left - 1 && tab.right <= box.right + 1,
    };
  });
  expect(scrolls).toBe(true);
  expect(shownInView).toBe(true);
  // The + and the window's drag space stay put after the strip.
  await expect(page.getByTestId('tab-strip-new')).toBeVisible();
});

test('⇧⌘T reopens the tab closed last, where it was', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await expect(stripTab(page, 'Timesheet')).toHaveCount(1);
  await press(page, 'Mod+W');
  await expect(stripTab(page, 'Timesheet')).toHaveCount(0);
  await press(page, 'Mod+Shift+T');
  await expect(stripTab(page, 'Timesheet')).toHaveCount(1);
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Timesheet');
});

test('a tab dragged lands where it’s dropped', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  const inbox = stripTab(page, 'Inbox');
  const timesheet = stripTab(page, 'Timesheet');
  await timesheet.dragTo(inbox, { targetPosition: { x: 4, y: 8 } });
  await expect(page.getByTestId('strip-tab').first()).toHaveAttribute(
    'aria-label',
    'Timesheet',
  );
});

test('a pinned Standup is Standup again after a restart', async ({
  page,
  app,
  folder,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await page.getByTestId('my-work-views-standup').click();
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Standup');
  await press(page, 'Mod+Alt+P');
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Standup (pinned)',
  );
  await app.close();
  const { app: again, page: next } = await relaunch(folder);
  try {
    await expect(shownTab(next)).toHaveAttribute(
      'aria-label',
      'Standup (pinned)',
    );
    await expect(next.getByTestId('my-work-views-standup')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  } finally {
    await again.close();
  }
});

test('⌘1–⌘8 show the tabs by place and ⌘9 the last, as a browser’s', async ({
  page,
}) => {
  await ready(page);
  // Three tabs: Inbox, then My work and the Timesheet each in a new one.
  await press(page, 'Mod+T');
  await show(page, 'myWork');
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await expect(page.getByTestId('strip-tab')).toHaveCount(3);

  await press(page, 'Mod+1');
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
  await press(page, 'Mod+2');
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'My work');
  await press(page, 'Mod+9');
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Timesheet');
  // No fifth tab: ⌘5 leaves the shown one.
  await press(page, 'Mod+5');
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Timesheet');
});
