// Settings (website/guide/settings.mdx, mcp-and-access.mdx,
// using-plugins.mdx): the page in its own tab with its sidebar, its search,
// Access, and Plugins with Invoice on.

import { pluginOn, press, ready } from '../helpers';
import { expect, test } from './shots';

const section = (page: import('@playwright/test').Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);

test('Settings: its sidebar, search, Access and Plugins', async ({
  page,
  app,
  shot,
}) => {
  await ready(page);
  // ⌘,: a tab of its own, the app's sidebar giving way to Settings'.
  await press(page, 'Mod+,');
  await expect(page.getByTestId('settings-back')).toBeVisible();
  await shot('settings/page');

  // The search: what matches, section by section.
  const search = page.getByRole('textbox', { name: 'Search settings' });
  await search.fill('hours');
  await expect(page.getByTestId('settings-result').first()).toBeVisible();
  await shot('settings/search');
  await search.fill('');
  await expect(page.getByTestId('settings-nav-item').first()).toBeVisible();

  // Access: one level for every AI app, and the MCP server.
  await section(page, 'access').click();
  await expect(
    page.getByTestId('settings-row-access-mcp-server-label'),
  ).toBeVisible();
  await shot('mcp/access');

  // Plugins, with Invoice on (each ships off).
  await pluginOn(page, app, 'invoice');
  await section(page, 'plugins').click();
  await expect(
    page.locator('[data-testid="plugin-switch"][data-plugin="invoice"]'),
  ).toBeVisible();
  await shot('plugins/settings');
});
