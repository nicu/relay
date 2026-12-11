// Dana's month (docs/plans/docs-tutorials.md › Personas): a freelancer who
// bills two clients and hates timers turns what she did into worklogs and
// an invoice. The clips of website/guide/time-tracking/tutorial.mdx, one per
// step, each a small story: her need, how, what it means, the takeaway.
// The demo (src/main/demo/seed.ts): Wednesday 28 Oct 2026, Monday logged,
// yesterday and today not; commits and comments on the unlogged days.

import type { Locator, Page } from '@playwright/test';
import { hourHeight, pluginOn, ready, show } from '../helpers';
import { expect, test } from './clips';

const drafts = (page: Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

/** A row of the menu that's open, by its words. */
const row = (page: Page, words: string | RegExp) =>
  page
    .locator('[data-testid^="menu-item-"]')
    .filter({ hasText: words })
    .first();

/** The Timesheet's row in the sidebar. */
const timesheetNav = (page: Page) =>
  page.locator('[data-testid="sidebar-nav"][data-nav-id="timesheet"]');

/** A day's column on the week grid. */
const dayColumn = (page: Page, date: string) =>
  page.locator(`[data-testid="week-day"][data-day="${date}"]`);

/** The demo's yesterday and today (its clock is Wed 28 Oct 2026). */
const YESTERDAY = '2026-10-27';
const TODAY = '2026-10-28';

/** Toasts go by themselves; the next clip starts clean. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, { timeout: 20_000 });

/** The Timesheet on this week, no drafts yet. */
async function thisWeek(page: Page) {
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
}

test('drafts: create, see why, adjust, accept, undo', async ({
  page,
  clip,
}) => {
  await thisWeek(page);
  // She starts where she works: My work. The Timesheet keeps this week.
  await show(page, 'myWork');

  // 1. Create drafts: Drafts › Create (⌥⌘G), from what the week holds.
  await clip.record('time-tracking/generate', async () => {
    await clip.caption(
      'It’s Wednesday, and Dana hasn’t logged a single hour for her clients since Monday.',
    );
    await clip.caption(
      'The Timesheet shows the hours she has logged on a calendar. Press G, then T, to open it.',
      { flash: timesheetNav(page) },
    );
    await clip.click(
      page.locator('[data-testid="sidebar-nav"][data-nav-id="timesheet"]'),
    );
    await expect(page.getByTestId('week-calendar')).toBeVisible();
    await clip.caption(
      'Each day is a column, and yesterday and today are still empty.',
      { flash: [dayColumn(page, YESTERDAY), dayColumn(page, TODAY)] },
    );
    await clip.caption(
      'Instead of filling them by hand, she lets Relay draft the hours from what she did.',
      { flash: page.getByTestId('week-header-drafts'), label: 'Drafts' },
    );
    await clip.caption(
      'She opens the Drafts menu and picks Create drafts. The shortcut is ⌥⌘G.',
    );
    await clip.click(page.getByTestId('week-header-drafts'));
    await clip.click(row(page, /^Create/));
    await expect(drafts(page).first()).toBeVisible();
    await clip.spotlight(drafts(page).first());
    await clip.caption(
      'Each dashed block is a draft, a suggested worklog built from her commits and comments.',
    );
    await clip.caption(
      'Drafts stay on her computer. Nothing goes to Jira until she accepts them.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Two empty days, filled in a second and ready for her to check.',
    );
  });
  await toastsGone(page);

  // 2. Why a draft is there: select it, Space, then its signals.
  const draft = drafts(page).filter({ hasText: 'NW-118' }).last();
  await clip.record('time-tracking/why', async () => {
    await clip.spotlight(draft);
    await clip.caption(
      'Relay drafted time on NW-118, Price list error states. Dana wants to know why.',
    );
    await clip.caption(
      'She selects the draft and presses Space to open its issue in a panel beside the calendar.',
    );
    await clip.spotlight(null);
    await clip.click(draft);
    await clip.keys('Space');
    await expect(page.getByText(/Drafted because/)).toBeVisible();
    await clip.spotlight(page.getByText(/Drafted because/));
    await clip.caption(
      'At the top of the panel, one line says what made Relay suggest this time.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'For the whole story, she opens Signals, the evidence Relay collected for this draft.',
      { flash: page.getByRole('button', { name: 'Signals' }) },
    );
    await clip.click(page.getByRole('button', { name: 'Signals' }));
    await expect(page.getByTestId('draft-summary')).toBeVisible();
    await clip.spotlight(page.getByTestId('draft-summary'));
    await clip.caption(
      'Signals lists every commit, comment and status change behind the draft.',
    );
    await clip.spotlight(null);
    await clip.keys('Escape');
    await clip.caption(
      'Every draft shows its evidence, so she never bills for time she can’t explain.',
    );
  });

  // 3. Adjust: the tallest draft, centred in the grid so both drags stay in
  // sight. Its edge first, up to make it shorter (longer would take its day
  // past 8h, and accepting would ask about overtime), then the draft itself
  // an hour later, where there's room below it.
  const id = await page
    .locator('[data-testid="week-block"]:has([data-draft="true"])')
    .evaluateAll((blocks) => {
      const tallest = blocks.reduce((a, b) =>
        b.getBoundingClientRect().height > a.getBoundingClientRect().height
          ? b
          : a,
      );
      return tallest.getAttribute('data-block-key');
    });
  const block = page.locator(
    `[data-testid="week-block"][data-block-key="${id}"]`,
  );
  await block.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const hour = await hourHeight(page);
  await clip.record('time-tracking/adjust', async () => {
    await clip.caption(
      'This draft, a worklog Relay suggested, is an hour too long. Dana stopped earlier that day.',
      { flash: block },
    );
    await clip.caption(
      'She drags the draft’s bottom edge up, which makes it shorter.',
    );
    await drag(page, clip, block.getByTestId('week-block-resize'), -hour);
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Resized draft',
    );
    await clip.beat(600);
    await clip.caption(
      'She also started an hour later, so she drags the whole draft down.',
    );
    await drag(page, clip, block, hour, 12);
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Moved draft',
    );
    await clip.beat(600);
    await clip.spotlight(block);
    await clip.caption(
      'A draft she moved or resized is pinned, so creating drafts again won’t change it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Her day now matches what really happened, and still nothing has gone to Jira.',
    );
  });
  await toastsGone(page);

  // 4. Accept one from its menu, then all, and ⌘Z brings them back.
  await clip.record('time-tracking/accept', async () => {
    const before = await drafts(page).count();
    await clip.caption(
      'Dana’s drafts, the worklogs Relay suggested, look right. Time to log them for real.',
    );
    await clip.caption('She right-clicks one draft and picks Accept.', {
      flash: drafts(page).last(),
    });
    await clip.click(drafts(page).last(), { button: 'right' });
    // Its first Accept row (the menu's last is Accept the day's drafts); its
    // words carry its shortcut too, so it's found by its test id.
    await clip.click(
      page.getByTestId('menu-item-timesheet-accept-drafts').first(),
    );
    await expect(drafts(page)).toHaveCount(before - 1);
    await clip.caption(
      'That draft is now a worklog, and Relay sends it to Jira in the background.',
    );
    await clip.beat();
    await clip.caption(
      'To log all the rest at once, she picks Accept all in the Drafts menu. The shortcut is ⌥⇧A.',
      { flash: page.getByTestId('week-header-drafts'), label: 'Drafts' },
    );
    await clip.click(page.getByTestId('week-header-drafts'));
    await clip.click(row(page, /^Accept all/));
    await expect(drafts(page)).toHaveCount(0);
    await clip.beat();
    await clip.caption(
      'Changed her mind? Undo brings every one of them back. The shortcut is ⌘Z.',
    );
    await clip.keys('Mod+Z');
    await expect(drafts(page)).toHaveCount(before - 1);
    await clip.caption(
      'Two days of hours logged in a few clicks, and just as easy to take back.',
    );
  });
});

test('invoice and work report for last month', async ({ app, page, clip }) => {
  await ready(page);
  await show(page, 'timesheet');
  await pluginOn(page, app, 'invoice');
  await page.getByTestId('week-header-range-month').click();
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('month-chip').first()).toBeVisible();

  const exportMenu = page.getByTestId('week-header-export');
  const setting = (key: string) =>
    page.locator(`[data-testid="plugin-setting"][data-setting="${key}"]`);
  const viewer = page.getByTestId('export-viewer');

  // The first invoice asks who it's from and for: once.
  await clip.record('invoice/first-invoice', async () => {
    await clip.caption(
      'October is nearly over, and Dana still hasn’t billed her client for September.',
    );
    await clip.caption(
      'Her Timesheet, the calendar of hours she logged, is showing September.',
      { flash: page.getByTestId('week-title').first() },
    );
    await clip.caption(
      'She opens the Export menu and picks Make invoice, which bills the month on screen.',
      { flash: exportMenu, label: 'Export' },
    );
    await clip.click(exportMenu);
    await clip.click(page.getByTestId('menu-item-make-invoice'));
    await expect(page.getByTestId('plugin-settings')).toBeVisible();
    await clip.caption(
      'The first time only, Relay asks who the invoice is from and who it’s for.',
      { flash: page.getByTestId('plugin-settings') },
    );
    await clip.click(setting('issuer.name'));
    await clip.type('Dana Studio');
    await clip.click(setting('client.name'));
    await clip.type('Northwind Ltd');
    await clip.caption(
      'Then her hourly rate, which turns her logged hours into the amount due.',
      { flash: setting('rate') },
    );
    await clip.click(setting('rate'));
    await clip.type('60');
    await clip.click(page.getByTestId('plugin-settings-save'));
    await expect(page.getByTestId('toast-message').first()).toContainText(
      /Invoice INV-/,
    );
    await expect(viewer.locator('img').first()).toBeVisible();
    await clip.spotlight(viewer.locator('img').first());
    await clip.caption(
      'The invoice opens right inside Relay, built from her September worklogs.',
    );
    await clip.spotlight(page.getByTestId('export-viewer-save'));
    await clip.caption(
      'Save as… stores the PDF wherever she keeps her invoices. The shortcut is ⌘S.',
    );
    await clip.spotlight(null);
    await clip.keys('Escape');
    await expect(viewer).toHaveCount(0);
    await clip.caption(
      'September is billed in a minute, from hours she had already logged.',
    );
  });
  await toastsGone(page);

  // The month's time per issue as a PDF table, for the client.
  await clip.record('invoice/work-report', async () => {
    await clip.caption(
      'Dana’s client, Northwind, asks where September’s hours actually went.',
    );
    await clip.caption(
      'On her Timesheet’s September, she opens the Export menu and picks Make work report.',
      { flash: exportMenu, label: 'Export' },
    );
    await clip.click(exportMenu);
    await clip.click(page.getByTestId('menu-item-make-work-report'));
    await expect(viewer.locator('img').first()).toBeVisible();
    await clip.spotlight(viewer.locator('img').first());
    await clip.caption(
      'The work report is a table of each issue and its hours, the biggest first, the total last.',
    );
    await clip.spotlight(page.getByTestId('export-viewer-save'));
    await clip.caption(
      'Save as… stores the PDF, ready to send with the invoice. The shortcut is ⌘S.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Every billed hour is explained before the client has to ask twice.',
    );
  });
});

/** Drags `target` by `dy` with the drawn hand, slowly, as a person does. */
async function drag(
  page: Page,
  clip: import('./clips').Clip,
  target: Locator,
  dy: number,
  at?: number,
) {
  await clip.point(target);
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to drag: it isn’t shown.');
  const x = box.x + box.width / 2;
  const y = box.y + (at ?? box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 24; step++) {
    await page.mouse.move(x, y + (dy * step) / 24);
    await clip.beat(20);
  }
  await page.mouse.up();
}
