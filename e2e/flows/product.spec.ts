import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, openIssue, palette, press, ready, show } from '../helpers';

// Product knowledge on the demo (src/main/demo/knowledge.ts): Northwind's
// issues in the log and commits in the demo repository, synced and indexed
// in the utility process, then followed from issue to code and back.

/** NW-118's Code section, once Sync (⌥⌘K) has indexed the demo. */
async function syncedCode(page: Page) {
  await ready(page);
  await press(page, 'Mod+Alt+K');
  await openIssue(page, 'NW-118');
  const code = page.getByTestId('issue-code');
  await expect(code).toContainText(
    'NW-118 Show the row number of each import error',
    { timeout: 60_000 },
  );
  return code;
}

test('an issue’s code: its commits and the issues sharing them', async ({
  page,
}) => {
  const code = await syncedCode(page);
  // Commits and related issues; no files.
  await expect(
    code.locator('[data-testid="dev-row"][data-kind="file"]'),
  ).toHaveCount(0);
  // NW-112 wrote the import NW-118 changed: related by a file they share.
  await expect(code).toContainText('NW-112');
  await expect(code).toContainText('1 shared file');
});

test('⌘K finds commit messages and file paths, and what changed a file', async ({
  page,
}) => {
  await syncedCode(page);

  await palette(page, 'row number');
  await expect(
    page
      .locator('[data-testid="palette-item"][data-item-id^="palette:found:"]')
      .first(),
  ).toContainText(/row number/i);

  // A file opens what changed it: both issues, and its commits.
  await page.getByTestId('command-palette-input').fill('PriceListImport');
  await page
    .locator(
      '[data-testid="palette-item"][data-item-id$="|src/suppliers/PriceListImport.ts"]',
    )
    .click();
  await expect(page.getByTestId('file-history-summary')).toContainText(
    'PriceListImport.ts (src/suppliers/PriceListImport.ts) in northwind was changed by 2 commits, naming 2 issues.',
  );
  await expect(
    page.getByText('Issues that changed it · 2', { exact: true }),
  ).toBeVisible();
  // The rail lists NW-112 too; the menu, in the top layer, is drawn last.
  await expect(
    page.getByText('Supplier price list import', { exact: true }).last(),
  ).toBeVisible();
  await expect(
    page.getByText('Commits, newest first · 2', { exact: true }),
  ).toBeVisible();
});

test('My work’s panel shows an issue’s code too', async ({ page }) => {
  await syncedCode(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-118').click();
  await expect(
    page.getByTestId('issue-panel').getByTestId('issue-code'),
  ).toContainText('NW-118 Show the row number of each import error');
});
