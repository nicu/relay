import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  boardColumn,
  group,
  issueCard,
  issueRow,
  press,
  ready,
  show,
  undo,
} from '../helpers';

// The Releases page on the demo (src/main/demo/seed.ts): Northwind shipped
// 4.1 five days ago (NW-124, NW-215), 4.2 is current across Northwind and
// Shipping (v4.2.0: SHIP-31, SHIP-34), 4.3 is next (NW-210).

async function releases(page: Page) {
  await ready(page);
  await show(page, 'releases');
  await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
}

test('Releases: what shipped, what is current and next, and which issues make each cut', async ({
  page,
}) => {
  await releases(page);
  // The rail names them, a section per role, each with its mark.
  const lane = (role: string, name: string) =>
    page
      .locator(`[data-testid="release-lanes"][data-role="${role}"]`)
      .locator(`[data-testid="release-lane-row"][data-release="${name}"]`);
  await expect(lane('Shipped', '4.1')).toBeVisible();
  await expect(lane('Current', '4.2')).toBeVisible();
  await expect(lane('Next', '4.3')).toBeVisible();

  // A group per release, in date order, each saying what it is.
  const titles = page.getByTestId('group-header-title');
  await expect(titles).toHaveText(['4.1', '4.2', '4.3']);
  await expect(
    group(page, '4.1').getByTestId('group-header-detail'),
  ).toContainText('Shipped');
  await expect(
    group(page, '4.2').getByTestId('group-header-detail'),
  ).toContainText(/Current · .* left · \d+\/\d+ done/);
  await expect(
    group(page, '4.3').getByTestId('group-header-detail'),
  ).toContainText('Next');
  // Folded at first; each opens on a click, and stays open.
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
  for (const title of ['4.1', '4.2', '4.3'])
    await group(page, title).getByTestId('group-header-title').click();
  for (const key of ['NW-124', 'NW-215', 'NW-118', 'SHIP-34', 'NW-210'])
    await expect(issueRow(page, key)).toBeVisible();

  // Space peeks at an issue over the rail, as on every list, under the way
  // back to Releases; Esc goes back to the rail.
  await issueRow(page, 'SHIP-34').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('peek-crumb-page')).toHaveText('Releases');
  await expect(page.getByTestId('peek-crumb-key')).toHaveText('SHIP-34');
  await expect(page.getByTestId('issue-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lane('Current', '4.2')).toBeVisible();

  // A release's ↗ opens its page.
  await group(page, '4.3').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.3');

  // So does its row in the rail; ⌘-click, in a new tab.
  await show(page, 'releases');
  await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
  const tabs = await page.getByTestId('strip-tab').count();
  await lane('Next', '4.3').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.getByTestId('strip-tab')).toHaveCount(tabs + 1);
  await expect(page.getByTestId('epic-title')).toHaveText('4.3');
});

test('Releases board: a column per release, a card moved to the next one, undone', async ({
  page,
}) => {
  await releases(page);
  await press(page, 'Mod+Alt+B');
  await expect(page.getByTestId('board-column-title')).toHaveText([
    '4.1',
    '4.2',
    '4.3',
  ]);
  // Their long details give way, not their names.
  for (const title of await page.getByTestId('board-column-title').all())
    await expect(title).toBeVisible();
  const current = boardColumn(page, '4.2');
  const next = boardColumn(page, '4.3');
  await expect(current.getByTestId('group-header-detail')).toContainText(
    'Current',
  );

  // ⇧→ moves NW-118 from 4.2 to 4.3: its fix version changes.
  await issueCard(page, 'NW-118').click();
  await press(page, 'Shift+ArrowRight');
  const card = '[data-testid="issue-card"][data-issue-key="NW-118"]';
  await expect(next.locator(card)).toBeVisible();
  await expect(current.locator(card)).toHaveCount(0);
  await undo(page, /NW-118/);
  await expect(current.locator(card)).toBeVisible();
});

test('Releases Timeline: each release a bar to its day, its issues under it', async ({
  page,
}) => {
  await releases(page);
  await press(page, 'Mod+Alt+T');
  await expect(page.getByTestId('epic-timeline')).toBeVisible();
  // A bar per release, in its role's colour, its day marked.
  await expect(page.getByTestId('release-timeline-bar')).toHaveCount(3);
  await expect(page.getByTestId('release-timeline-day')).toHaveCount(3);
  // Folded as in the list; opened, its issues each have a bar.
  await group(page, '4.2').getByTestId('group-header-title').click();
  await expect(
    page.locator('[data-testid="timeline-row"][data-issue-key="NW-118"]'),
  ).toBeVisible();
  await expect(
    page
      .locator('[data-testid="timeline-row"][data-issue-key="NW-118"]')
      .getByTestId('timeline-row-bar'),
  ).toBeVisible();
});

test('Releases Calendar: only releases, each on its day, a click opens it in a tab', async ({
  page,
}) => {
  await releases(page);
  await page.getByTestId('view-mode-switch-calendar').click();
  await expect(page.getByTestId('issue-calendar')).toBeVisible();
  // No issues to peek at, but the releases' rail, its toggle hiding it.
  await expect(page.getByTestId('release-lane-row').first()).toBeVisible();
  await page
    .getByTestId('window-frame-main')
    .getByTestId('panel-toggle-right')
    .click();
  await expect(page.getByTestId('window-frame-inspector')).not.toBeVisible();
  // 4.2 ships in ten days (the demo): this month, or the next.
  const chip = page.locator(
    '[data-testid="release-chip"][data-release="4.2"][data-role="current"]',
  );
  // The header steps it as the Timesheet's: Today ‹ ›, Week | Month (no
  // day on its own: it has no issues to list).
  await expect(page.getByTestId('week-header-range')).toBeVisible();
  if ((await chip.count()) === 0)
    await page.getByTestId('week-header-next').click();
  await expect(chip).toBeVisible();
  const month = await page.getByTestId('issues-view-day').textContent();
  // Releases only: no issue on any day.
  await expect(page.getByTestId('worklog-block')).toHaveCount(0);
  // A release's chip opens its page in a new tab.
  const tabs = await page.getByTestId('strip-tab').count();
  await chip.click();
  await expect(page.getByTestId('strip-tab')).toHaveCount(tabs + 1);
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  // The Releases tab kept its month.
  await page.getByTestId('strip-tab').filter({ hasText: 'Releases' }).click();
  await expect(page.getByTestId('issues-view-day')).toHaveText(month!);
});

test('Releases Calendar filter: releases by standing, the grid always there', async ({
  page,
}) => {
  await releases(page);
  await page.getByTestId('view-mode-switch-calendar').click();
  const count = page.getByTestId('issue-filter-bar-count');
  await expect(count).toHaveText(/^\d+ releases?$/);

  await page.getByTestId('issue-filter-bar-add').click();
  await expect(page.getByTestId('menu-item-priority')).toHaveCount(0);
  await page.getByTestId('menu-item-release').hover();
  // The demo's releases are none of them late: none shows, the grid stays.
  await page.getByTestId('menu-item-late').click();
  await expect(count).toHaveText(/^0 of \d+ releases?$/);
  await expect(page.getByTestId('issue-calendar')).toBeVisible();
  await expect(page.getByTestId('release-chip')).toHaveCount(0);

  await page.getByTestId('issue-filter-bar-clear').click();
  await expect(count).toHaveText(/^\d+ releases?$/);
});
