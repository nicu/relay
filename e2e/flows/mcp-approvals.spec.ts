import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { mcpRequest, press, ready, sidebarStatus, undo } from '../helpers';

// An MCP client's write waiting for approval is reviewed with the change
// sets, never in Inbox (docs/mcp-server.md › Modes and approval). It comes
// from another app, so nothing pops up: the title bar says `1 to review`.

const status = (page: Page) => sidebarStatus(page).getByTestId('review-status');
const dialog = (page: Page) => page.getByTestId('mcp-request-dialog');

test('an MCP write waits in the title bar, out of Inbox; ↵ approves it, undo brings its review back, Deny discards it', async ({
  page,
}) => {
  await ready(page);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');

  await mcpRequest(page, {
    id: 'request-1',
    key: 'NW-118',
    body: 'Unknown codes show the row in red.',
  });
  await expect(status(page)).toHaveText(/1 to review/);
  // Nothing pops up, and Inbox holds Jira issues only.
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');

  await status(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByTestId('mcp-request-dialog-title')).toHaveText(
    'Claude Code wants to comment on NW-118: “Unknown codes show the row in red.”',
  );
  await expect(page.getByTestId('mcp-request-facts')).toContainText(
    'add_comment',
  );

  // Esc closes it, deciding nothing.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveText(/1 to review/);

  // ⌥⌘A opens it too; ↵ approves.
  await press(page, 'Mod+Alt+A');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);

  // One undo step: the comment goes, the request waits again, its review open.
  await undo(page, 'Comment on NW-118');
  await expect(dialog(page)).toBeVisible();
  await expect(status(page)).toHaveText(/1 to review/);

  await page.getByTestId('mcp-request-deny').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
  await expect(page.getByTestId('list-page-header-count')).toHaveText('6');
});
