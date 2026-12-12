import type { Page } from '@playwright/test';
import { expect, test } from '../fake-jira';
import { palette, press, ready, undo } from '../helpers';

// The Captures page (docs/plans/browser-bridge.md › Captures): what the
// browser bridge kept, in the demo (src/main/demo/captures.ts) one of each
// kind of the Harbor Hotel booking page and a recording of Northwind's order
// page, the picked one in the right panel; deleting is an undo step.

const rows = (page: Page) => page.getByTestId('capture-row');
const row = (page: Page, kind: string) =>
  page
    .locator(`[data-testid="capture-row"][data-kind="${kind}"]`)
    .filter({ hasText: 'Harbor Hotel' });

/** The Captures page, from the palette's Go To. */
async function showCaptures(page: Page) {
  await palette(page, 'Captures');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Captures',
  );
}

test('captures list by kind, show in the panel, and delete as an undo step', async ({
  page,
}) => {
  await ready(page);
  await showCaptures(page);
  await expect(rows(page)).toHaveCount(4);

  // A recording: its findings in the panel, who took it among its facts.
  await row(page, 'recording').click();
  const detail = page.getByTestId('capture-detail');
  await expect(detail).toContainText(
    'POST http://localhost:3000/api/book → 500',
  );
  await expect(detail).toContainText('TypeError: booking.total is undefined');
  await expect(page.getByTestId('capture-detail-facts')).toContainText(
    'Claude Code',
  );

  // A screenshot: its picture, served by Relay's own scheme.
  await row(page, 'screenshot').click();
  await expect(page.getByTestId('capture-detail-picture')).toBeVisible();

  // The filter narrows the list to one kind.
  await page
    .getByTestId('list-page-header-filter')
    .getByText('Videos', { exact: true })
    .click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'video')).toBeVisible();
  await page
    .getByTestId('list-page-header-filter')
    .getByText('All', { exact: true })
    .click();
  await expect(rows(page)).toHaveCount(4);

  // ⌘⌫ deletes the picked one; ⌘Z brings it back.
  await row(page, 'video').click();
  await press(page, 'Mod+Backspace');
  await expect(rows(page)).toHaveCount(3);
  await expect(row(page, 'video')).toHaveCount(0);
  await undo(page, /Delete capture/);
  await expect(rows(page)).toHaveCount(4);
});
