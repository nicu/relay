import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '../app';
import { assistantOn, press, ready, show, undo } from '../helpers';

const recipe = (page: Page, name: string) =>
  page.locator(`[data-testid="recipe-row"][data-recipe-name="${name}"]`);
const name = (page: Page) => page.getByTestId('recipe-form-name');
const save = (page: Page) => page.getByTestId('editor-footer-save');

/** The Recipes page, once a model is set up (the demo has none). */
async function showRecipes(page: Page, app: ElectronApplication) {
  await ready(page);
  await assistantOn(page, app);
  await expect(
    page.locator('[data-testid="sidebar-nav"][data-nav-id="recipes"]'),
  ).toBeVisible();
  await show(page, 'recipes');
}

test('a recipe’s edits wait for Save', async ({ app, page }) => {
  await showRecipes(page, app);
  await recipe(page, 'Summary').click();
  await expect(name(page)).toHaveValue('Summary');
  await expect(save(page)).toHaveCount(0);

  await name(page).fill('Short summary');
  await expect(save(page)).toBeVisible();
  // Nothing saved: the list still reads the saved name.
  await expect(recipe(page, 'Summary')).toBeVisible();
  await expect(recipe(page, 'Short summary')).toHaveCount(0);

  // Another recipe and back: the edit waits, still unsaved.
  await recipe(page, 'Edge cases').click();
  await expect(name(page)).toHaveValue('Edge cases');
  await expect(save(page)).toHaveCount(0);
  await recipe(page, 'Summary').click();
  await expect(name(page)).toHaveValue('Short summary');
  await expect(recipe(page, 'Summary')).toBeVisible();

  // ⌘Z / ⇧⌘Z step through the unsaved edits.
  await press(page, 'Mod+Z');
  await expect(name(page)).toHaveValue('Summary');
  await expect(save(page)).toHaveCount(0);
  await press(page, 'Mod+Shift+Z');
  await expect(name(page)).toHaveValue('Short summary');

  // Save: the list reads it, and the save is a step on the app's stack.
  await save(page).click();
  await expect(recipe(page, 'Short summary')).toBeVisible();
  await expect(recipe(page, 'Summary')).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await expect(page.getByTestId('editor-header-saved')).toBeVisible();

  await undo(page, 'Short summary');
  await expect(recipe(page, 'Summary')).toBeVisible();
  await expect(name(page)).toHaveValue('Summary');
});

test('Restore drops a recipe’s unsaved edits', async ({ app, page }) => {
  await showRecipes(page, app);
  await recipe(page, 'Edge cases').click();

  await name(page).fill('Corner cases');
  await page.getByTestId('editor-footer-restore').click();

  await expect(name(page)).toHaveValue('Edge cases');
  await expect(save(page)).toHaveCount(0);
  await expect(recipe(page, 'Corner cases')).toHaveCount(0);
});
