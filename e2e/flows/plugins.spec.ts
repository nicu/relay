import type { ElectronApplication, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test } from '../app';
import {
  outbound,
  palette,
  pick,
  pluginOn,
  ready,
  resize,
  show,
  toast,
} from '../helpers';

/** The files demo mode was asked to open (it records them instead). */
const opened = async (app: ElectronApplication) =>
  (await outbound(app))
    .filter((record) => record.kind === 'openPath')
    .map((record) => record.target);

/** The Timesheet header's Export: every plugin action there is in its menu. */
const exportMenu = (page: Page) => page.getByTestId('week-header-export');
/** Export, then the row of its menu. */
async function exported(page: Page, item: string) {
  await exportMenu(page).click();
  await pick(page, item);
}
const exportCsv = (page: Page) => exported(page, 'export-month-as-csv');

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
  // It ships with Relay, off until turned on.
  await show(page, 'timesheet');
  await expect(page.getByTestId('week-header')).toBeVisible();
  // No plugin there on: no Export.
  await expect(exportMenu(page)).toHaveCount(0);
  await pluginOn(page, app, 'worklogs-csv');
  await expect(exportMenu(page)).toBeVisible();

  // Last week is always logged in the seed.
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();
  await exportCsv(page);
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
  await exportCsv(page);
  const day = await lastCsv(app, 2);
  await page.getByTestId('week-header-range-month').click();
  await exportCsv(page);
  const month = await lastCsv(app, 3);
  expect(day).toEqual(week);
  expect(month).toEqual(week);

  // ⌘K offers it while the Timesheet shows.
  await palette(page, 'Export Timesheet month as CSV');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Export Timesheet month as CSV' })
    .first()
    .click();
  await lastCsv(app, 4);
});

test('Export folds into ⋯ first, its items rows of the ⋯ menu', async ({
  app,
  page,
}) => {
  await ready(page);
  await pluginOn(page, app, 'worklogs-csv');
  await pluginOn(page, app, 'invoice');
  await show(page, 'timesheet');
  await expect(exportMenu(page)).toBeVisible();

  // Narrowed until something first folds: Export, before Drafts and View.
  // Folded items wait out of sight in the header's stash.
  const header = page.getByTestId('week-header');
  const stashed = header.locator('[aria-hidden="true"]');
  const more = page.getByTestId('week-header-more');
  for (let width = 1400; width >= 700; width -= 20) {
    await resize(app, page, width, 800);
    if (await more.isVisible()) break;
  }
  await expect(more).toBeVisible();
  await expect(stashed.getByTestId('week-header-export')).toHaveCount(1);
  // The ⋯ takes room as it comes, so Drafts may go with it; View stays.
  await expect(stashed.getByTestId('week-header-view')).toHaveCount(0);
  // Both plugins' actions are rows of the ⋯ menu itself.
  await more.click();
  await expect(page.getByTestId('menu-item-make-invoice')).toBeVisible();
  await pick(page, 'export-month-as-csv');
  await lastCsv(app, 1);
});

const setting = (page: Page, key: string) =>
  page.locator(`[data-testid="plugin-setting"][data-setting="${key}"]`);

test('Invoice: asks for its settings first, then opens the month’s invoice', async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  await pluginOn(page, app, 'invoice');
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();

  // Not set up: its settings, saying the invoice waits for them.
  await exported(page, 'make-invoice');
  const dialog = page.getByTestId('plugin-settings');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('plugin-settings-asked')).toBeVisible();
  await expect(page.getByTestId('plugin-settings-workspace')).toBeVisible();
  await expect(page.getByTestId('plugin-settings-save')).toBeDisabled();
  await setting(page, 'issuer.name').fill('Ana Consulting SRL');
  await setting(page, 'client.name').fill('Client Inc.');
  await setting(page, 'rate').fill('30');
  // The template is on a tab of its own: Preview, and the names it fills.
  await page
    .getByTestId('plugin-settings-tabs')
    .getByRole('tab', { name: 'Template' })
    .click();
  await expect(page.getByTestId('plugin-setting-preview')).toBeVisible();
  await expect(setting(page, 'rate')).toHaveCount(0);
  await page.getByTestId('plugin-setting-names-toggle').click();
  await expect(page.getByTestId('plugin-setting-names')).toContainText(
    '{{invoice.number}}',
  );
  await page.getByTestId('plugin-settings-save').click();
  await expect(dialog).toHaveCount(0);

  // Saved, the click goes on: the invoice opens, a PDF the page printed to.
  await expect(toast(page)).toContainText(/Invoice INV-\d{4}-001 · /);
  await expect.poll(async () => (await opened(app)).length).toBe(1);
  const [pdf] = await opened(app);
  expect(pdf).toMatch(/INV-\d{4}-001\.pdf$/);
  const bytes = readFileSync(pdf);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(2_000);

  // Set up, it asks no more; ⌘K opens its settings, as they were kept.
  await exported(page, 'make-invoice');
  await expect.poll(async () => (await opened(app)).length).toBe(2);
  await expect(dialog).toHaveCount(0);
  await palette(page, 'Invoice settings');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Invoice settings…' })
    .first()
    .click();
  await expect(setting(page, 'rate')).toHaveValue('30');
});
