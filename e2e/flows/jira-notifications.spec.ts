// Run Start work from a branch's offer (docs/plans/notifications.md › Start
// work from the notification) against the fake Jira: a move whose screen
// wants time isn't made; the run says so and offers Log work and move,
// which opens the dialog Relay uses for it.

import { expect, test } from '../fake-jira';
import { cutBranch, inFront, issueStatus, openIssue, ready } from '../helpers';

test('a move that wants time: the run says so, and Log work and move opens its dialog', async ({
  app,
  page,
  folder,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-121');
  await expect(issueStatus(page)).toHaveText('To Do');
  // In Progress's screen asks for time.
  jira.screen('3', {
    worklog: {
      required: true,
      name: 'Log Work',
      schema: { type: 'array', items: 'worklog', system: 'worklog' },
    },
  });
  await inFront(app, true);
  await cutBranch(page, folder, 'nw-121-checkout');
  await page.getByTestId('notice-dialog-accept').click();

  // It waits on the user: its own dialog.
  await expect(page.getByTestId('notice-dialog-detail')).toContainText(
    'Move to In Progress failed (the move wants a worklog)',
  );
  // Not moved: nothing was sent for it.
  await expect(issueStatus(page)).toHaveText('To Do');
  await expect(page.getByTestId('notice-dialog-accept')).toContainText(
    'Log work and move',
  );
  await page.getByTestId('notice-dialog-accept').click();
  const dialog = page.getByTestId('move-issue');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('worklog-fields-duration')).toBeVisible();
});
