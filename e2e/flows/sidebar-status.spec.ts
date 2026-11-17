import type { Locator, Page } from '@playwright/test';
import { expect, goOffline, test, type FakeJira } from '../fake-jira';
import {
  palette,
  press,
  ready,
  show,
  sidebarStatus,
  waiting,
} from '../helpers';

// The sidebar's footer says where the app stands with Jira: quiet while all
// is in Jira, the changes waiting while offline (opening upward), then the
// errors and what waits for review, each only while there are some
// (docs/plans/shell-redesign.md › 3).

const API = '/rest/api/3';

const status = (page: Page) => sidebarStatus(page).getByTestId('sync-status');
const errors = (page: Page) => sidebarStatus(page).getByTestId('errors-status');
const review = (page: Page) => sidebarStatus(page).getByTestId('review-status');

/** A new issue in My work: one change waiting for Jira. */
async function createIssue(page: Page, summary: string) {
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill(summary);
  await page.getByTestId('new-issue-create').click();
  await expect(page.getByTestId('issue-title')).toHaveText(summary);
}

/** Refresh Everything, with Jira's search failing once: an error recorded. */
async function failedSync(page: Page, jira: FakeJira) {
  jira.failNext({ method: 'GET', path: `${API}/search/jql` }, 400, [
    'The search is down for maintenance.',
  ]);
  await palette(page, 'Refresh Everything');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Refresh Everything' })
    .first()
    .click();
  await jira.request({
    method: 'GET',
    path: `${API}/search/jql`,
    where: (request) => request.status === 400,
  });
}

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

const box = async (locator: Locator) => (await locator.boundingBox())!;

test('offline, the footer says what waits and lists it upward', async ({
  app,
  page,
}) => {
  await ready(page);
  // Quiet while all is in Jira: no badges.
  await expect(status(page)).toContainText('Synced');
  await expect(errors(page)).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);

  await goOffline(app);
  await createIssue(page, 'Empty price list copy');
  await expect(waiting(page)).toHaveText('1');
  await expect(status(page)).toHaveText('Offline · 1 waiting');

  // The list opens over the status, in the sidebar.
  await status(page).click();
  const popover = sidebarStatus(page).getByTestId('outbox-popover');
  await expect(popover).toBeVisible();
  await expect(popover.getByTestId('outbox-change')).toHaveCount(1);
  const [over, under] = [await box(popover), await box(status(page))];
  expect(over.y + over.height).toBeLessThanOrEqual(under.y);

  // A press outside closes it.
  await page
    .getByTestId('window-frame-main')
    .click({ position: { x: 4, y: 4 } });
  await expect(popover).toHaveCount(0);
});

test('the errors badge opens Errors, the review count the review', async ({
  page,
  jira,
}) => {
  await ready(page);
  await failedSync(page, jira);
  await expect(errors(page)).toBeVisible();
  await expect(errors(page).getByTestId('errors-status-count')).toHaveText('1');
  await errors(page).click();
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Errors',
  );
  // Seen: the badge goes.
  await expect(errors(page)).toHaveCount(0);

  await propose(page);
  await expect(review(page)).toContainText('1');
  await review(page).click();
  await expect(page.getByTestId('change-set-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(review(page)).toContainText('1');
});

test('on the rail the footer is one dot, its badges stacked above it', async ({
  page,
}) => {
  await ready(page);
  await propose(page);
  await expect(review(page)).toBeVisible();

  await press(page, 'Mod+\\');
  await expect(page.getByTestId('window-frame-sidebar')).toHaveClass(/rail/);
  const dot = status(page);
  // The dot alone: its label is read by assistive tech only.
  await expect(dot).toHaveAccessibleName(/Everything is in Jira/);
  expect((await box(dot)).width).toBeLessThan(
    (await box(page.getByTestId('window-frame-sidebar'))).width,
  );
  expect((await box(dot)).width).toBeLessThanOrEqual(40);
  const [badge, mark] = [await box(review(page)), await box(dot)];
  expect(badge.y + badge.height).toBeLessThanOrEqual(mark.y);
  expect(
    Math.abs(badge.x + badge.width / 2 - (mark.x + mark.width / 2)),
  ).toBeLessThan(2);

  // Back to full, the status reads in words again.
  await press(page, 'Mod+\\');
  await expect(dot.getByTestId('sync-status-label')).toContainText('Synced');
  expect((await box(dot)).width).toBeGreaterThan(40);
});

test('the sidebar closes completely, and opens again as it was', async ({
  page,
}) => {
  await ready(page);
  const sidebar = page.getByTestId('window-frame-sidebar');
  // Folded to the rail first: closing and opening keeps the rail.
  await press(page, 'Mod+\\');
  await expect(sidebar).toHaveClass(/rail/);

  await press(page, 'Mod+Alt+Shift+\\');
  await expect(sidebar).toHaveCount(0);
  // The page's card takes the room; the title row's toggle stays to bring
  // it back.
  const toggle = page.getByTestId('panel-toggle-left');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAccessibleName(/Show sidebar/);

  await toggle.click();
  await expect(sidebar).toHaveClass(/rail/);

  // From the palette too, and back the same way.
  await palette(page, 'Close Sidebar Completely');
  await page.keyboard.press('Enter');
  await expect(sidebar).toHaveCount(0);
  await palette(page, 'Close Sidebar Completely');
  await page.keyboard.press('Enter');
  await expect(sidebar).toHaveClass(/rail/);
});

test('the header switches accounts, searches and starts a new issue', async ({
  page,
}) => {
  await ready(page);
  const switcher = page.getByTestId('account-switcher');
  // The site's name and mark, its whole host in the tooltip.
  await expect(switcher).toHaveAttribute(
    'title',
    /^127\.0\.0\.1:\d+ · Switch account$/,
  );
  await expect(switcher).toContainText('127.0.0.1');
  await switcher.click();
  await expect(page.getByTestId('menu-item-add-jira-account')).toBeVisible();
  await expect(page.getByTestId('menu-item-account-settings')).toBeVisible();
  await page.getByTestId('menu-item-account-settings').click();
  await expect(page.getByTestId('settings-account')).toBeVisible();
  await page.keyboard.press('Escape');

  // Search opens the Search page, its field ready (⌘K stays the palette).
  await page.getByTestId('sidebar-search').click();
  await expect(page.getByTestId('search-query')).toBeFocused();

  await page.getByTestId('sidebar-new-issue').click();
  await expect(page.getByTestId('new-issue-summary')).toBeVisible();
});
