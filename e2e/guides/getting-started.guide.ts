// Getting started (website/guide/getting-started.mdx): the first look, ⌘K
// and ⌘P.

import { issueRow, palette, press, ready, show } from '../helpers';
import { expect, test } from './shots';

test('the first look, ⌘K and ⌘P', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await shot('getting-started/my-work');

  await palette(page, 'status');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await shot('getting-started/command-palette');
  await press(page, 'Escape');

  await press(page, 'Mod+P');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await shot('getting-started/go-to-issue');
});
