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

/** The PDFs a plugin wrote, newest last. */
const written = async (app: ElectronApplication) =>
  (await outbound(app))
    .filter(
      (record) => record.kind === 'writeFile' && record.target.endsWith('.pdf'),
    )
    .map((record) => record.target);

/** The Timesheet header's Export: every plugin action there is in its menu. */
const exportMenu = (page: Page) => page.getByTestId('week-header-export');
/** Export, then the row of its menu. */
async function exported(page: Page, item: string) {
  await exportMenu(page).click();
  await pick(page, item);
}
const workReport = (page: Page) => exported(page, 'make-work-report');
const viewer = (page: Page) => page.getByTestId('export-viewer');

/** The PDF shown in Relay's viewer, once `count` were written: its name and path. */
async function shownPdf(app: ElectronApplication, page: Page, count: number) {
  await expect(viewer(page)).toBeVisible();
  await expect.poll(async () => (await written(app)).length).toBe(count);
  const path = (await written(app)).at(-1)!;
  const name = await page.getByTestId('export-viewer-name').innerText();
  expect(path.endsWith(name)).toBe(true);
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  return { name, path };
}

/** Esc closes the viewer. */
async function closeViewer(page: Page) {
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toHaveCount(0);
}

test('Invoice’s Work report: a plugin’s button on the Timesheet shows the month it shows in Relay’s viewer, with no setup', async ({
  app,
  page,
}) => {
  await ready(page);
  // It ships with Relay, off until turned on.
  await show(page, 'timesheet');
  await expect(page.getByTestId('week-header')).toBeVisible();
  // No plugin there on: no Export.
  await expect(exportMenu(page)).toHaveCount(0);
  await pluginOn(page, app, 'invoice');
  await expect(exportMenu(page)).toBeVisible();

  // Last week is always logged in the seed.
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();
  await workReport(page);
  await expect(toast(page)).toContainText(
    /Work report · [A-Z][a-z]+ \d{4} · \d+ issues? · \d+h/,
  );
  // Relay's viewer: the page as a picture, the PDF kept beside it.
  const week = await shownPdf(app, page, 1);
  expect(week.name).toMatch(/^work-report-\d{4}-\d\d\.pdf$/);
  await expect(page.getByTestId('export-viewer-meta')).toContainText('Invoice');
  await expect(viewer(page).locator('img')).toBeVisible();
  // Show in Finder and Open in Preview hand that file over (recorded).
  await page.getByTestId('export-viewer-reveal').click();
  await expect
    .poll(async () =>
      (await outbound(app))
        .filter((record) => record.kind === 'showItem')
        .map((record) => record.target),
    )
    .toEqual([week.path]);
  await page.getByTestId('export-viewer-open').click();
  await expect.poll(() => opened(app)).toEqual([week.path]);
  await closeViewer(page);

  // The day and the month of the same date report the same month.
  await page.getByTestId('week-header-range-day').click();
  await workReport(page);
  expect((await shownPdf(app, page, 2)).name).toBe(week.name);
  await closeViewer(page);
  await page.getByTestId('week-header-range-month').click();
  await workReport(page);
  expect((await shownPdf(app, page, 3)).name).toBe(week.name);
  await closeViewer(page);

  // ⌘K offers it while the Timesheet shows.
  await palette(page, 'Make work report for Timesheet month');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Make work report for Timesheet month' })
    .first()
    .click();
  await shownPdf(app, page, 4);
});

test('Export folds into ⋯ first, its items rows of the ⋯ menu', async ({
  app,
  page,
}) => {
  await ready(page);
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
  // Both of Invoice's actions are rows of the ⋯ menu itself.
  await more.click();
  await expect(page.getByTestId('menu-item-make-invoice')).toBeVisible();
  await pick(page, 'make-work-report');
  await shownPdf(app, page, 1);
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

  // Saved, the click goes on: the invoice, a PDF the page printed to, in
  // Relay's viewer.
  await expect(toast(page)).toContainText(/Invoice INV-\d{4}-001 · /);
  const pdf = await shownPdf(app, page, 1);
  expect(pdf.name).toMatch(/^INV-\d{4}-001\.pdf$/);
  expect(readFileSync(pdf.path).length).toBeGreaterThan(2_000);
  await closeViewer(page);

  // Set up, it asks no more; ⌘K opens its settings, as they were kept.
  await exported(page, 'make-invoice');
  await shownPdf(app, page, 2);
  await expect(dialog).toHaveCount(0);
  await closeViewer(page);
  await palette(page, 'Invoice settings');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Invoice settings…' })
    .first()
    .click();
  await expect(setting(page, 'rate')).toHaveValue('30');
});
