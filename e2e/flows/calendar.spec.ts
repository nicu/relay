import type { Page } from '@playwright/test';
import { CALENDAR_LAYOUT_SHOWN } from '../../src/shared/issue-calendar';
import { expect, test } from '../app';
import {
  issueRow,
  openEpic,
  palette,
  press,
  ready,
  show,
  undo,
} from '../helpers';

// My work and a project as a calendar (docs/plans/notion-obsidian.md § 7).
// The seed makes NW-118 and NW-121 due today and NW-204 in three days, so
// today's cell always holds the first two, whatever the day.

// The layout is hidden for now (CALENDAR_LAYOUT_SHOWN): nothing offers it, so
// these wait until it's back.
test.skip(!CALENDAR_LAYOUT_SHOWN, 'The Calendar layout is hidden.');

const iso = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const today = () => iso(new Date());
const dayFrom = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return iso(date);
};

const day = (page: Page, date: string) =>
  page.locator(`[data-testid="month-day"][data-day="${date}"]`);
const chipOn = (page: Page, date: string, key: string) =>
  day(page, date).locator(
    `[data-testid="worklog-block"][data-issue-key="${key}"]`,
  );

/** A row of the calendar's period menu (Today, Next month, Week, …). */
async function fromCalendarMenu(page: Page, row: string) {
  await page.getByTestId('issue-view-controls-calendar').click();
  await page.getByTestId(`menu-item-${row}`).click();
}

async function showCalendar(page: Page) {
  await page.getByTestId('view-mode-switch-calendar').click();
  await expect(page.getByTestId('issue-calendar')).toBeVisible();
}

test('My work and a project show their issues on their due dates', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await showCalendar(page);
  await expect(chipOn(page, today(), 'NW-118')).toBeVisible();
  await expect(chipOn(page, today(), 'NW-121')).toBeVisible();

  // The week is one row of the same grid; the range is kept with the view.
  await fromCalendarMenu(page, 'week');
  await expect(page.getByTestId('month-day')).toHaveCount(7);
  await show(page, 'inbox');
  await show(page, 'myWork');
  await expect(page.getByTestId('issue-calendar')).toBeVisible();
  await expect(page.getByTestId('month-day')).toHaveCount(7);
  await fromCalendarMenu(page, 'month');

  // A project's issues are anyone's: its calendar shows them too.
  await page.getByTestId('sidebar-project').click();
  await showCalendar(page);
  await expect(chipOn(page, today(), 'NW-118')).toBeVisible();
});

test('a chip dragged to another day changes its due date, and undo puts it back', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await showCalendar(page);
  const home = today();
  const chip = chipOn(page, home, 'NW-118');
  await expect(chip).toBeVisible();

  // Tomorrow, unless today is the grid's last day.
  const target =
    (await day(page, dayFrom(1)).count()) > 0 ? dayFrom(1) : dayFrom(-1);
  const from = await chip.boundingBox();
  const to = await day(page, target).boundingBox();
  if (!from || !to) throw new Error('The calendar isn’t drawn.');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(chipOn(page, target, 'NW-118')).toBeVisible();
  await expect(chip).toHaveCount(0);

  await undo(page, 'due date of NW-118');
  await expect(chip).toBeVisible();
  await expect(chipOn(page, target, 'NW-118')).toHaveCount(0);
});

test('the keyboard moves the day, opens the issue and moves its due date', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await showCalendar(page);
  await chipOn(page, today(), 'NW-121').click();

  // ⌥→: due tomorrow, the cursor going with it; undo brings it back.
  await press(page, 'Alt+ArrowRight');
  await expect(chipOn(page, dayFrom(1), 'NW-121')).toBeVisible();
  await expect(chipOn(page, today(), 'NW-121')).toHaveCount(0);
  await undo(page, 'due date of NW-121');
  await press(page, 'Alt+T');
  await expect(chipOn(page, today(), 'NW-121')).toBeVisible();

  // ← → step a day, the cursor on the day's chip there (selected); ↵ opens it.
  await chipOn(page, today(), 'NW-121').click();
  await press(page, 'ArrowRight');
  await press(page, 'ArrowLeft');
  const cursor = day(page, today()).locator(
    '[data-testid="month-chip"][aria-selected="true"] [data-testid="worklog-block"]',
  );
  await expect(cursor).toHaveCount(1);
  const key = await cursor.getAttribute('data-issue-key');
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(key ?? '');
});

test('a day on its own lists its issues as rows', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await showCalendar(page);
  await day(page, today()).getByTestId('day-header').click();
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(issueRow(page, 'NW-121')).toBeVisible();
  await expect(issueRow(page, 'NW-204')).toHaveCount(0);
  await fromCalendarMenu(page, 'month');
  await expect(page.getByTestId('issue-calendar')).toBeVisible();
});

test('an epic’s page shows its issues and its target on the calendar', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await showCalendar(page);
  await expect(chipOn(page, today(), 'NW-118')).toBeVisible();
  // NW-204 is the other epic's: not here.
  await expect(
    page
      .getByTestId('issue-calendar')
      .locator('[data-testid="worklog-block"][data-issue-key="NW-204"]'),
  ).toHaveCount(0);

  // The seed's target is 24 days on: a month or two ahead.
  const target = dayFrom(24);
  for (
    let step = 0;
    step < 2 && (await day(page, target).count()) === 0;
    step++
  )
    await fromCalendarMenu(page, 'next-month');
  await expect(day(page, target).getByTestId('day-header-note')).toHaveText(
    'Epic target',
  );
});

test('the calendar places issues by another of their dates', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await showCalendar(page);
  // NW-221 has no due date, so it shows only once placed by when it came.
  const fresh = page
    .getByTestId('issue-calendar')
    .locator('[data-testid="worklog-block"][data-issue-key="NW-221"]');
  await expect(fresh).toHaveCount(0);
  await palette(page, 'Calendar by Created');
  await press(page, 'Enter');
  await expect(chipOn(page, today(), 'NW-221')).toBeVisible();
  // Kept with the view, and back by due date from the period's menu.
  await show(page, 'inbox');
  await show(page, 'myWork');
  await expect(chipOn(page, today(), 'NW-221')).toBeVisible();
  await page.getByTestId('issue-view-controls-calendar').click();
  await page.getByTestId('menu-item-calendar-by').click();
  await page.getByTestId('menu-item-due-date').click();
  await expect(fresh).toHaveCount(0);
});
