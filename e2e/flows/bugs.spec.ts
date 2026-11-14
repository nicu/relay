import { expect, test } from '../app';
import { issueRow, palette, press, ready } from '../helpers';

// A project's Bugs view on the demo (src/main/demo/knowledge.ts): NW-215's
// and NW-221's fixes both changed the order totals, and NW-215 was reopened
// before it was done again. Counts from what Jira and git record.

test('a project’s Bugs: where bug fixes land, by component, and bounce-backs', async ({
  page,
}) => {
  await ready(page);
  // Sync (⌥⌘K) reads the demo repository's commits into product knowledge.
  await press(page, 'Mod+Alt+K');
  await page.getByTestId('sidebar-project').click();
  // ⌥⌘G: the layout switch's Bugs.
  await press(page, 'Mod+Alt+G');
  const view = page.getByTestId('project-bugs');
  await expect(view).toBeVisible();
  await expect(page.getByTestId('view-mode-switch-bugs')).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // The file both bugs' fixes changed, once the repository is read.
  const hotspots = view.getByTestId('bug-hotspots');
  const totals = hotspots.locator(
    '[data-testid="bug-bar"][data-bug-bar="northwind|src/orders/OrderTotals.ts"]',
  );
  await expect(totals).toContainText('2', { timeout: 60_000 });
  await expect(hotspots).toContainText('last 90 days');
  // One bug's fix alone is no hot spot.
  await expect(hotspots).not.toContainText('TrackingBadge.tsx');

  // By component: NW-215 in Orders (reopened), NW-221 in Suppliers.
  const components = view.getByTestId('bugs-by-component');
  await expect(
    components.locator('[data-testid="bug-bar"][data-bug-bar="Orders"]'),
  ).toContainText('1 · 1 reopened');
  await expect(
    components.locator('[data-testid="bug-bar"][data-bug-bar="Suppliers"]'),
  ).toContainText('1');

  // Bounce-backs are the list's rows: NW-215, with what it did.
  const nw215 = issueRow(page, 'NW-215');
  await expect(nw215.getByTestId('issue-row-tag')).toHaveText('Reopened 1×');

  // A file opens what changed it: both bugs and their commits.
  await totals.getByTestId('bug-bar-open').click();
  await expect(page.getByTestId('file-history-summary')).toContainText(
    'changed by 2 commits, naming 2 issues',
  );
  await press(page, 'Escape');

  // ⌘K: since the last release (4.1.0, 40 days ago) counts the same here.
  await palette(page, 'Bugs: Since the Last Release');
  await page.keyboard.press('Enter');
  await expect(view.getByTestId('bugs-range-release')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(hotspots).toContainText('since 4.1.0');
  await expect(totals).toContainText('2');
});
