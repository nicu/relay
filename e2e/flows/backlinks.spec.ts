import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { openIssue, palette, pick, press, ready, undo } from '../helpers';

// Backlinks (docs/plans/notion-obsidian.md § 1) on the demo, offline: NW-221's
// description names NW-112 and NW-209's names NW-204, neither linked. The
// rail's Connections (what Relay finds) lists them, folded until opened;
// linked, they're Linked work's (what Jira holds).

const connections = (page: Page) =>
  page.getByTestId('issue-rail').getByTestId('issue-connections');
const connected = (page: Page, key: string) =>
  connections(page).locator(
    `[data-testid="related-row"][data-issue-key="${key}"]`,
  );
const linkedWork = (page: Page, key: string) =>
  page
    .getByTestId('issue-rail')
    .getByTestId('issue-related')
    .locator(`[data-testid="related-row"][data-issue-key="${key}"]`);

/** Opens Connections, folded the first time. */
async function openConnections(page: Page) {
  await expect(connections(page)).toHaveAttribute('data-folded', 'true');
  await connections(page).getByTestId('issue-connections-fold').click();
  await expect(connections(page)).not.toHaveAttribute('data-folded');
}

test('an issue lists the ones that name it; Link links one, and undo takes it back', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-112');

  await expect(
    connections(page).getByTestId('issue-connections-title'),
  ).toHaveText('Connections');
  // NW-221's description names it.
  await expect(
    connections(page).getByTestId('issue-connections-count'),
  ).toHaveText('1');
  await openConnections(page);
  const row = connected(page, 'NW-221');
  await expect(row.getByTestId('related-row-label')).toHaveText(
    'Supplier invoice totals off by a cent',
  );
  await expect(row.getByTestId('related-row-reason')).toHaveText(
    'Mentions this',
  );
  // Where it names it, under it, with the key in bold.
  await row.getByTestId('related-row-fold').click();
  const place = connections(page).getByTestId('mention-row');
  await expect(place.getByTestId('mention-row-meta')).toHaveText('Description');
  await expect(place.getByTestId('mention-row-label')).toContainText(
    'with prices from the NW-112 import.',
  );
  await expect(place.locator('strong')).toHaveText('NW-112');

  await row.getByTestId('related-row-link').click();
  // A Jira link like any other: NW-221 relates to NW-112 now, Linked work's.
  await expect(row).toHaveCount(0);
  await expect(linkedWork(page, 'NW-221')).toBeVisible();

  await undo(page, 'Link NW-112: Relates to NW-221');
  await expect(row.getByTestId('related-row-link')).toBeVisible();
  await expect(linkedWork(page, 'NW-221')).toHaveCount(0);
});

test('Link as picks another link type, and a place opens its issue', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-204');
  await openConnections(page);
  const row = connected(page, 'NW-209');
  await row.getByTestId('related-row-fold').click();
  const place = connections(page).getByTestId('mention-row');
  await expect(place).toBeVisible();

  await row.getByTestId('related-row-link-as').click();
  await pick(page, 'blocks-nw-209');
  await expect(row).toHaveCount(0);
  await expect(linkedWork(page, 'NW-209')).toBeVisible();

  await undo(page, /NW-209/);
  await place.click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-209');
});

test('a section folded or opened stays so on other issues', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  await openConnections(page);
  const details = page.getByTestId('issue-rail').getByTestId('issue-details');
  await details.getByTestId('issue-details-fold').click();
  await expect(details).toHaveAttribute('data-folded', 'true');

  await openIssue(page, 'NW-204');
  await expect(connections(page)).not.toHaveAttribute('data-folded');
  await expect(
    page.getByTestId('issue-rail').getByTestId('issue-details'),
  ).toHaveAttribute('data-folded', 'true');
});

test('⌘K links an issue that mentions the one shown', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  await palette(page, 'Link an issue that mentions');
  await press(page, 'Enter');
  await page
    .locator('[data-testid="menu-item-issue"][data-issue-key="NW-221"]')
    .click();
  await expect(linkedWork(page, 'NW-221')).toBeVisible();
  // Linked, it's no connection any more (and NW-112 has none left to show).
  await expect(connected(page, 'NW-221')).toHaveCount(0);
});

test('mentioned: finds the issues that name a key', async ({ page }) => {
  await ready(page);
  await palette(page, 'mentioned:NW-112');
  await expect(
    page.locator('[data-testid="palette-item"][data-item-id$=":NW-221"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="palette-item"][data-item-id$=":NW-209"]'),
  ).toHaveCount(0);
});
