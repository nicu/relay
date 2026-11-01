import { expect, test } from './app';

test('the app opens on seeded data, on its own', async ({ page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/smoke.png' });
});
