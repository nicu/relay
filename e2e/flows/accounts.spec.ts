import { _electron as electron, type Page } from '@playwright/test';
import { expect, mainWindow, test } from '../app';
import { issueRow, palette, ready, show } from '../helpers';

// Two demo accounts (docs/plans/multi-account.md › Demo mode): Northwind,
// shown first, and Acme, signed in with its own three issues.
test.use({ env: { RELAY_DEMO_ACCOUNTS: '2' } });

const switcher = (page: Page) => page.getByTestId('account-switcher');

/** The account switcher's row for a site, by its short name. */
async function pickAccount(page: Page, name: string) {
  await switcher(page).click();
  await page.getByTestId(`menu-item-${name}`).click();
  await expect(switcher(page)).toContainText(name);
}

const northwindRow = (page: Page) =>
  page.locator('[data-testid="issue-row"][data-issue-key^="NW-"]').first();

test('the switcher shows each account, and switching shows the other’s issues, then back as it was', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await expect(northwindRow(page)).toBeVisible();

  await switcher(page).click();
  await expect(page.getByTestId('menu-item-northwind-demo')).toBeVisible();
  await expect(page.getByTestId('menu-item-acme-demo')).toBeVisible();
  await page.keyboard.press('Escape');

  await pickAccount(page, 'acme-demo');
  await show(page, 'myWork');
  await expect(issueRow(page, 'ACME-1')).toBeVisible();
  await expect(northwindRow(page)).toHaveCount(0);

  // Back to the first account, Northwind, as it was left: on My work, not
  // Inbox, so `ready` (an Inbox row) isn't what to wait for.
  await pickAccount(page, 'northwind-demo');
  await expect(switcher(page)).toContainText('northwind-demo');
  await show(page, 'myWork');
  await expect(northwindRow(page)).toBeVisible();
  await expect(issueRow(page, 'ACME-1')).toHaveCount(0);
});

test('⌘K switches to another account by its name', async ({ page }) => {
  await ready(page);
  await palette(page, 'Switch to Acme');
  await page.keyboard.press('Enter');
  await expect(switcher(page)).toContainText('acme-demo');
});

test('a restart opens the account shown last', async ({
  app,
  page,
  folder,
  env,
}) => {
  await ready(page);
  await pickAccount(page, 'acme-demo');
  await app.close();
  const again = await electron.launch({
    args: ['.vite/build/main.cjs'],
    env: { ...process.env, RELAY_DEMO_JIRA: '', RELAY_DEMO: folder, ...env },
  });
  try {
    const next = await mainWindow(again);
    next.setDefaultTimeout(10_000);
    await expect(switcher(next)).toContainText('acme-demo');
  } finally {
    await again.close();
  }
});

test('signing out of one account shows the other, and keeps the first in the switcher, signed out', async ({
  page,
}) => {
  await ready(page);
  await pickAccount(page, 'acme-demo');
  await switcher(page).click();
  await page.getByTestId('menu-item-sign-out-of-acme-demo').click();

  await expect(switcher(page)).toContainText('northwind-demo');
  await ready(page);
  await switcher(page).click();
  await expect(page.getByTestId('menu-item-acme-demo')).toContainText(
    'Signed out · data kept',
  );
});
