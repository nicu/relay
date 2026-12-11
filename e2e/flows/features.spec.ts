// Feature modules (docs/modules.md): Settings › Features turns a part of
// Relay off and on. Off, its sidebar row and ⌘K rows go; on again, they're
// back. The demo starts with every one on; a fresh install's start
// (the everyday features on) is src/shared/__tests__/modules.test.ts's.

import { expect, test } from '../app';
import { palette, preferences, press, ready, run } from '../helpers';
import type { Page } from '@playwright/test';

const triageRow = (page: Page) =>
  page.locator('[data-testid="sidebar-nav"][data-nav-id="triage"]');
const goToTriage = (page: Page) =>
  page.locator('[data-testid="palette-item"][data-item-id*="nav.triage"]');

test('turning Triage off in Settings › Features takes it out of the sidebar and ⌘K, and on brings it back', async ({
  page,
}) => {
  await ready(page);
  await expect(triageRow(page)).toBeVisible();

  // Settings › Features: a switch per feature, Triage's on.
  await run(page, 'settings.open', { section: 'features' });
  const triage = page.getByTestId('switch-triage');
  await expect(triage).toHaveAttribute('aria-checked', 'true');
  await triage.click();
  await expect(triage).toHaveAttribute('aria-checked', 'false');
  expect((await preferences(page)).modules.triage).toBe(false);

  // Back in the app: no Triage row, and ⌘K doesn't offer it.
  await page.getByTestId('settings-back').click();
  await expect(page.getByTestId('sidebar')).toBeVisible();
  await expect(triageRow(page)).toHaveCount(0);
  await palette(page, 'triage');
  await expect(goToTriage(page)).toHaveCount(0);

  // ⌘K still finds its switch, which turns it back on.
  await page.getByTestId('command-palette-input').fill('Features › Triage');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('switch-triage')).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await page.getByTestId('switch-triage').click();
  await expect(page.getByTestId('switch-triage')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByTestId('settings-back').click();
  await expect(triageRow(page)).toBeVisible();
  await press(page, 'Mod+K');
  await page.getByTestId('command-palette-input').fill('triage');
  await expect(goToTriage(page).first()).toBeVisible();
});

test('⌘K turns a feature on by its name or what it does, and off again', async ({
  page,
}) => {
  await ready(page);
  // Everything's on in the demo: no Turn on row for Releases, only Turn off.
  await palette(page, 'releases');
  const turnOn = page
    .locator('[data-testid="palette-item"]')
    .filter({ hasText: 'Turn on Releases' });
  const turnOff = page
    .locator('[data-testid="palette-item"]')
    .filter({ hasText: 'Turn off Releases' });
  await expect(turnOn).toHaveCount(0);
  await turnOff.click();
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="releases"]'),
  ).toHaveCount(0);

  // Found by what it does too: "release notes" offers Turn on Releases.
  await palette(page, 'release notes');
  await turnOn.click();
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="releases"]'),
  ).toBeVisible();
});
