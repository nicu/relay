import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  assistantOn,
  paletteRun,
  preferences,
  press,
  ready,
  show,
  undo,
} from '../helpers';

const skill = (page: Page, name: string) =>
  page.locator(`[data-testid="skill-row"][data-skill-name="${name}"]`);
const name = (page: Page) => page.getByTestId('skill-form-name');
const save = (page: Page) => page.getByTestId('editor-toolbar-save');

/** The Skills page, once a model is set up (the demo has none). */
async function showSkills(page: Page, app: ElectronApplication) {
  await ready(page);
  await assistantOn(page, app);
  await show(page, 'skills');
}

test('Skills opens from the Assistant, not the sidebar', async ({
  app,
  page,
}) => {
  await ready(page);
  await assistantOn(page, app);
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="skills"]'),
  ).toHaveCount(0);
  await page.getByTestId('status-bar-skills').click();
  await expect(skill(page, 'Summary')).toBeVisible();
  await show(page, 'assistant');
  await page.getByTestId('assistant-header-skills').click();
  await expect(skill(page, 'Summary')).toBeVisible();
});

test('a skill’s edits wait for Save', async ({ app, page }) => {
  await showSkills(page, app);
  await skill(page, 'Summary').click();
  await expect(name(page)).toHaveValue('Summary');
  await expect(save(page)).toHaveCount(0);

  await name(page).fill('Short summary');
  await expect(save(page)).toBeVisible();
  // Nothing saved: the list still reads the saved name.
  await expect(skill(page, 'Summary')).toBeVisible();
  await expect(skill(page, 'Short summary')).toHaveCount(0);

  // Another skill and back: the edit waits, still unsaved.
  await skill(page, 'Edge cases').click();
  await expect(name(page)).toHaveValue('Edge cases');
  await expect(save(page)).toHaveCount(0);
  await skill(page, 'Summary').click();
  await expect(name(page)).toHaveValue('Short summary');
  await expect(skill(page, 'Summary')).toBeVisible();

  // ⌘Z / ⇧⌘Z step through the unsaved edits.
  await press(page, 'Mod+Z');
  await expect(name(page)).toHaveValue('Summary');
  await expect(save(page)).toHaveCount(0);
  await press(page, 'Mod+Shift+Z');
  await expect(name(page)).toHaveValue('Short summary');

  // Save: the list reads it, and the save is a step on the app's stack.
  await save(page).click();
  await expect(skill(page, 'Short summary')).toBeVisible();
  await expect(skill(page, 'Summary')).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await expect(page.getByTestId('editor-header-saved')).toBeVisible();

  await undo(page, 'Short summary');
  await expect(skill(page, 'Summary')).toBeVisible();
  await expect(name(page)).toHaveValue('Summary');
});

test('Restore drops a skill’s unsaved edits', async ({ app, page }) => {
  await showSkills(page, app);
  await skill(page, 'Edge cases').click();

  await name(page).fill('Corner cases');
  await page.getByTestId('editor-toolbar-restore').click();

  await expect(name(page)).toHaveValue('Edge cases');
  await expect(save(page)).toHaveCount(0);
  await expect(skill(page, 'Corner cases')).toHaveCount(0);
});

test('quick actions are picked in their own dialog, from ⌘K', async ({
  page,
}) => {
  await ready(page);
  expect((await preferences(page)).quickActions).toBeNull();
  await paletteRun(page, '>Edit Quick Actions');
  const dialog = page.getByTestId('quick-actions-dialog');
  await expect(dialog.getByTestId('settings-quick-actions')).toBeVisible();

  // Unticking the first keeps the rest, in their order.
  const first = dialog.getByTestId('quick-action').first();
  const id = await first.getAttribute('data-action-id');
  await first.locator('label').click();
  await expect
    .poll(async () =>
      (await preferences(page)).quickActions?.find((one) => one.skillId === id),
    )
    .toMatchObject({ enabled: false });

  await dialog.getByTestId('edit-dialog-done').click();
  await expect(dialog).toHaveCount(0);
});
