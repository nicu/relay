// Settings as a page (docs/settings.md › Opening it): a tab of its own,
// named after its section, the sidebar its sections with Back to app and
// the search, as Linear's.

import { expect, test } from '../app';
import { palette, press, ready, show, shownTab } from '../helpers';

test('Settings opens in its own tab, swaps the sidebar for its sections, and Back to app closes it', async ({
  page,
}) => {
  await ready(page);
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);

  // ⌘,: a new tab on Settings, named after its section.
  await press(page, 'Mod+,');
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › General',
  );
  // The app's sidebar gives way to Back to app, the search and the sections.
  await expect(page.getByTestId('sidebar')).toBeHidden();
  await expect(page.getByTestId('settings-back')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Search settings' }),
  ).toBeFocused();

  // A section is a page: the tab follows it, and back returns.
  await page
    .locator('[data-testid="settings-nav-item"][data-section-id="jira"]')
    .click();
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Settings › Jira');
  await page.getByTestId('history-nav-back').click();
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › General',
  );

  // ⌘K's row for a setting goes to the same tab, not another.
  await palette(page, 'Worklog steps');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › Timesheet',
  );

  // Back to app: the tab opened for Settings closes, Inbox shows again.
  await page.getByTestId('settings-back').click();
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
  await expect(page.getByTestId('sidebar')).toBeVisible();
});

test('Esc on a settings page clears its search, then goes back to the app', async ({
  page,
}) => {
  await ready(page);
  await press(page, 'Mod+,');
  const search = page.getByRole('textbox', { name: 'Search settings' });
  await search.fill('theme');
  await expect(page.getByTestId('settings-result').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-back')).toBeHidden();
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
});

test('a search lists its sections, groups and rows in the sidebar, and a pick shows the row on its page', async ({
  page,
}) => {
  await ready(page);
  await press(page, 'Mod+,');
  const search = page.getByRole('textbox', { name: 'Search settings' });
  await search.fill('worklog steps');
  // The sections give way to what was found: Timesheet, then its row.
  await expect(page.getByTestId('settings-nav-item')).toHaveCount(0);
  const section = page.locator(
    '[data-testid="settings-result"][data-result-kind="section"]',
  );
  await expect(section.first()).toHaveAttribute('data-section-id', 'timesheet');
  const row = page.locator(
    '[data-testid="settings-result"][data-result-kind="row"]',
  );
  await row.first().click();
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › Timesheet',
  );
  await expect(
    page.locator(
      `[data-setting-row="${await row.first().getAttribute('data-row-id')}"]`,
    ),
  ).toBeInViewport();
  // The search stays until cleared; then the sections are back.
  await expect(search).toHaveValue('worklog steps');
  await search.fill('');
  await expect(page.getByTestId('settings-nav-item').first()).toBeVisible();
});

test('Rules, Errors and the other pages that live in Settings show its sidebar, and Back to app leaves them', async ({
  page,
}) => {
  await ready(page);
  // Rules from where it always opened: in Settings now, lit under Automation.
  await show(page, 'rules');
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › Rules',
  );
  await expect(page.getByTestId('sidebar')).toBeHidden();
  const item = (id: string) =>
    page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);
  await expect(item('rules')).toHaveAttribute('aria-current', /.+/);

  // Its sidebar goes to the others, and to a section. (Errors and
  // Captures are listed only once they hold something.)
  await item('playbooks').click();
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Playbooks',
  );
  await expect(shownTab(page)).toHaveAttribute(
    'aria-label',
    'Settings › Playbooks',
  );
  await item('jira').click();
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Settings › Jira');

  // A search finds a page by its name or its group.
  const search = page.getByRole('textbox', { name: 'Search settings' });
  await search.fill('automation');
  const playbooks = page.locator(
    '[data-testid="settings-result"][data-section-id="playbooks"]',
  );
  await playbooks.click();
  await expect(page.getByTestId('playbooks-page')).toBeVisible();

  // Back to app: the page before Settings, the app's sidebar again.
  await page.getByTestId('settings-back').click();
  await expect(shownTab(page)).toHaveAttribute('aria-label', 'Inbox');
  await expect(page.getByTestId('sidebar')).toBeVisible();
});
