import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { ready, undo } from '../helpers';

// Proposed changes are reviewed in a dialog of their own, never in Inbox
// (docs/plans/change-sets.md). Proposed from elsewhere (an MCP client),
// nothing pops up: the title bar says `1 to review` and opens it.

/** An MCP client proposes a comment on NW-118, as `changes_propose` does. */
const propose = (page: Page) =>
  page.evaluate(() =>
    window.relay.commands.run('changes.propose', {
      source: { kind: 'mcp', label: 'Claude Code' },
      ops: [
        {
          kind: 'comment',
          issueKey: 'NW-118',
          body: 'Unknown codes show the row in red.',
          quote: 'unknown codes show in red',
        },
      ],
      sourceText: 'Standup: on NW-118 unknown codes show in red now.',
      scope: 'known',
    }),
  );

const status = (page: Page) =>
  page.getByTestId('title-bar-status').getByTestId('review-status');
const dialog = (page: Page) => page.getByTestId('change-set-dialog');

test('changes proposed from elsewhere wait in the title bar, out of Inbox; ↵ applies them, undo brings their review back', async ({
  page,
}) => {
  await ready(page);
  await expect(page.getByTestId('inbox-count')).toHaveText('6');

  await propose(page);
  await expect(status(page)).toHaveText(/1 to review/);
  // Nothing pops up, and Inbox holds Jira issues only.
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('inbox-count')).toHaveText('6');

  await status(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByTestId('change-set-dialog-title')).toHaveText(
    'Claude Code proposes 1 change',
  );
  await expect(
    page.getByTestId('change-set-evidence').locator('mark'),
  ).toHaveText('unknown codes show in red');

  // Esc closes it, deciding nothing.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveText(/1 to review/);

  await status(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);

  // One undo step: the comment goes, the set waits again, its review open.
  await undo(page, 'Apply 1 change from Claude Code');
  await expect(dialog(page)).toBeVisible();
  await expect(status(page)).toHaveText(/1 to review/);

  await page.getByTestId('change-set-dismiss').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
  await expect(page.getByTestId('inbox-count')).toHaveText('6');
});
