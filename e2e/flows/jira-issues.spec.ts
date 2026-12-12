// What reaches Jira from an issue: assigning it, moving it (through a screen
// that wants fields and time), and a new issue created under Jira's key.
// Against the fake Jira (e2e/fake-jira/, docs/testing.md › End to end). A
// plain move's and its undo's requests are src/main/__tests__/flows/moves.test.ts's,
// with no window; the Move dialog's one request stays here.

import {
  API,
  expect,
  goOffline,
  goOnline,
  test,
  refreshAfter,
  inJira,
  allSent,
  paragraph,
  thread,
} from '../fake-jira';
import {
  choose,
  comment,
  writeComment,
  issueAssignee,
  issueRow,
  issueStatus,
  openIssue,
  pick,
  ready,
  show,
  sidebarStatus,
  toast,
  undo,
  waiting,
} from '../helpers';

test('assign an issue to someone else: it leaves My work, undo brings it back', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  await choose(page, issueAssignee(page), 'sam-okafor');

  const given = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220/assignee`,
  });
  expect(given.body).toEqual({ accountId: 'demo-sam' });
  await refreshAfter(jira, 'NW-220', given);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.assignee).toMatchObject({
    accountId: 'demo-sam',
  });
  await expect(issueAssignee(page)).toHaveText(/Sam Okafor/);
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-220')).toHaveCount(0);

  await undo(page, 'NW-220');
  const back = await jira.request(
    { method: 'PUT', path: `${API}/issue/NW-220/assignee` },
    2,
  );
  expect(back.body).toEqual({ accountId: 'demo-me' });
  await refreshAfter(jira, 'NW-220', back);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.assignee).toMatchObject({
    accountId: 'demo-me',
  });
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-220')).toBeVisible();
});

test('move an issue, then through a screen that wants a field and time, then undo', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await choose(page, issueStatus(page), 'in-review');

  const moved = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/transitions`,
  });
  await refreshAfter(jira, 'NW-118', moved);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('In Review');

  // Done's screen asks for a root cause, and time.
  jira.screen('10002', {
    customfield_10060: {
      required: true,
      name: 'Root cause',
      schema: {
        type: 'string',
        custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
      },
    },
    worklog: {
      required: true,
      name: 'Log Work',
      schema: { type: 'array', items: 'worklog', system: 'worklog' },
    },
  });
  await choose(page, issueStatus(page), 'done');
  const dialog = page.getByTestId('move-issue');
  await expect(dialog).toBeVisible();
  // Asked what the move needs, nothing sent yet.
  await jira.request({
    method: 'GET',
    path: `${API}/issue/NW-118/transitions`,
    where: (read) =>
      read.query.transitionId === 'to-10002' &&
      read.query.expand === 'transitions.fields',
  });
  expect(
    jira.received({ method: 'POST', path: `${API}/issue/NW-118/transitions` }),
  ).toHaveLength(1);
  await dialog
    .locator(
      '[data-testid="move-issue-field"][data-field-id="customfield_10060"]',
    )
    .fill('Copy was out of date');
  await dialog.getByTestId('worklog-fields-duration').fill('1h 30m');
  await dialog.getByTestId('move-issue-submit').click();

  const done = await jira.request(
    { method: 'POST', path: `${API}/issue/NW-118/transitions` },
    2,
  );
  // One request: the move, its field and the time.
  expect(done.body).toEqual({
    transition: { id: 'to-10002' },
    fields: { customfield_10060: 'Copy was out of date' },
    update: {
      worklog: [{ add: { started: expect.any(String), timeSpent: '90m' } }],
    },
  });
  await refreshAfter(jira, 'NW-118', done);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('Done');
  const issue = inJira(jira, 'NW-118');
  expect(issue.fields.status).toMatchObject({ id: '10002' });
  expect(issue.fields.customfield_10060).toBe('Copy was out of date');
  expect(issue.worklogs.at(-1)).toMatchObject({ timeSpentSeconds: 5400 });

  await undo(page, 'Move NW-118 to Done');
  const back = await jira.request(
    { method: 'POST', path: `${API}/issue/NW-118/transitions` },
    3,
  );
  await refreshAfter(jira, 'NW-118', back);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('In Review');
});

test('a new issue with a comment: discarded before Jira has it, undone, then created under Jira’s key', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await goOffline(app);
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty price list copy');
  // Jira decides unless someone is named: you, so it's in My work.
  // Its name, not its text: the face before it draws initials.
  await expect(page.getByTestId('new-issue-assignee')).toHaveAccessibleName(
    /^Assignee: Automatic/,
  );
  await page.getByTestId('new-issue-assignee').click();
  await pick(page, 'alex-morgan-you');
  await expect(page.getByTestId('new-issue-assignee')).toHaveAccessibleName(
    'Assignee: Alex Morgan (you)',
  );
  await page.getByTestId('new-issue-create').click();
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Empty price list copy',
  );
  await writeComment(page, 'Worth a look');
  await expect(comment(page, 'Worth a look')).toBeVisible();
  await expect(waiting(page)).toHaveText('2');

  await sidebarStatus(page).getByTestId('sync-status').click();
  const change = sidebarStatus(page)
    .getByTestId('outbox-change')
    .filter({ hasNotText: 'Worth a look' })
    .first();
  // Its actions show on hover; the popover (anchored upward) settles as its
  // heading and rows arrive and can move the row from under the pointer:
  // once it says it's offline, hover and press together until it takes.
  await expect(page.getByTestId('outbox-popover-sentence')).toHaveText(
    'Sends when you’re back online.',
  );
  const discard = change.getByRole('button', { name: 'Discard' });
  await expect(async () => {
    await change.hover();
    await discard.click({ timeout: 500 });
  }).toPass();
  await expect(toast(page)).toContainText(
    'Discarded new issue “Empty price list copy” and 1 comment',
  );
  await allSent(page);
  await undo(page, 'Empty price list copy');
  await expect(waiting(page)).toHaveText('2');
  expect(jira.received({ method: 'POST', path: `${API}/issue` })).toEqual([]);
  await show(page, 'myWork');
  const row = page
    .getByTestId('issue-row')
    .filter({ hasText: 'Empty price list copy' });
  await expect(row).toHaveAttribute('data-issue-key', /^NEW-/);
  await expect(row.getByTestId('issue-row-key')).toHaveText('New');

  await goOnline(app, page);
  const created = await jira.request({ method: 'POST', path: `${API}/issue` });
  expect(created.body).toEqual({
    fields: {
      project: { key: 'NW' },
      issuetype: { id: '101' },
      summary: 'Empty price list copy',
      assignee: { accountId: 'demo-me' },
    },
  });
  // The comment goes after it, under Jira's key.
  const posted = await jira.request({
    method: 'POST',
    path: `${API}/issue/${made}/comment`,
  });
  expect(posted.body).toEqual({ body: paragraph('Worth a look') });
  await refreshAfter(jira, made, posted);
  await allSent(page);
  await expect(row).toHaveAttribute('data-issue-key', made);
  await expect(row.getByTestId('issue-row-key')).toHaveText(made);
  // The tab's history follows it to Jira's key: back is its page under Jira's key.
  await page.getByTestId('history-nav-back').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText(made);
  await show(page, 'myWork');
  await row.click();
  await page.keyboard.press('Space');
  await expect(comment(page, 'Worth a look')).toBeVisible();
  expect(thread(jira, made)).toEqual(['Worth a look']);
  expect(inJira(jira, made).fields.summary).toBe('Empty price list copy');
});
