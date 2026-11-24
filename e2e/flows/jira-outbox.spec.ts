// The outbox against Jira: a refused change in Jira's words, a move turned down
// for time, offline changes sent in order, and waiting out a rate limit.
// Against the fake Jira (e2e/fake-jira/, docs/testing.md › End to end).

import {
  API,
  expect,
  goOffline,
  goOnline,
  test,
  refreshAfter,
  inJira,
  writes,
  allSent,
  paragraph,
  thread,
} from '../fake-jira';
import {
  choose,
  writeComment,
  issueAssignee,
  issuePriority,
  issueStatus,
  openIssue,
  ready,
  sidebarStatus,
  toast,
  waiting,
} from '../helpers';

test('a change Jira refuses shows Not saved, in Jira’s words', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const path = `${API}/issue/NW-118`;
  jira.failNext({ method: 'PUT', path }, 400, [], {
    priority: 'Priority is locked while the release is frozen.',
  });
  await choose(page, issuePriority(page), 'low');

  const refused = await jira.request({ method: 'PUT', path });
  expect(refused.body).toEqual({ fields: { priority: { id: '4' } } });
  expect(refused.status).toBe(400);
  const status = sidebarStatus(page).getByTestId('sync-status');
  await expect(status).toHaveAttribute('title', '1 change refused by Jira');
  await status.click();
  await expect(
    sidebarStatus(page).getByTestId('outbox-popover-title'),
  ).toHaveText('Not saved');
  await expect(sidebarStatus(page).getByTestId('outbox-change')).toContainText(
    'Priority is locked while the release is frozen.',
  );
  // Its issue is named by its key, as every row names one.
  await expect(sidebarStatus(page).getByTestId('outbox-change-key')).toHaveText(
    'NW-118',
  );
  await expect(toast(page)).toContainText('Jira refused a change on NW-118');
  expect(inJira(jira, 'NW-118').fields.priority).toMatchObject({
    name: 'Medium',
  });
});

test('a move Jira turns down for time opens Log work at once, its reason on top', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const path = `${API}/issue/NW-118/transitions`;
  const reason = 'Please track your time spent on this issue.';
  // The known transition, then the one looked up: both turned down.
  jira.failNext({ method: 'POST', path }, 400, [reason]);
  jira.failNext({ method: 'POST', path }, 400, [reason]);
  await choose(page, issueStatus(page), 'in-review');

  const dialog = page.getByTestId('move-issue');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('move-issue-refusal')).toContainText(reason);
  // The dialog instead of the refusal's toast (the move's own Undo may show).
  await expect(page.getByTestId('toast-close')).toHaveCount(0);
  await expect(toast(page)).not.toContainText('didn’t move');
  await expect(issueStatus(page)).not.toHaveText('In Review');

  await dialog.getByTestId('worklog-fields-duration').fill('45m');
  await dialog.getByTestId('move-issue-submit').click();
  const moved = await jira.request({ method: 'POST', path }, 3);
  expect(moved.status).toBe(204);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('In Review');
});

test('offline, changes wait; back online, they reach Jira in order', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await goOffline(app);
  const writesBefore = writes(jira).length;

  await choose(page, issuePriority(page), 'low');
  await writeComment(page, 'Picking this up after the release');
  await choose(page, issueStatus(page), 'in-review');
  await expect(waiting(page)).toHaveText('3');
  expect(writes(jira)).toHaveLength(writesBefore);

  await goOnline(app, page);
  await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/transitions`,
  });
  await allSent(page);
  expect(
    writes(jira)
      .slice(writesBefore)
      .map((write) => [write.method, write.path, write.body]),
  ).toEqual([
    ['PUT', `${API}/issue/NW-118`, { fields: { priority: { id: '4' } } }],
    [
      'POST',
      `${API}/issue/NW-118/comment`,
      { body: paragraph('Picking this up after the release') },
    ],
    [
      'POST',
      `${API}/issue/NW-118/transitions`,
      { transition: { id: 'to-10001' } },
    ],
  ]);
  const issue = inJira(jira, 'NW-118');
  expect(issue.fields.priority).toMatchObject({ name: 'Low' });
  expect(issue.fields.status).toMatchObject({ name: 'In Review' });
  expect(thread(jira, 'NW-118').at(-1)).toBe(
    'Picking this up after the release',
  );
  await expect(issueStatus(page)).toHaveText('In Review');
  await expect(issuePriority(page)).toHaveText('Low');
});

test('turned away for too many requests, a change waits out the pause, Try now too, and goes by itself', async ({
  page,
  jira,
}) => {
  // Jira's pause is at least 30 seconds (jira/rate-limit.ts).
  test.slow();
  await ready(page);
  await openIssue(page, 'NW-220');
  const path = `${API}/issue/NW-220/assignee`;
  jira.rateLimitNext({ method: 'PUT', path }, 0);
  await choose(page, issueAssignee(page), 'sam-okafor');
  const limited = await jira.request({ method: 'PUT', path });
  expect(limited.status).toBe(429);
  await expect(waiting(page)).toHaveText('1');
  // Waiting, not refused: everything to Jira is paused.
  await expect(sidebarStatus(page).getByTestId('sync-status')).toHaveAttribute(
    'title',
    'Jira is rate limiting Relay. Sync resumes on its own.',
  );

  await sidebarStatus(page).getByTestId('sync-status').click();
  await sidebarStatus(page).getByTestId('outbox-popover-try-now').click();
  // Try now doesn't cut the pause short: still paused, still waiting,
  // nothing more sent (a push it let through goes at once).
  await expect(sidebarStatus(page).getByTestId('sync-status')).toHaveAttribute(
    'title',
    'Jira is rate limiting Relay. Sync resumes on its own.',
  );
  await expect(waiting(page)).toHaveText('1');
  expect(jira.received({ method: 'PUT', path })).toHaveLength(1);
  const sent = await jira.request({ method: 'PUT', path }, 2, 45_000);
  expect(sent.body).toEqual({ accountId: 'demo-sam' });
  expect(sent.status).toBe(204);
  await refreshAfter(jira, 'NW-220', sent);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.assignee).toMatchObject({
    accountId: 'demo-sam',
  });
});
