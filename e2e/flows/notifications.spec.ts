// Notifications (docs/plans/notifications.md): a new branch asks to run its
// playbook, as a toast while Relay is in front and a notification either
// way, the dock bouncing only while it isn't; Run Start work runs it where
// it is and Undo takes the whole run back; Inbox's badge follows its count.
// Demo mode records what the system would have shown (`outbound`).

import { expect, test } from '../app';
import {
  cutBranch,
  inFront,
  issueStatus,
  openIssue,
  outbound,
  ready,
  run,
  toast,
} from '../helpers';

const offer = 'NW-121 has a new branch, nw-121-checkout. Run “Start work”?';
/** NW-121's running timer in the sidebar. */
const running = (page: Parameters<typeof toast>[0]) =>
  page.locator(
    '[data-testid="sidebar-timer"][data-issue-key="NW-121"][data-running="true"]',
  );
const kinds = async (app: Parameters<typeof outbound>[0], kind: string) =>
  (await outbound(app))
    .filter((record) => record.kind === kind)
    .map((record) => record.target);

test('a new branch asks to start work: in front, a toast and the notification, nothing bounces', async ({
  app,
  page,
  folder,
}) => {
  await ready(page);
  await inFront(app, true);
  await cutBranch(page, folder, 'nw-121-checkout');

  await expect(toast(page)).toHaveText(offer);
  await expect(page.getByTestId('toast-action')).toContainText(
    'Run Start work',
  );
  // It asks for something: the notification too, though Relay is in front.
  expect(await kinds(app, 'notification')).toContain('Start work on NW-121?');
  expect(await kinds(app, 'attention')).toEqual([]);
});

test('away, the notification and a bounce, the toast waiting for the return', async ({
  app,
  page,
  folder,
}) => {
  await ready(page);
  await inFront(app, false);
  await cutBranch(page, folder, 'nw-121-checkout');

  expect(await kinds(app, 'notification')).toContain('Start work on NW-121?');
  expect(await kinds(app, 'attention')).toEqual(['once']);
  // Sticky: still there when the user comes back.
  await inFront(app, true);
  await expect(toast(page)).toHaveText(offer);
  await expect(page.getByTestId('toast-close')).toBeVisible();
});

test('Run Start work moves the issue and starts its timer; Undo takes the whole run back', async ({
  app,
  page,
  folder,
}) => {
  await ready(page);
  await openIssue(page, 'NW-121');
  await expect(issueStatus(page)).toHaveText('To Do');
  await inFront(app, true);
  await cutBranch(page, folder, 'nw-121-checkout');
  await expect(toast(page)).toHaveText(offer);

  // In Progress is one move away: nothing to pick, so no dialog.
  await page.getByTestId('toast-action').click();
  await expect(issueStatus(page)).toHaveText('In Progress');
  await expect(page.getByTestId('playbook-run')).toHaveCount(0);
  // Assigned to the user already: two steps done, told in one line.
  await expect(toast(page)).toHaveText('Start work on NW-121: 2 done');
  await expect(running(page)).toHaveCount(1);

  await page.getByTestId('toast-action').click();
  await expect(toast(page)).toHaveText('Undone: Start work on NW-121');
  await expect(issueStatus(page)).toHaveText('To Do');
  await expect(running(page)).toHaveCount(0);
});

test('Inbox’s badge follows its unread count, and all of Inbox when asked', async ({
  app,
  page,
}) => {
  await ready(page);
  const badge = async () => Number((await kinds(app, 'badge')).at(-1) ?? 0);
  await expect.poll(badge).toBeGreaterThan(0);

  await run(page, 'inbox.markAllRead');
  await expect.poll(badge).toBe(0);

  // All of Inbox (`needs_me`), read or not.
  await run(page, 'settings.set', { key: 'dockBadge', value: 'needs_me' });
  await expect.poll(badge).toBeGreaterThan(0);
});
