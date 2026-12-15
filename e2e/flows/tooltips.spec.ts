// Tooltips (docs/ui-structure.md › Tooltips): resting on a toolbar's button
// names it and its keys, drawn by Relay as key caps; each cap lights while
// its key is held, and Esc hides it.

import { expect, test } from '../app';
import { openIssue, ready } from '../helpers';

test('a toolbar button’s tooltip names it and lights its keys as they’re held', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const logTime = page
    .getByTestId('issue-header')
    .first()
    .getByTestId('issue-header-log-time');
  const tooltip = page.getByTestId('tooltip');
  // The page may still be settling (a scroll moving the button) as the
  // pointer arrives, so it rests again until the tooltip shows.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await logTime.hover();
    await expect(tooltip).toBeVisible({ timeout: 1500 });
  }).toPass();
  await expect(tooltip).toContainText('Log time');

  // ⇧⌘L on macOS, Ctrl Shift L elsewhere: one cap per key.
  const shift = tooltip.locator(
    '[data-testid="tooltip-key"][data-key="⇧"], [data-testid="tooltip-key"][data-key="Shift"]',
  );
  const letter = tooltip.locator('[data-testid="tooltip-key"][data-key="L"]');
  await expect(tooltip.getByTestId('tooltip-key')).toHaveCount(3);
  await expect(shift).not.toHaveAttribute('data-lit');

  // Holding ⇧ lights its cap, and only its.
  await page.keyboard.down('Shift');
  await expect(shift).toHaveAttribute('data-lit');
  await expect(letter).not.toHaveAttribute('data-lit');
  await page.keyboard.up('Shift');
  await expect(shift).not.toHaveAttribute('data-lit');

  // Esc hides it; nothing comes back until the pointer moves on.
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);

  // The next button along shows its own at once, without a new rest.
  await page
    .getByTestId('issue-header')
    .first()
    .getByTestId('issue-header-pin')
    .hover();
  await expect(tooltip).toBeVisible();
  await expect(logTime).not.toHaveAttribute('title');
});
