// Choose projects… (the Projects heading's menu, ⌘K): a checklist of every
// project. A row shows or hides its project in the sidebar; Hide all and
// Show all take every one, each one undo step.

import { expect, test } from '../app';
import { pick, press, ready } from '../helpers';
import type { Page } from '@playwright/test';

const project = (page: Page, key: string) =>
  page.locator(`[data-testid="sidebar-project"][data-project-key="${key}"]`);
const chooser = async (page: Page) => {
  await page
    .locator('[data-testid="sidebar-heading"][data-section="epics"]')
    .click({ button: 'right' });
  await pick(page, 'projects-choose');
};

test('Choose projects… hides and shows projects from one checklist', async ({
  page,
}) => {
  await ready(page);
  await expect(project(page, 'SHIP')).toBeVisible();

  // One row: Shipping leaves the sidebar for the Hidden row.
  await chooser(page);
  const ship = page.getByTestId('menu-item-project-SHIP');
  await expect(ship).toHaveAttribute('aria-checked', 'true');
  await ship.click();
  await expect(project(page, 'SHIP')).toHaveCount(0);
  await expect(page.getByTestId('sidebar-hidden-projects')).toBeVisible();

  // Hide all: no project shows; undo brings back what showed before.
  await chooser(page);
  await page.getByTestId('menu-item-projects-hide-all').click();
  await expect(page.getByTestId('sidebar-project')).toHaveCount(0);
  await press(page, 'Mod+Z');
  await expect(project(page, 'NW')).toBeVisible();
  await expect(project(page, 'SHIP')).toHaveCount(0);

  // Show all: every one back, Shipping too.
  await chooser(page);
  await page.getByTestId('menu-item-projects-show-all').click();
  await expect(project(page, 'SHIP')).toBeVisible();
  await expect(page.getByTestId('sidebar-hidden-projects')).toHaveCount(0);
});
