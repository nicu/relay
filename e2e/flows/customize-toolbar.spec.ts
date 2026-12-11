// Customize toolbar (docs/toolbars.md): an issue's header shows the star,
// the timer and Log time, the rest in its ⋯ as Linear's; a right-click on
// the header opens a checklist of its controls, whose boxes show or hide
// them at once, each an undo step.

import { expect, test } from '../app';
import { issueMenu, openIssue, paletteRun, ready, undo } from '../helpers';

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

  // Still one click away: the ⋯'s row runs it.
  await issueMenu(page, 'copy-link');

  // Right-click the header: tick Copy link; the menu stays open.
  await header.click({ button: 'right', position: { x: 4, y: 4 } });
  const box = page.getByTestId('menu-item-toolbar-issue-copyLink');
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await box.click();
  await expect(copyLink).toBeVisible();

  // Undo puts it back in the ⋯.
  await undo(page, 'Show Copy link');
  await expect(copyLink).toBeHidden();

  // ⌘K opens the same checklist; Show all brings every control out.
  await paletteRun(page, 'customize toolbar');
  await page.getByTestId('menu-item-toolbar-show-all').click();
  await expect(copyLink).toBeVisible();
  await expect(header.getByTestId('issue-header-attach')).toBeVisible();
});
