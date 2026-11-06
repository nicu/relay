import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, openEpic, palette, press, ready, show } from '../helpers';

// The filter bar's JQL, offline (the demo never reaches Jira): answered from
// the stored copy (docs/data-layer.md › JQL).

const field = (page: Page) => page.getByTestId('issue-filter-bar-jql');
const note = (page: Page) => page.getByTestId('issue-filter-bar-note');
const jqlPill = (page: Page) =>
  page.locator('[data-testid="issue-filter-bar-pill"][data-filter-id="jql"]');

/** Runs JQL in the shown view's filter bar. */
async function runJql(page: Page, jql: string) {
  await press(page, 'Mod+Alt+F');
  await expect(field(page)).toBeFocused();
  await field(page).fill(jql);
  await press(page, 'Enter');
  await expect(field(page)).toHaveCount(0);
}

async function expectRows(page: Page, shown: string[], hidden: string[]) {
  for (const key of shown) await expect(issueRow(page, key)).toBeVisible();
  for (const key of hidden) await expect(issueRow(page, key)).toHaveCount(0);
}

test('JQL filters My work offline, with OR the field menus can’t say', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');

  await runJql(page, 'type = Story AND status = "In Progress"');
  await expect(jqlPill(page)).toContainText(
    'JQL: type = Story AND status = "In Progress"',
  );
  await expectRows(page, ['NW-118', 'NW-204'], ['NW-112', 'NW-220', 'NW-221']);

  // APP-16: either one, in one query.
  await jqlPill(page).click();
  await expect(field(page)).toHaveValue(
    'type = Story AND status = "In Progress"',
  );
  await field(page).fill('status = "In Review" OR priority = High');
  await press(page, 'Enter');
  await expectRows(page, ['NW-112', 'NW-204'], ['NW-118', 'NW-221']);

  // Its × lets everything through again.
  await jqlPill(page).getByRole('button').last().click();
  await expect(jqlPill(page)).toHaveCount(0);
  await expectRows(page, ['NW-112', 'NW-118', 'NW-221'], []);
});

test('the JQL field points at what it can’t read, and Esc keeps the query', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await runJql(page, 'type = Bug');
  await expectRows(page, ['NW-221'], ['NW-112', 'NW-127']);

  await press(page, 'Mod+Alt+F');
  await field(page).fill('type = Bug AND status in Done');
  await expect(note(page)).toContainText('Expected “(” after IN');
  await expect(page.getByTestId('filter-bar-code-mark')).toHaveText('Done');
  // Enter doesn't run it: the query in force stays.
  await press(page, 'Enter');
  await expect(field(page)).toBeVisible();
  await press(page, 'Escape');
  await expect(field(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  await expect(jqlPill(page)).toContainText('JQL: type = Bug');
  await expectRows(page, ['NW-221'], ['NW-112']);
});

test('a clause only Jira answers says so, and shows what may match', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // ⌘K finds it too.
  await palette(page, '>filter with jql');
  await press(page, 'Enter');
  await expect(field(page)).toBeFocused();
  await field(page).fill('type = Bug AND status WAS "In Progress"');
  await press(page, 'Enter');

  await expect(note(page)).toContainText('Only Jira answers');
  await expect(note(page)).toContainText('status WAS "In Progress"');
  await expect(note(page)).toContainText('can’t be reached');
  // The bugs: any of them may have been in progress.
  await expectRows(page, ['NW-221'], ['NW-112', 'NW-118']);
});
