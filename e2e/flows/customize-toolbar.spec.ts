// Customize toolbar (docs/toolbars.md): an issue's header shows the star,
// the timer and Log time, the rest in its ⋯ as Linear's; the ⋯'s last row,
// Configure toolbar…, opens a checklist of its controls, whose boxes show
// or hide them at once, each an undo step. A toolbar with no ⋯ has a
// Configure button of its own.

import { expect, test } from '../app';
import {
  issueMenu,
  openIssue,
  paletteRun,
  pick,
  ready,
  undo,
} from '../helpers';

test('an issue’s header keeps Copy link in its ⋯ until it’s ticked in Customize toolbar', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const header = page.getByTestId('issue-header').first();
  const copyLink = header.getByTestId('issue-header-copy-link');
  await expect(header.getByTestId('issue-header-timer')).toBeVisible();
  await expect(header.getByTestId('issue-header-log-time')).toBeVisible();
  await expect(copyLink).toBeHidden();

  // Its ⋯ groups as the issue's menu does: Attach file | Open in browser |
  // Copy link.
  await header.getByTestId('issue-header-more').click();
  for (const row of ['open-in-browser', 'copy-link']) {
    await expect(
      page.locator(`[role="separator"] + [data-testid="menu-item-${row}"]`),
    ).toHaveCount(1);
  }
  await page.keyboard.press('Escape');

  // Still one click away: the ⋯'s row runs it.
  await issueMenu(page, 'copy-link');

  // The ⋯'s last row: tick Copy link.
  await header.getByTestId('issue-header-more').click();
  await pick(page, 'toolbars-customize');
  const box = page.getByTestId('menu-item-toolbar-issue-copyLink');
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await box.click();
  await expect(copyLink).toBeVisible();

  // Undo puts it back in the ⋯.
  await undo(page, 'Show Copy link');
  await expect(copyLink).toBeHidden();

  // ⌘K opens the same checklist; Show all brings every control out, and
  // with no ⋯ left, Configure toolbar is a button of its own.
  await paletteRun(page, 'customize toolbar');
  await page.getByTestId('menu-item-toolbar-show-all').click();
  await expect(copyLink).toBeVisible();
  await expect(header.getByTestId('issue-header-attach')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(header.getByTestId('issue-header-more')).toHaveCount(0);
  await header.getByTestId('issue-header-configure').click();
  await expect(
    page.getByTestId('menu-item-toolbar-issue-copyLink'),
  ).toBeVisible();
});
