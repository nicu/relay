// Dana's worklogs (docs/plans/docs-tutorials.md › Personas): the time she
// bills, on a real calendar. Day, week and month, the panel's totals, time
// logged by hand, blocks dragged, days off, her schedule and repositories,
// and what drafts do at a day's edges (auto-fit, overtime). The clips of
// website/guide/time-tracking/calendar.mdx, each a small story: her need,
// how, what it means, the takeaway. One test per clip, so one that breaks
// leaves the others made. The demo (src/main/demo/seed.ts): Wednesday 28 Oct
// 2026; last week 8h a day Monday to Thursday, Friday 23 left unlogged.

import type { Locator, Page } from '@playwright/test';
import { hourHeight, openIssue, press, ready, show } from '../helpers';
import { type Clip, expect, test } from './clips';

const blocks = (page: Page) => page.getByTestId('worklog-block');

const drafts = (page: Page) =>
  page.locator('[data-testid="worklog-block"][data-draft="true"]');

/** A row of the menu that's open, by its words. */
const row = (page: Page, words: string | RegExp) =>
  page
    .locator('[data-testid^="menu-item-"]')
    .filter({ hasText: words })
    .first();

const toast = (page: Page) => page.getByTestId('toast-message').first();

/** A Settings section in its sidebar, by id. */
const section = (page: Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);

/** A Settings row, by its id (`schedule.workingHours`). */
const setting = (page: Page, id: string) =>
  page.locator(`[data-setting-row="${id}"]`).first();

/** A day's column on the week grid, and its header. */
const dayColumn = (page: Page, date: string) =>
  page.locator(`[data-testid="week-day"][data-day="${date}"]`);
const dayHeader = (page: Page, date: string) =>
  page
    .locator(`[data-testid="week-day-header"][data-day="${date}"]`)
    .getByTestId('day-header');

/** Last week's Friday: the demo leaves it unlogged. */
const LAST_FRIDAY = '2026-10-23';

/** The Timesheet's week. */
async function week(page: Page, which: 'this' | 'last') {
  await show(page, 'timesheet');
  await page.getByTestId('week-header-range-week').click();
  await page.getByTestId('week-header-today').click();
  if (which === 'last') await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('week-calendar')).toBeVisible();
}

/** This week with its drafts, the Create toast gone. */
async function weekWithDrafts(page: Page) {
  await week(page, 'this');
  await page.getByTestId('week-header-drafts').click();
  await row(page, /^Create/).click();
  await expect(drafts(page).first()).toBeVisible();
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });
}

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

test('day, week and month', async ({ page, clip }) => {
  await ready(page);
  await week(page, 'last');
  await expect(blocks(page).first()).toBeVisible();

  await clip.record('time-tracking/calendar', async () => {
    await clip.caption(
      'Dana bills by the hour, so she checks that every working day last week has its hours.',
    );
    await clip.caption(
      'This is the Timesheet. Each block is a worklog, time she logged on a Jira issue.',
      { flash: blocks(page).first() },
    );
    await clip.spotlight(dayColumn(page, LAST_FRIDAY));
    await clip.caption(
      'Friday’s column is empty, so she never logged any hours that day.',
    );
    await clip.spotlight(null);
    // A day's header doesn't open the day (e2e/flows/timesheet.spec.ts): the
    // Day range shows the week's date, Wednesday, and Next steps a day.
    await clip.caption(
      'To look at one day on its own, she switches to Day. The shortcut is ⌥⌘E.',
      { flash: page.getByTestId('week-header-range-day'), label: 'Day' },
    );
    await clip.click(page.getByTestId('week-header-range-day'));
    await expect(page.getByTestId('day-header')).toHaveCount(1);
    await clip.caption(
      'The Next day arrow steps one day at a time, so two clicks bring her to Friday. The shortcut is ⌥→.',
      { flash: page.getByTestId('week-header-next'), label: 'Next day' },
    );
    await clip.click(page.getByTestId('week-header-next'));
    await clip.click(page.getByTestId('week-header-next'));
    await expect(dayColumn(page, LAST_FRIDAY)).toHaveCount(1);
    await clip.caption('Now only Friday is on screen, ready to be filled in.');
    await clip.beat();
    await clip.caption(
      'To see more at once, she switches to the whole month. The shortcut is ⌥⌘M.',
    );
    await clip.keys('Mod+Alt+M');
    await expect(page.getByTestId('month-calendar')).toBeVisible();
    await clip.caption(
      'In the month view, each day lists the issues she worked on as small chips.',
      { flash: page.getByTestId('month-chip').first() },
    );
    await clip.beat(900);
    await clip.caption(
      'She goes back to the week, then to today. The shortcuts are ⌥⌘W and ⌥⌘N.',
    );
    await clip.keys('Mod+Alt+W');
    await expect(page.getByTestId('week-calendar')).toBeVisible();
    await clip.keys('Mod+Alt+N');
    await clip.beat();
    await clip.caption(
      'In any view, a day with no hours stands out at a glance.',
    );
  });
});

test('the panel beside it', async ({ page, clip }) => {
  await ready(page);
  await week(page, 'last');
  await expect(blocks(page).first()).toBeVisible();
  const side = page.getByTestId('window-frame-inspector');
  const totals = (span: string) =>
    side.locator(`[data-testid="time-totals"][data-span="${span}"]`);
  await expect(totals('range')).toBeVisible();

  await clip.record('time-tracking/panel', async () => {
    await clip.caption(
      'Before she bills, Dana checks that she logged all the hours she owes.',
    );
    await expect(totals('range').getByTestId('time-totals-logged')).toHaveText(
      '32h',
    );
    await clip.caption(
      'The panel on the right of her Timesheet adds up the week on screen.',
      { flash: totals('range') },
    );
    await clip.spotlight(totals('range').getByTestId('time-totals-logged'));
    await clip.caption(
      'Last week she logged 32 hours, out of the 40 her working days add up to.',
    );
    await clip.spotlight(
      totals('range').getByTestId('time-totals-legend-rest'),
    );
    await clip.caption(
      'Eight hours are missing, and they belong to Friday, the day she never logged.',
      { flash: dayColumn(page, LAST_FRIDAY), label: 'Friday' },
    );
    await clip.spotlight(totals('month'));
    await clip.caption(
      'Below it is the month so far, split by epic, the bigger projects her issues belong to.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'She can hide the panel when she needs room, and bring it back. The shortcut is ⌘I.',
    );
    await clip.keys('Mod+I');
    await expect(side).toBeHidden();
    await clip.beat();
    await clip.keys('Mod+I');
    await expect(side).toBeVisible();
    await clip.caption(
      'What she owes sits right beside what she logged, so no day slips through.',
    );
  });
});

test('log time by hand, delete it, undo', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');

  await clip.record('time-tracking/log-by-hand', async () => {
    await clip.caption(
      'Dana spent an hour and a half on NW-118 this morning, without a timer running.',
    );
    await clip.caption(
      'She’s on the issue’s page, so she opens Log time right from there. The shortcut is ⇧⌘L.',
      { flash: page.getByTestId('issue-header').first() },
    );
    await clip.keys('Mod+Shift+L');
    await expect(
      page.getByTestId('log-time').getByTestId('dialog-subject-key'),
    ).toHaveText('NW-118');
    const duration = page.getByTestId('worklog-fields-duration');
    await clip.caption(
      'She types how long she worked, and a short note about what she did.',
      { flash: duration },
    );
    await clip.click(duration);
    await duration.fill('');
    await clip.type('1h 30m');
    await clip.click(page.getByTestId('worklog-fields-comment'));
    await clip.type('Copy for unknown products');
    await clip.click(page.getByTestId('log-time-submit'));
    await expect(toast(page)).toHaveText('Logged 1h 30m on NW-118');
    await clip.caption(
      'The time is logged at once, and Relay sends it to Jira in the background.',
      { flash: toast(page) },
    );
    await clip.caption(
      'She opens the Timesheet, her calendar of logged hours, to see it. The shortcut is G, then T.',
    );
    await clip.keys('g');
    await clip.keys('t');
    // On today's column (the demo's clock: Wed 28 Oct), by its issue: the
    // fake Jira takes it at once, so it carries no waiting mark.
    const logged = dayColumn(page, '2026-10-28').locator(
      '[data-testid="worklog-block"][data-issue-key="NW-118"]',
    );
    await expect(logged).toHaveCount(1);
    await clip.spotlight(logged);
    await clip.caption('Her new worklog is there, on today’s column.');
    await clip.spotlight(null);
    await clip.caption(
      'Logged it by mistake? She selects the worklog and presses ⌫ to delete it.',
    );
    await clip.click(logged);
    await clip.keys('Backspace');
    await expect(logged).toHaveCount(0);
    await clip.beat();
    await clip.caption(
      'Undo brings the worklog right back. The shortcut is ⌘Z.',
    );
    await clip.keys('Mod+Z');
    await expect(logged).toHaveCount(1);
    await clip.caption(
      'Time logged in seconds, from whichever issue she’s working on.',
    );
  });
});

test('drag a worklog to move it, its edge to log longer', async ({
  page,
  clip,
}) => {
  await ready(page);
  await week(page, 'last');
  const slot = page.getByTestId('week-block').first();
  await expect(slot).toBeVisible();
  const id = await slot.getAttribute('data-block-key');
  const block = page.locator(
    `[data-testid="week-block"][data-block-key="${id}"]`,
  );
  const days = page.getByTestId('week-day');
  const [first, second] = [
    await days.nth(0).boundingBox(),
    await days.nth(1).boundingBox(),
  ];
  if (!first || !second) throw new Error('The grid isn’t drawn.');
  const day = second.x - first.x;
  await block.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const hour = await hourHeight(page);
  // The day it moves to, marked while it goes there: the column after its own.
  const next = await block.evaluate(
    (el) =>
      el
        .closest('[data-testid="week-day"]')
        ?.nextElementSibling?.getAttribute('data-day') ?? null,
  );
  const destination =
    next && (await dayColumn(page, next).count()) === 1
      ? dayColumn(page, next)
      : null;

  await clip.record('time-tracking/drag-worklog', async () => {
    await clip.caption(
      'Dana logged this worklog on the wrong day, and at the wrong time.',
      { flash: block },
    );
    await clip.caption(
      'She drags the block over to the next day, an hour later.',
    );
    if (destination)
      await clip.flash(destination, { label: 'Next day', hold: true });
    await drag(page, clip, block, day, hour, 12);
    await clip.flash(null);
    await expect(toast(page)).toContainText('Moved worklog on');
    await clip.beat(600);
    await clip.caption(
      'It also ran an hour longer, so she drags its bottom edge down.',
    );
    await drag(page, clip, block.getByTestId('week-block-resize'), 0, hour);
    await expect(toast(page)).toContainText('Resized worklog on');
    await clip.spotlight(block);
    await clip.caption(
      'The worklog now has the right day, start time and length.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Each change reaches Jira by itself, and undo takes it back. The shortcut is ⌘Z.',
    );
  });
});

test('stack worklogs from the start of the day', async ({ page, clip }) => {
  await ready(page);
  await week(page, 'last');
  await expect(blocks(page).first()).toBeVisible();

  await clip.record('time-tracking/stack', async () => {
    await clip.caption(
      'Which of last week’s days were full? Gaps between worklogs make it hard to tell.',
    );
    await clip.caption('She opens the View menu and turns on Stack worklogs.', {
      flash: page.getByTestId('week-header-view'),
      label: 'View',
    });
    await clip.click(page.getByTestId('week-header-view'));
    await clip.click(page.getByTestId('menu-item-timesheet-set-display'));
    await clip.caption(
      'Each day’s worklogs are now packed from 9:00, so a column’s height is its total.',
    );
    await clip.beat(1200);
    await clip.caption(
      'Turned off again, every worklog goes back to the time it was logged at.',
    );
    await clip.click(page.getByTestId('week-header-view'));
    await clip.click(page.getByTestId('menu-item-timesheet-set-display'));
    await clip.beat(600);
    await clip.caption(
      'A short day stands out before the client ever sees the bill.',
    );
  });
});

test('a day off from its header, then drafts skip it', async ({
  page,
  clip,
}) => {
  await ready(page);
  await week(page, 'this');
  // Yesterday (the demo's clock is Wed 28 Oct 2026): a working day before
  // today, so it would get drafts.
  const date = '2026-10-27';
  const header = dayHeader(page, date);
  const dayDrafts = page.locator(
    `[data-testid="week-day"][data-day="${date}"] [data-draft="true"]`,
  );

  await clip.record('time-tracking/days-off', async () => {
    await clip.caption(
      'Dana took yesterday off, but her Timesheet still expects a full day of work.',
    );
    await clip.caption(
      'She right-clicks yesterday’s header and picks Mark as day off.',
      { flash: header },
    );
    await clip.click(header, { button: 'right' });
    await clip.click(page.getByTestId('menu-item-calendar-add-days-off'));
    await expect(header.getByTestId('day-header-off')).toHaveText('Day off');
    await clip.spotlight(header);
    await clip.caption(
      'Yesterday now says Day off, and a day off owes no hours.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Next she creates drafts, worklogs Relay suggests from her work. The shortcut is ⌥⌘G.',
      { flash: page.getByTestId('week-header-drafts'), label: 'Drafts' },
    );
    await clip.click(page.getByTestId('week-header-drafts'));
    await clip.click(row(page, /^Create/));
    await expect(drafts(page).first()).toBeVisible();
    await expect(dayDrafts).toHaveCount(0);
    await clip.spotlight(dayColumn(page, date));
    await clip.caption(
      'Today gets drafts, but yesterday stays empty, because it’s a day off.',
      { flash: dayColumn(page, '2026-10-28'), label: 'Today' },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Every day off is also listed in Settings, and the day’s menu goes straight there.',
    );
    await clip.click(header, { button: 'right' });
    await clip.click(page.getByTestId('menu-item-days-off-settings'));
    await expect(setting(page, 'schedule.calendarFeed')).toBeVisible();
    await clip.spotlight(setting(page, 'schedule.calendarFeed'));
    await clip.caption(
      'She can add her calendar’s feed, so its out-of-office days count as days off too.',
    );
    await clip.spotlight(null);
    await clip.caption('No client gets billed for a day she wasn’t working.');
  });
});

test('your schedule and how drafts weigh your work', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');

  await clip.record('time-tracking/setup-schedule', async () => {
    await clip.caption(
      'Relay can draft Dana’s hours from her work, but first it needs to know when she works.',
    );
    await clip.caption(
      'She opens Settings (⌘,) and picks Schedule, her working week.',
    );
    await clip.keys('Mod+,');
    await clip.click(section(page, 'schedule'));
    await clip.spotlight(setting(page, 'schedule.workingDays'));
    await clip.caption(
      'Working days are the days she bills for. Drafts only ever fill those.',
    );
    await clip.spotlight(setting(page, 'schedule.workingHours'));
    await clip.caption(
      'Her working hours, with the break inside them, set how long a full day is.',
    );
    await clip.spotlight(null);
    await clip.click(section(page, 'timesheet'));
    await clip.spotlight(setting(page, 'timesheet.worklogStepMinutes'));
    await clip.caption(
      'In the Timesheet section, every worklog rounds up to her step of 15 minutes.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Internal support work isn’t billable, so she tells Relay never to draft time for it.',
      { flash: setting(page, 'timesheet.draftExcluded') },
    );
    await clip.click(
      setting(page, 'timesheet.draftExcluded').locator('input').first(),
    );
    await clip.type('SUPPORT');
    await clip.beat(900);
    await clip.caption(
      'Set once, and every draft fits the week she really works.',
    );
  });
});

test('your repositories', async ({ page, clip }) => {
  await ready(page);
  await press(page, 'Mod+,');
  await section(page, 'repositories').click();
  const settings = page.getByTestId('settings-main');
  const add = settings.getByRole('button', { name: 'Add a repository…' });
  await expect(add).toBeVisible();
  // The demo's folder is a temporary one, on this computer: the clip shows
  // where a clone usually is instead (as drafts.guide.ts's shot does).
  await settings.getByTestId('settings-list-item-meta').evaluate((meta) => {
    meta.textContent = '~/code/northwind · Git repository';
  });

  await clip.record('time-tracking/setup-repos', async () => {
    await clip.caption(
      'Dana’s Git commits are the best record of what she worked on, and when.',
    );
    await clip.spotlight(settings.getByTestId('settings-list-item').first());
    await clip.caption(
      'In Settings, under Repositories, the folder with her Northwind code is already linked.',
      { flash: section(page, 'repositories') },
    );
    await clip.spotlight(null);
    await clip.point(add);
    await clip.caption(
      'Add a repository… links another code folder, one for each client.',
      { flash: add },
    );
    await clip.caption(
      'Relay only reads these folders. It never fetches, pushes or changes her code.',
    );
    await clip.spotlight(setting(page, 'repositories.commitEmails'));
    await clip.caption(
      'She adds any other email she commits with, so those commits count too.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'From now on, every commit she makes backs up the hours Relay drafts.',
    );
  });
});

test('auto-fit: one draft shorter, the rest share its time', async ({
  page,
  clip,
}) => {
  await ready(page);
  await weekWithDrafts(page);
  const day = await busiestDay(page);
  const first = day.first();
  await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const hour = await hourHeight(page);
  const box = await first.boundingBox();
  if (!box) throw new Error('The draft isn’t drawn.');
  // Its edge up by up to an hour, one step left at least.
  const up = -Math.min(hour, box.height - hour / 4);

  await clip.record('time-tracking/auto-fit', async () => {
    await clip.caption(
      'Relay’s drafts, the worklogs it suggests, fill Dana’s day. One of them is too long.',
      { flash: first },
    );
    await clip.caption(
      'She turns on Auto-fit in the Drafts menu, so the day keeps adding up.',
      { flash: page.getByTestId('week-header-drafts'), label: 'Drafts' },
    );
    await clip.click(page.getByTestId('week-header-drafts'));
    await clip.click(page.getByTestId('menu-item-timesheet-toggle-auto-fit'));
    await clip.caption(
      'Now she drags that draft’s bottom edge up to make it shorter.',
      { flash: first },
    );
    await drag(page, clip, first.getByTestId('week-block-resize'), 0, up);
    await expect(toast(page)).toContainText(/fitted \d+ other drafts?/);
    await clip.caption(
      'The day’s other drafts grow to take up the time she freed.',
      { flash: day.nth(1) },
    );
    await clip.beat(1200);
    await clip.caption('Fix one draft, and the rest of the day still adds up.');
  });
});

test('overtime: accepting past a day’s hours asks first', async ({
  page,
  clip,
}) => {
  await ready(page);
  await weekWithDrafts(page);
  const day = await busiestDay(page);
  const first = day.first();
  await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const hour = await hourHeight(page);

  await clip.record('time-tracking/overtime', async () => {
    await clip.caption(
      'Dana worked late, so she makes this draft, a worklog Relay suggested, two hours longer.',
      { flash: first },
    );
    await drag(page, clip, first.getByTestId('week-block-resize'), 0, 2 * hour);
    await expect(toast(page)).toContainText('Resized draft');
    await clip.caption(
      'Then she picks Accept all in the Drafts menu, to log every draft in Jira.',
      { flash: page.getByTestId('week-header-drafts'), label: 'Drafts' },
    );
    await clip.click(page.getByTestId('week-header-drafts'));
    await clip.click(row(page, /^Accept all/));
    const action = page.getByTestId('notice-dialog-accept');
    await expect(action).toHaveText(/Log overtime/);
    await clip.spotlight(page.getByTestId('notice-dialog'));
    await clip.caption(
      'That day now runs past her working hours, so Relay stops and logs nothing yet.',
    );
    await clip.spotlight(null);
    await clip.caption('It was real work, so she picks Log overtime.', {
      flash: action,
    });
    await clip.click(action);
    await expect(drafts(page)).toHaveCount(0);
    await clip.caption(
      'Overtime is only logged when she says it really happened.',
    );
  });
});

/** Drags `target` by `dx`, `dy` with the drawn hand, slowly, as a person does. */
async function drag(
  page: Page,
  clip: Clip,
  target: Locator,
  dx: number,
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
    await page.mouse.move(x + (dx * step) / 24, y + (dy * step) / 24);
    await clip.beat(20);
  }
  await page.mouse.up();
}
