// Theo's new issues (docs/plans/docs-tutorials.md › Personas): a tech lead
// who triages, unblocks and updates issues all day, and jots down work as it
// comes up. New issue with its fields, saved as a draft that lives on his
// computer as D-1, then published to Jira under its real key. Each clip
// stands alone. The clips of website/guide/my-work-tutorial.mdx's drafts
// steps.

import type { Page } from '@playwright/test';
import { issueRow, ready, show } from '../helpers';
import { expect, test } from './clips';

/** A row of the menu that's open, by its id's words (`high`). */
const item = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

const drafts = (page: Page) =>
  page.getByTestId('group-header').filter({ hasText: 'Drafts' });

// An idea mid-review, not ready for the team yet.
test('New issue, saved as a draft', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('draft-issues/new-issue', async () => {
    await clip.caption(
      'Suppliers have asked for price history. Write it down before you forget.',
    );
    await clip.caption(
      'Press ⌘N to start a new Jira issue, from anywhere in Relay.',
    );
    await clip.keys('Mod+N');
    await expect(page.getByTestId('new-issue')).toBeVisible();
    await expect(page.getByTestId('new-issue-summary')).toBeFocused();
    await clip.caption('Give it a title that says what’s needed.', {
      flash: page.getByTestId('new-issue-summary'),
    });
    await clip.type('Price history for each product');
    await clip.caption(
      'Put it in the Supplier portal epic, where it belongs.',
      {
        flash: page.getByTestId('new-issue-epic'),
      },
    );
    await clip.click(page.getByTestId('new-issue-epic'));
    await clip.click(
      page.locator('[data-testid="menu-item-issue"][data-issue-key="NW-100"]'),
    );
    await expect(page.getByTestId('new-issue-epic')).toContainText(
      'Supplier portal',
    );
    await clip.caption('Then set its priority to High.', {
      flash: page.getByTestId('new-issue-priority'),
    });
    await clip.click(page.getByTestId('new-issue-priority'));
    await clip.click(item(page, 'high'));
    await expect(page.getByTestId('new-issue-priority')).toHaveText('High');
    await clip.caption(
      'Create would send it to Jira right away, for the whole team to see.',
      { flash: page.getByTestId('new-issue-create') },
    );
    await clip.caption(
      'Not ready to share yet? Save as draft (⇧⌘↵) keeps it on your computer.',
      { flash: page.getByTestId('new-issue-draft') },
    );
    await clip.click(page.getByTestId('new-issue-draft'));
    await expect(page.getByTestId('issue-header-key')).toHaveText('D-1');
    await clip.spotlight(page.getByTestId('issue-header-key'));
    await clip.caption(
      'Drafts get keys like D-1, and nobody else sees them until you publish.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Written down in seconds, and Jira only sees it when you say so.',
    );
  });
});

// The draft from earlier is ready for the team.
test('publish a draft', async ({ page, clip, jira }) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Price history export');
  await page.getByTestId('new-issue-draft').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('D-1');
  await show(page, 'myWork');
  await expect(drafts(page)).toBeVisible();
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

  await clip.record('draft-issues/publish', async () => {
    await clip.caption(
      'Your draft issue about a price history export is ready for the team.',
    );
    await clip.spotlight(drafts(page));
    await clip.caption(
      'Drafts are issues kept on your computer only. They wait at the top of My work.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click the draft D-1 and press Space to open it in a panel beside the list.',
      { flash: issueRow(page, 'D-1') },
    );
    await clip.click(issueRow(page, 'D-1'));
    await clip.keys('Space');
    const publish = page
      .getByTestId('issue-header')
      .getByTestId('draft-publish');
    await expect(publish).toBeVisible();
    await clip.spotlight(publish);
    await clip.caption(
      'The Publish button at the top of the panel sends the draft to Jira.',
    );
    await clip.spotlight(null);
    await clip.click(publish);
    await expect(issueRow(page, made)).toBeVisible({ timeout: 20_000 });
    await expect(drafts(page)).toHaveCount(0);
    await clip.spotlight(issueRow(page, made));
    await clip.caption(
      `Now it’s ${made}, a real Jira issue the whole team can see.`,
    );
    await clip.spotlight(null);
    await clip.caption('Shared when it was ready, and not a minute before.');
  });
});
