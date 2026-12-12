import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  dragBy,
  hourHeight,
  openIssue,
  pick,
  press,
  ready,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

// The seed's dates are relative to today, and today may be any weekday, so
// these read last week (always logged) and log on today (always shown).
const blocks = (page: Page) => page.getByTestId('worklog-block');

test('week and month show what was logged', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await expect(page.getByTestId('week-title')).toContainText('Week of');
  await expect(page.getByTestId('week-header-range-week')).toHaveAttribute(
    'aria-checked',
    'true',
  );

  await page.getByTestId('week-header-previous').click();

  await expect(blocks(page).first()).toBeVisible();
  await expect(page.getByTestId('day-header')).toHaveCount(5);

  await page.getByTestId('week-header-range-month').click();
  await expect(page.getByTestId('month-calendar')).toBeVisible();
  await expect(page.getByTestId('week-calendar')).toHaveCount(0);
  await expect(page.getByTestId('week-title')).toHaveText(/^\w+ \d{4}$/);
  await expect(page.getByTestId('month-chip').first()).toBeVisible();

  await page.getByTestId('week-header-range-week').click();
  await expect(page.getByTestId('week-calendar')).toBeVisible();
  await expect(page.getByTestId('month-calendar')).toHaveCount(0);

  // Its keys work from the header just clicked, not only from the calendar.
  await page.getByTestId('week-header-next').click();
  await press(page, 'Mod+Alt+M');
  await expect(page.getByTestId('month-calendar')).toBeVisible();
});

test('stepping through time and back to today', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  const title = page.getByTestId('week-title');
  const today = await title.innerText();

  await page.getByTestId('week-header-previous').click();
  await expect(title).not.toHaveText(today);
  await page.getByTestId('week-header-next').click();
  await expect(title).toHaveText(today);
  await page.getByTestId('week-header-previous').click();
  await page.getByTestId('week-header-today').click();
  await expect(title).toHaveText(today);
});

test('the side shows the week’s and the month’s time; Space peeks at a block’s issue', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  // Nothing picked: the week's time, then its month's: what's logged, its
  // bar by epic against the hours owed, the legend, where the time went.
  const side = page.getByTestId('window-frame-inspector');
  const totals = (span: string) =>
    side.locator(`[data-testid="time-totals"][data-span="${span}"]`);
  await expect(totals('range')).toBeVisible();
  const week = totals('range');
  await expect(week.getByTestId('time-totals-logged')).not.toHaveText('0h');
  await expect(week.getByTestId('time-totals-note')).toContainText(/of \d+h/);
  await expect(week.getByTestId('time-totals-bar')).toBeVisible();
  await expect(week.getByTestId('time-totals-legend-logged')).toContainText(
    'Logged',
  );
  await expect(week.getByTestId('time-totals-epic').first()).toBeVisible();
  await expect(
    totals('month').getByTestId('time-totals-workdays'),
  ).toContainText(/\d+/);

  // A block picked: still the time. Space peeks at its issue, Esc goes back.
  await blocks(page).first().click();
  await expect(totals('month')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(side.getByTestId('issue-title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(totals('month')).toBeVisible();
});

test('the month shows only its time beside it; a day’s header stays on the month', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-month').click();
  const side = page.getByTestId('window-frame-inspector');
  await expect(
    side.locator('[data-testid="time-totals"][data-span="month"]'),
  ).toBeVisible();
  await expect(
    side.locator('[data-testid="time-totals"][data-span="range"]'),
  ).toHaveCount(0);
  // A day's header no longer opens the day: the month stays.
  await page.getByTestId('month-day').getByTestId('day-header').first().click();
  await expect(page.getByTestId('month-calendar')).toBeVisible();
});

test('log time on an issue, see the block, delete it, undo', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  // None logged: no Worklogs tab, once the issue's thread is read.
  await expect(page.getByTestId('issue-tabs-comments-count')).toBeVisible();
  await expect(page.getByTestId('issue-tabs-worklogs')).toHaveCount(0);

  await page.getByTestId('issue-header-log-time').click();
  await expect(
    page.getByTestId('log-time').getByTestId('dialog-subject-key'),
  ).toHaveText('NW-118');
  await page.getByTestId('worklog-fields-duration').fill('2h 30m');
  await page.getByTestId('worklog-fields-comment').fill('Unknown-product copy');
  await page.getByTestId('log-time-submit').click();

  await expect(page.getByTestId('log-time')).toHaveCount(0);
  await expect(toast(page)).toHaveText('Logged 2h 30m on NW-118');
  await expect(page.getByTestId('issue-tabs-worklogs-count')).toHaveText('1');
  await expect(waiting(page)).toHaveText('1');

  await show(page, 'timesheet');
  const logged = blocks(page).filter({
    has: page.getByTestId('worklog-block-mark'),
  });
  await expect(logged).toHaveCount(1);
  await expect(logged).toHaveAttribute('data-issue-key', 'NW-118');
  await expect(logged.getByTestId('worklog-block-duration')).toHaveText(
    '2h 30m',
  );

  await logged.click();
  await press(page, 'Backspace');
  await expect(toast(page)).toHaveText('Deleted 2h 30m on NW-118');
  await expect(waiting(page)).toHaveCount(0);

  await expect(logged).toHaveCount(0);

  await undo(page, 'Delete 2h 30m on NW-118');
  await expect(logged).toHaveCount(1);
  await expect(waiting(page)).toHaveText('1');
});

test('a deleted block leaves the calendar at once', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  // That week's blocks are read after the switch.
  await expect(blocks(page).first()).toBeVisible();
  const count = await blocks(page).count();
  await blocks(page).first().click();
  await press(page, 'Backspace');
  await expect(toast(page)).toContainText('Deleted');
  await expect(blocks(page)).toHaveCount(count - 1);
});

test('edit a block through its dialog', async ({ page }) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  const block = blocks(page).first();
  await block.click();
  await block.dblclick();
  await expect(page.getByTestId('log-time')).toBeVisible();

  await page.getByTestId('worklog-fields-duration').fill('5h');
  await page.getByTestId('log-time-submit').click();

  await expect(page.getByTestId('log-time')).toHaveCount(0);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText('5h');
});

test('a block’s menu edits and deletes it, on the week and the month', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();

  await blocks(page).first().click({ button: 'right' });
  await pick(page, 'worklogs-edit');
  await expect(page.getByTestId('log-time')).toBeVisible();
  await page.getByTestId('log-time-cancel').click();

  // The keyboard's way to the same menu.
  await blocks(page).first().click();
  await press(page, 'Shift+F10');
  await expect(page.getByTestId('menu-item-worklogs-delete')).toBeVisible();
  await press(page, 'Escape');

  await page.getByTestId('week-header-range-month').click();
  await expect(page.getByTestId('month-calendar')).toBeVisible();
  await expect(blocks(page).first()).toBeVisible();
  const count = await blocks(page).count();
  await blocks(page).first().click({ button: 'right' });
  await pick(page, 'worklogs-delete');
  await expect(toast(page)).toContainText('Deleted');
  await expect(blocks(page)).not.toHaveCount(count);
});

test('a time that makes no sense is refused', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await page.getByTestId('issue-header-log-time').click();
  await page.getByTestId('worklog-fields-duration').fill('nonsense');
  await page.getByTestId('log-time-submit').click();
  await expect(page.getByTestId('log-time')).toBeVisible();
  await expect(page.getByTestId('issue-tabs-worklogs')).toHaveCount(0);
});

test('drag a block to another day and time, and its edge to log longer; undo each', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  const slot = page.getByTestId('week-block').first();
  await expect(slot).toBeVisible();
  const id = await slot.getAttribute('data-block-key');
  const key = await slot
    .getByTestId('worklog-block')
    .getAttribute('data-issue-key');
  const days = page.getByTestId('week-day');
  const home = await page
    .locator('[data-testid="week-day"]', {
      has: page.locator(`[data-block-key="${id}"]`),
    })
    .getAttribute('data-day');
  const index = await days.evaluateAll(
    (all, day) => all.findIndex((one) => one.getAttribute('data-day') === day),
    home,
  );
  const next = days.nth(index + 1);
  const nextDay = await next.getAttribute('data-day');
  const hour = await hourHeight(page);
  const [from, to] = [await slot.boundingBox(), await next.boundingBox()];
  if (!from || !to) throw new Error('The grid isn’t drawn.');
  const block = page.locator(
    `[data-testid="week-block"][data-block-key="${id}"]`,
  );
  const label = await block.getAttribute('aria-label');

  // Its body: a day later, an hour later.
  await dragBy(page, block, to.x - from.x, hour, 4);
  await expect(toast(page)).toHaveText(`Moved worklog on ${key}`);
  await expect(
    page.locator(
      `[data-testid="week-day"][data-day="${nextDay}"] [data-block-key="${id}"]`,
    ),
  ).toBeVisible();
  await expect(block).not.toHaveAttribute('aria-label', label ?? '');
  await expect(waiting(page)).toHaveText('1');

  // Its bottom edge: an hour longer.
  const duration = block.getByTestId('worklog-block-duration');
  const before = await duration.innerText();
  await dragBy(page, block.getByTestId('week-block-resize'), 0, hour);
  await expect(toast(page)).toHaveText(`Resized worklog on ${key}`);
  await expect(duration).not.toHaveText(before);

  await undo(page, `Resize worklog on ${key}`);
  await expect(duration).toHaveText(before);
  await undo(page, `Move worklog on ${key}`);
  await expect(
    page.locator(
      `[data-testid="week-day"][data-day="${home}"] [data-block-key="${id}"]`,
    ),
  ).toBeVisible();
  await expect(block).toHaveAttribute('aria-label', label ?? '');
});

test.describe('mid-month', () => {
  // A month with worklogs before today: on the 1st, the month shown has none.
  test.use({ env: { RELAY_DEMO_NOW: '2026-11-18T10:30' } });

  test('drag a chip to another day on the month', async ({ page }) => {
    await ready(page);
    await show(page, 'timesheet');
    await page.getByTestId('week-header-range-month').click();
    const chip = page.getByTestId('month-chip').first();
    await expect(chip).toBeVisible();
    const id = await chip.getAttribute('data-block-key');
    const cell = (day: string | null) =>
      page.locator(
        `[data-testid="month-day"][data-day="${day}"] [data-block-key="${id}"]`,
      );
    const home = await page
      .locator('[data-testid="month-day"]', {
        has: page.locator(`[data-block-key="${id}"]`),
      })
      .getAttribute('data-day');
    const from = await chip.boundingBox();
    const width = (await page.getByTestId('month-day').first().boundingBox())
      ?.width;
    if (!from || !width) throw new Error('The month isn’t drawn.');

    const moved = page.locator(
      `[data-testid="month-chip"][data-block-key="${id}"]`,
    );
    await dragBy(page, moved, width, 0);
    await expect(toast(page)).toContainText('Moved worklog on');
    await expect(cell(home)).toHaveCount(0);

    await undo(page, 'Move worklog on');
    await expect(cell(home)).toBeVisible();
  });
});

test('mark a day off from its header, then make it a working day again; undo each', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-week').click();
  // A day that isn't off: its header has no day-off name.
  const header = page
    .getByTestId('day-header')
    .filter({ hasNot: page.getByTestId('day-header-off') })
    .first();
  const label = await header.getByTestId('day-header-label').innerText();
  const day = page
    .getByTestId('day-header')
    .filter({ has: page.getByTestId('day-header-label').getByText(label) });

  await header.click({ button: 'right' });
  await pick(page, 'calendar-add-days-off');
  await expect(toast(page)).toContainText('as a day off');
  await expect(day.getByTestId('day-header-off')).toHaveText('Day off');

  // Its menu now offers the way back.
  await day.click({ button: 'right' });
  await pick(page, 'calendar-remove-days-off');
  await expect(day.getByTestId('day-header-off')).toHaveCount(0);

  await undo(page, /working day/);
  await expect(day.getByTestId('day-header-off')).toHaveText('Day off');
  await undo(page, /day off/);
  await expect(day.getByTestId('day-header-off')).toHaveCount(0);
});
