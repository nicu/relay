import type { ElectronApplication, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test } from '../app';
import {
  approveNextDialog,
  palette,
  pick,
  press,
  ready,
  show,
  toast,
} from '../helpers';

/** The files demo mode was asked to open (it records them instead). */
const opened = (app: ElectronApplication) =>
  app.evaluate(() =>
    (
      globalThis as unknown as Record<
        string,
        { records(): { kind: string; target: string }[] }
      >
    ).__relayOutbound
      .records()
      .filter((record) => record.kind === 'openPath')
      .map((record) => record.target),
  );

const exportButton = (page: Page) =>
  page.locator(
    '[data-testid="plugin-action"][data-command="worklogs-csv.export"]',
  );

async function setAccess(
  app: ElectronApplication,
  page: Page,
  access: 'off' | 'read',
) {
  // Turning it on asks first, in main's own dialog.
  if (access !== 'off') await approveNextDialog(app);
  await palette(page, 'Settings › Plugins');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Settings › Plugins' })
    .first()
    .click();
  const row = page.locator(
    '[data-testid="plugin-row"][data-plugin="worklogs-csv"]',
  );
  await row.getByTestId(`plugin-row-access-${access}`).click();
  await expect(row.getByTestId(`plugin-row-access-${access}`)).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
}

/** The last file opened, once there are `count`, as lines. */
async function lastCsv(app: ElectronApplication, count: number) {
  await expect.poll(async () => (await opened(app)).length).toBe(count);
  const path = (await opened(app)).at(-1)!;
  return { path, lines: readFileSync(path, 'utf8').trimEnd().split('\n') };
}

test('Export CSV: a plugin’s button on the Timesheet exports the month it shows', async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  // Off until turned on: nothing drawn.
  await expect(exportButton(page)).toHaveCount(0);

  await setAccess(app, page, 'read');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toBeVisible();

  // Last week is always logged in the seed.
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();
  await exportButton(page).click();
  await expect(toast(page)).toContainText(
    /Exported [A-Z][a-z]+ \d{4} · \d+ issues? · \d+h/,
  );
  const week = await lastCsv(app, 1);
  expect(week.path).toMatch(/worklogs-\d{4}-\d\d\.csv$/);
  expect(week.lines[0]).toBe('Issue,Duration');
  expect(week.lines[1]).toMatch(/^"?\[[A-Z]+-\d+\]: .+,\d+(h|m)/);
  expect(week.lines.at(-1)).toMatch(/^,\d+h( \d+m)?$/);

  // The day and the month of the same date export the same month.
  await page.getByTestId('week-header-range-day').click();
  await exportButton(page).click();
  const day = await lastCsv(app, 2);
  await page.getByTestId('week-header-range-month').click();
  await exportButton(page).click();
  const month = await lastCsv(app, 3);
  expect(day).toEqual(week);
  expect(month).toEqual(week);

  // ⌘K offers it while the Timesheet shows.
  await palette(page, 'Export Timesheet Month as CSV');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Export Timesheet Month as CSV' })
    .first()
    .click();
  await lastCsv(app, 4);
});

test('Export CSV folds into ⋯ first, and goes when turned off', async ({
  app,
  page,
}) => {
  await ready(page);
  await setAccess(app, page, 'read');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toBeVisible();

  // Narrowed until something first folds: the plugin's button, before Drafts
  // and View. Folded items wait out of sight in the header's stash.
  const header = page.getByTestId('week-header');
  const stashed = header.locator('[aria-hidden="true"]');
  const more = page.getByTestId('week-header-more');
  for (let width = 1400; width >= 700; width -= 20) {
    await app.evaluate(({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
      window?.setSize(size, 800);
    }, width);
    await page.waitForTimeout(50);
    if (await more.isVisible()) break;
  }
  await expect(more).toBeVisible();
  await expect(
    stashed.locator('[data-command="worklogs-csv.export"]'),
  ).toHaveCount(1);
  // The ⋯ takes room as it comes, so Drafts may go with it; View stays.
  await expect(stashed.getByTestId('week-header-view')).toHaveCount(0);
  await more.click();
  await pick(page, 'export-month-as-csv');
  await lastCsv(app, 1);

  await setAccess(app, page, 'off');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toHaveCount(0);
  await press(page, 'Mod+K');
  await page.getByTestId('command-palette-input').fill('Export Timesheet');
  // Only its own row: the Jira lookup row echoes what was typed.
  await expect(
    page.locator('[data-item-id="palette:plugin:worklogs-csv.export"]'),
  ).toHaveCount(0);
});
