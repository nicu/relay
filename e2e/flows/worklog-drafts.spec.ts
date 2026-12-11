import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  dragBy,
  hourHeight,
  pick,
  press,
  ready,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

// Time tracking without timers: what you did becomes drafts on the
// Timesheet, each saying why, and only what you accept is logged.

// A Wednesday: the demo leaves yesterday (Tuesday) unlogged, with the
// user's activity on three issues all day (src/main/demo/seed.ts), so this
// week always has a day with several drafts, whatever day the suite runs.
test.use({ env: { RELAY_DEMO_NOW: '2026-11-18T10:30' } });

const drafts = (page: Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

async function draftsThisWeek(page: Page) {
  await show(page, 'timesheet');
  await press(page, 'Mod+Alt+G');
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  await expect(drafts(page).first()).toBeVisible();
}

test('drafts come from what you did, and say why', async ({ page }) => {
  await ready(page);
  await draftsThisWeek(page);

  // Space peeks at its issue, its card over it.
  await drafts(page).last().click();
  await page.keyboard.press('Space');
  await expect(page.getByText(/Drafted because: \d+ \w+/)).toBeVisible();
  await page.getByRole('button', { name: 'Signals' }).click();
  await expect(page.getByTestId('draft-summary-title')).toContainText('Draft');
  await expect(page.getByTestId('draft-summary-strength')).toBeVisible();
  // Nothing has gone to Jira.
  await expect(waiting(page)).toHaveCount(0);
});

test('accept a draft to log it, and undo to have the draft back', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  const count = await drafts(page).count();

  await drafts(page).last().click();
  await page.keyboard.press('Space');
  await page
    .locator('[data-testid="issue-reason-action"][data-action="Accept"]')
    .click();

  await expect(drafts(page)).toHaveCount(count - 1);
  await expect(waiting(page)).toHaveText('1');

  await press(page, 'Mod+Z');
  await expect(drafts(page)).toHaveCount(count);
  await expect(waiting(page)).toHaveCount(0);
});

test('the header has no draft buttons: the Drafts menu creates and accepts', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  // Every draft action is the Drafts menu's: nothing beside it.
  await expect(page.getByTestId('week-header-accept-drafts')).toHaveCount(0);
  await expect(page.getByTestId('week-header-create-drafts')).toHaveCount(0);
  // Accept all: the Drafts menu's row (its ⌥⇧A needs the calendar focused).
  const acceptAll = async () => {
    await page.getByTestId('week-header-drafts').click();
    await pick(page, 'timesheet-accept-all-drafts');
  };
  if ((await drafts(page).count()) > 0) {
    await acceptAll();
    await expect(drafts(page)).toHaveCount(0);
  }

  await press(page, 'Mod+Alt+G');
  await expect(drafts(page).first()).toBeVisible();
  const made = await drafts(page).count();
  await expect(page.getByTestId('week-header-accept-drafts')).toHaveCount(0);

  // Adjusting is optional: accept straight away, one undo step.
  await acceptAll();
  await expect(drafts(page)).toHaveCount(0);
  await press(page, 'Mod+Z');
  await expect(drafts(page)).toHaveCount(made);
});

test('the sidebar counts this week’s drafts, and stops when they’re gone', async ({
  page,
}) => {
  await ready(page);
  const count = page.locator(
    '[data-testid="sidebar-nav"][data-nav-id="timesheet"] [data-testid="sidebar-nav-trailing"]',
  );
  await draftsThisWeek(page);
  const shown = await drafts(page).count();
  await expect(count).toHaveText(
    `${shown} ${shown === 1 ? 'draft' : 'drafts'}`,
  );

  // Accepting one counts one fewer; undo counts it again.
  await drafts(page).last().click();
  await page.keyboard.press('Space');
  await page
    .locator('[data-testid="issue-reason-action"][data-action="Accept"]')
    .click();
  const left = shown - 1;
  if (left > 0)
    await expect(count).toHaveText(
      `${left} ${left === 1 ? 'draft' : 'drafts'}`,
    );
  else await expect(count).toHaveCount(0);
  await press(page, 'Mod+Z');
  await expect(count).toHaveText(
    `${shown} ${shown === 1 ? 'draft' : 'drafts'}`,
  );
});

test('drag a draft to an earlier time and its edge to make it longer; undo each', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  const slot = page
    .getByTestId('week-block')
    .filter({ has: drafts(page) })
    .first();
  const key = await slot
    .getByTestId('worklog-block')
    .getAttribute('data-issue-key');
  const id = await slot.getAttribute('data-block-key');
  const block = page.locator(
    `[data-testid="week-block"][data-block-key="${id}"]`,
  );
  const label = await block.getAttribute('aria-label');
  const hour = await hourHeight(page);

  await dragBy(page, block, 0, -hour, 4);
  await expect(toast(page)).toHaveText(`Moved draft on ${key}`);
  // Moved, it's pinned: its label says so once the data has it.
  await expect(block.getByTestId('worklog-block')).toHaveAttribute(
    'data-pinned',
    'true',
  );
  await expect(block).not.toHaveAttribute('aria-label', label ?? '');

  const moved = await block.getAttribute('aria-label');
  await dragBy(page, block.getByTestId('week-block-resize'), 0, hour);
  await expect(toast(page)).toHaveText(`Resized draft on ${key}`);
  await expect(block).not.toHaveAttribute('aria-label', moved ?? '');
  // Drafts stay local.
  await expect(waiting(page)).toHaveCount(0);

  await undo(page, `Resize draft on ${key}`);
  await expect(block).toHaveAttribute('aria-label', moved ?? '');
  await undo(page, `Move draft on ${key}`);
  await expect(block).toHaveAttribute('aria-label', label ?? '');
});

/** The day (week grid) with the most drafts, and its draft blocks. */
async function busiestDay(page: Page) {
  const day = await page.getByTestId('week-day').evaluateAll(
    (days) =>
      days
        .map((one) => ({
          day: one.getAttribute('data-day'),
          drafts: one.querySelectorAll('[data-draft="true"]').length,
        }))
        .sort((a, b) => b.drafts - a.drafts)[0],
  );
  return page.locator(
    `[data-testid="week-day"][data-day="${day.day}"] [data-testid="week-block"]:has([data-draft="true"])`,
  );
}

test('with Auto-fit on, a draft made shorter gives its time to its day’s other drafts; undo puts them back', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  await page.getByTestId('week-header-drafts').click();
  await pick(page, 'timesheet-toggle-auto-fit');

  const day = await busiestDay(page);
  expect(await day.count()).toBeGreaterThanOrEqual(2);
  const labels = () => day.evaluateAll((all) => all.map((b) => b.ariaLabel));
  const before = await labels();
  const first = day.first();
  const box = await first.boundingBox();
  const hour = await hourHeight(page);
  if (!box) throw new Error('The draft isn’t drawn.');

  // Its edge up by up to an hour, one step left at least.
  const up = -Math.min(hour, box.height - hour / 4);
  await dragBy(page, first.getByTestId('week-block-resize'), 0, up);
  await expect(toast(page)).toHaveText(
    /^Resized draft on \S+; fitted \d+ other drafts?$/,
  );
  await expect.poll(labels).not.toEqual(before);

  await undo(page, 'Resize draft on');
  await expect.poll(labels).toEqual(before);
});

test('a draft sized by its time on the month: its edge makes it longer', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  await page.getByTestId('week-header-range-month').click();
  // A chip tall enough to have an edge (a short one keeps its body to press).
  const chip = page
    .getByTestId('month-chip')
    .filter({ has: drafts(page) })
    .filter({ has: page.getByTestId('month-chip-resize') })
    .first();
  const key = await chip
    .getByTestId('worklog-block')
    .getAttribute('data-issue-key');
  const label = await chip.getAttribute('aria-label');
  const box = await chip.boundingBox();
  if (!box) throw new Error('The chip isn’t drawn.');

  await dragBy(page, chip.getByTestId('month-chip-resize'), 0, box.height);
  await expect(toast(page)).toHaveText(`Resized draft on ${key}`);
  await expect(chip).not.toHaveAttribute('aria-label', label ?? '');
  await undo(page, `Resize draft on ${key}`);
  await expect(chip).toHaveAttribute('aria-label', label ?? '');
});

test('a resized draft is pinned; its menu unpins it, and undo pins it back', async ({
  page,
}) => {
  await ready(page);
  await draftsThisWeek(page);
  const slot = page
    .getByTestId('week-block')
    .filter({ has: drafts(page) })
    .first();
  const id = await slot.getAttribute('data-block-key');
  const block = page.locator(
    `[data-testid="week-block"][data-block-key="${id}"]`,
  );
  const draft = block.getByTestId('worklog-block');
  const key = await draft.getAttribute('data-issue-key');
  await expect(draft).not.toHaveAttribute('data-pinned', 'true');

  await dragBy(
    page,
    block.getByTestId('week-block-resize'),
    0,
    await hourHeight(page),
  );
  await expect(toast(page)).toHaveText(`Resized draft on ${key}`);
  await expect(draft).toHaveAttribute('data-pinned', 'true');

  await block.click({ button: 'right' });
  await pick(page, 'timesheet-unpin-drafts');
  await expect(toast(page)).toHaveText(`Unpinned draft on ${key}`);
  await expect(draft).not.toHaveAttribute('data-pinned', 'true');

  await undo(page, `Unpin draft on ${key}`);
  await expect(draft).toHaveAttribute('data-pinned', 'true');
});
