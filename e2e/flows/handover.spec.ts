import { expect, test } from '../app';
import {
  issueRow,
  openIssue,
  palette,
  press,
  ready,
  show,
  toast,
  undo,
} from '../helpers';

// The handover before the user's own day off (shared/handover.ts), on the
// demo: a Thursday, its seed's day off the next weekday (Friday). Waiting on
// the user: Tom (NW-204 blocks his NW-212), Sam (who handed NW-112 over for
// review) and Priya (who mentioned the user on NW-118 since they last
// commented).
const NOW = '2026-11-19T10:30';
test.use({ env: { RELAY_DEMO_NOW: NOW } });

test.beforeEach(async ({ page }) => {
  // The window's clock at the same moment as main's.
  await page.clock.setFixedTime(new Date(NOW));
  await page.reload();
  await ready(page);
});

test('before a day off, My work says who waits and the handover is posted as one step', async ({
  page,
}) => {
  await show(page, 'myWork');
  const notice = page.getByTestId('handover-notice');
  await expect(notice).toContainText(
    /^You’re off tomorrow \(.+\)\. 3 people are waiting on you\.$/,
  );

  // Prepare handover: My work grouped by who waits, each one's reason as
  // its pill, and the Handover pane in the side panel.
  await notice.getByTestId('handover-prepare').click();
  const list = page.getByTestId('list-issues');
  await expect(list.getByTestId('group-header-title')).toHaveText([
    'Others wait on you',
    'Only you',
  ]);
  await expect(
    issueRow(page, 'NW-204').getByTestId('issue-row-tag'),
  ).toHaveText(/^Blocks NW-212 \(/);
  await expect(
    issueRow(page, 'NW-112').getByTestId('issue-row-tag'),
  ).toHaveText(/asked your review$/);
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-tag'),
  ).toHaveText(/mentioned you$/);
  await expect(
    issueRow(page, 'NW-220').getByTestId('issue-row-tag'),
  ).toHaveCount(0);

  const pane = page.getByTestId('handover');
  const card = (key: string) =>
    pane.locator(`[data-testid="handover-card"][data-issue-key="${key}"]`);
  // A card per open issue, the waiting ones ticked, their comments
  // prefilled from what's stored, with a gap for what's left.
  await expect(
    pane.locator('[data-testid="handover-card"][data-ticked]'),
  ).toHaveCount(3);
  const comment = card('NW-118').getByTestId('handover-card-comment');
  await expect(comment).toHaveValue(
    /^Off .+, back .+\. .*Waiting: .+\. Left: $/,
  );
  await comment.fill(
    `${await comment.inputValue()}the copy review with design.`,
  );
  await card('NW-112').getByTestId('handover-card-tick').uncheck();
  await expect(page.getByTestId('handover-post')).toContainText(
    'Post 2 comments',
  );

  // Copy as one message, then Post: through the outbox, one undo step.
  await press(page, 'Mod+Alt+Shift+H');
  await expect(toast(page)).toHaveText('Copied 2 handover comments');
  await page.getByTestId('handover-post').click();
  await expect(toast(page)).toContainText('Posted 2 handover comments');

  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('comment').last()).toContainText(
    'the copy review with design.',
  );
  await undo(page, 'Post 2 handover comments');
  await expect(page.getByText('the copy review with design.')).toHaveCount(0);
});

test('Prepare handover runs from anywhere, by palette and shortcut', async ({
  page,
}) => {
  await palette(page, 'Prepare Handover');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await expect(page.getByTestId('handover')).toBeVisible();

  await show(page, 'inbox');
  await press(page, 'Mod+Shift+D');
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await expect(
    page.getByTestId('list-issues').getByTestId('group-header-title').first(),
  ).toHaveText('Others wait on you');
});
