// Bulk updates (website/guide/bulk-updates.mdx, relay-vs-jira.mdx): three
// of your issues selected with ⌘-click, their menu open, then one key changing
// all three, one undo step.

import { issueRow, ready, run, show } from '../helpers';
import { expect, test } from './shots';

const KEYS = ['NW-112', 'NW-118', 'NW-121'];

test('several issues changed at once', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'myWork');
  // By status, so the three sit in groups a reader knows.
  await run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });
  // ⌘-click (Ctrl on Windows and Linux) adds each to the selection.
  for (const key of KEYS) {
    await issueRow(page, key).click({ modifiers: ['ControlOrMeta'] });
  }
  await expect(
    page
      .locator('[data-testid="virtual-row"][aria-selected="true"]')
      .filter({ has: page.locator('[data-issue-key]') }),
  ).toHaveCount(KEYS.length);

  // The selection's menu: every field for all three.
  await issueRow(page, KEYS[2]).click({ button: 'right' });
  await expect(page.getByTestId('menu-item-status')).toBeVisible();
  await shot('bulk/selection');
  await page.keyboard.press('Escape');

  // P on a row of the selection: High for all three, one step.
  await page.keyboard.press('p');
  await page.keyboard.type('high');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('toast-message')).toContainText('3 issues');
  await shot('bulk/changed');
});
