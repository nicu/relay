import { expect, test } from '../app';
import { palette, press, ready, show, toast } from '../helpers';

// Standup notes (docs/plans/standup.md): made from the demo's own activity,
// the Activity page's Standup view drawn as My work draws issues, copied as
// Markdown.

test('the standup is a view of My work, drawn as My work draws issues', async ({
  page,
}) => {
  await ready(page);
  await palette(page, 'Show Standup');
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('my-work-views-standup')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByTestId('activity-page')).toHaveCount(0);
  const list = page.getByTestId('list-issues');
  // Grouped by its sections first: Yesterday (or the last working day),
  // Today, Blockers; each issue with its activity as a pill.
  await expect(list.getByTestId('group-header-title')).toHaveText([
    /\S/,
    'Today',
    'Blockers',
  ]);
  const row = list.getByTestId('issue-row').first();
  await expect(row.getByTestId('issue-row-tag')).toHaveText(/\S/);
  // What blocks someone else says so, in red: NW-204 blocks Tom's NW-212.
  await expect(
    list
      .locator('[data-testid="issue-row"][data-issue-key="NW-204"]')
      .getByTestId('issue-row-blocking'),
  ).toHaveText('Blocks NW-212');

  // Nothing in the side panel until an issue is picked; then it, as on
  // My work, why it's there in its reason bar.
  await expect(page.getByTestId('activity-bucket')).toHaveCount(0);
  const key = (await row.getAttribute('data-issue-key'))!;
  await row.click();
  await expect(page.getByTestId('side-panel-switch-details')).toBeVisible();
  await expect(page.getByTestId('issue-reason')).toContainText(
    /Worked on:|In progress:|Blocked:|Finished:|Closed:|Raised:|Handed off:|Started:|Discussed:|Updated:/,
  );
  await expect(page.getByTestId('issue-panel')).toContainText(key);

  // A board too: the sections as columns, the pill on each card.
  await page.getByTestId('view-mode-switch-board').click();
  await expect(page.getByTestId('board-column-title')).toHaveText([
    /\S/,
    'Today',
    'Blockers',
  ]);
  await expect(
    page.getByTestId('issue-card').first().getByTestId('issue-card-tag'),
  ).toHaveText(/\S/);
  await page.getByTestId('view-mode-switch-list').click();

  // ⇧⌘S copies it, from anywhere.
  await show(page, 'myWork');
  await press(page, 'Mod+Shift+S');
  await expect(toast(page)).toHaveText(/^Copied standup for /);

  // My work's switch goes to Standup and back; Activity has none.
  await page.getByTestId('my-work-views-standup').click();
  await expect(list.getByTestId('issue-row').first()).toBeVisible();
  await page.getByTestId('my-work-views-my-work').click();
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await press(page, 'Mod+4');
  await expect(page.getByTestId('activity-page')).toBeVisible();
  await expect(page.getByTestId('my-work-views')).toHaveCount(0);
});
