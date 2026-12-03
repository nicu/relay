import { expect, test } from '../app';
import { openIssue, pick, ready, toast, undo } from '../helpers';

// An epic's decision record (docs/plans/decision-record.md): recorded by
// hand from a comment, with no model; read through MCP (the epic's page has
// no list of them). Kept in Relay only: nothing waits for Jira.

test('record a decision from a comment, and undo it', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-112');

  const theirs = page
    .getByTestId('comment')
    .filter({ hasText: 'Design is final' });
  await theirs.hover();
  await theirs.getByTestId('comment-menu').click();
  await pick(page, 'decisions-record');

  // Prefilled from the comment: its words, its author, where it was made.
  const dialog = page.getByTestId('decision-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('decision-text')).toHaveValue(
    'Design is final, page "Supplier portal v3".',
  );
  await expect(page.getByTestId('decision-about')).toContainText(
    'Decided by Priya Nair · Comment on NW-112',
  );
  await page
    .getByTestId('decision-text')
    .fill('The supplier portal follows design v3.');
  await page.getByTestId('decision-save').click();
  await expect(dialog).toHaveCount(0);
  await expect(toast(page)).toContainText('Recorded');

  // Undo takes it back off the record.
  await undo(page, 'Record decision on NW-100');
});
