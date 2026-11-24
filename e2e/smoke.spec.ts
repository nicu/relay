import { expect, test } from './app';
import { issueRow, ready, show } from './helpers';

test('the app opens on seeded data, on its own', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await page.screenshot({ path: 'test-results/smoke.png' });
});
