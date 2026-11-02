import type { Page } from '@playwright/test';
import {
  expect,
  goOffline,
  goOnline,
  test,
  type FakeJira,
  type Received,
} from '../fake-jira';
import {
  choose,
  inboxRow,
  issueAssignee,
  issuePriority,
  issueRow,
  issueStatus,
  openIssue,
  ready,
  ruleAsks,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

const API = '/rest/api/3';

/** The issue read again after `write` landed: the refresh after a push. */
const refreshAfter = (jira: FakeJira, key: string, write: Received) =>
  jira.request({
    method: 'POST',
    path: `${API}/issue/bulkfetch`,
    where: (read) =>
      jira.requests.indexOf(read) > jira.requests.indexOf(write) &&
      (
        (read.body as { issueIdsOrKeys?: string[] }).issueIdsOrKeys ?? []
      ).includes(key),
  });

/** What Jira holds for an issue now. */
const inJira = (jira: FakeJira, key: string) => {
  const issue = jira.state.issues.get(key);
  if (!issue) throw new Error(`Jira has no ${key}.`);
  return issue;
};

/** What the app asked Jira to change, in order: its writes, not its reads. */
const writes = (jira: FakeJira) =>
  jira.requests.filter(
    (request) =>
      request.method !== 'GET' && request.path !== `${API}/issue/bulkfetch`,
  );

/** Nothing waits for Jira any more: the title bar's count is gone. */
const allSent = (page: Page) => expect(waiting(page)).toHaveCount(0);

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
  expect(moved.body).toEqual({ transition: { id: 'to-10001' } });
  await refreshAfter(jira, 'NW-118', moved);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('In Review');
  expect(inJira(jira, 'NW-118').fields.status).toMatchObject({ id: '10001' });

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
  expect(back.body).toEqual({ transition: { id: 'to-10001' } });
  await refreshAfter(jira, 'NW-118', back);
  await allSent(page);
  await expect(issueStatus(page)).toHaveText('In Review');
  expect(inJira(jira, 'NW-118').fields.status).toMatchObject({ id: '10001' });
});

/** A comment in the thread shown, by what it says. */
const comment = (page: Page, text: string) =>
  page.getByTestId('comment').filter({ hasText: text });

/** Jira's rich text for one plain paragraph, as the editor sends it. */
const paragraph = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** The words of each comment Jira has on an issue, oldest first. */
const thread = (jira: FakeJira, key: string) =>
  inJira(jira, key).comments.map((one) =>
    JSON.stringify(one.body)
      .match(/"text":"([^"]*)"/g)
      ?.map((t) => t.slice(8, -1))
      .join(''),
  );

async function writeComment(page: Page, text: string) {
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type(text);
  await page.getByTestId('issue-composer-comment').click();
}

async function commentMenu(page: Page, text: string, item: string) {
  const mine = comment(page, text);
  await mine.hover();
  await mine.getByTestId('comment-menu').click();
  await page.getByTestId(`menu-item-${item}`).click();
}

test('comment, edit and delete, each undone, as Jira has them after each refresh', async ({
  page,
  jira,
}) => {
  const SEEDED = [
    'Card declined and 3-D Secure timeout now show inline.',
    '@Alex Morgan can you check the declined-card copy with design before Friday?',
  ];
  const path = `${API}/issue/NW-118/comment`;
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('comment')).toHaveCount(2);

  // Written, then undone: Jira deletes it.
  await writeComment(page, 'Checked the copy with design');
  const first = await jira.request({ method: 'POST', path });
  expect(first.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', first);
  await allSent(page);
  const firstId = inJira(jira, 'NW-118').comments.at(-1)?.id;
  await expect(
    comment(page, 'Checked the copy with design').getByTestId('sync-mark'),
  ).toHaveCount(0);

  await undo(page, 'Comment on NW-118');
  const unwritten = await jira.request({
    method: 'DELETE',
    path: `${path}/${firstId}`,
  });
  await refreshAfter(jira, 'NW-118', unwritten);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toHaveCount(0);
  expect(thread(jira, 'NW-118')).toEqual(SEEDED);

  // Written again, and edited: Jira's copy changes in place.
  await writeComment(page, 'Checked the copy with design');
  const second = await jira.request({ method: 'POST', path }, 2);
  await refreshAfter(jira, 'NW-118', second);
  await allSent(page);
  const id = inJira(jira, 'NW-118').comments.at(-1)?.id;

  await commentMenu(page, 'Checked the copy with design', 'edit-comment');
  const editor = comment(page, 'Checked the copy with design').getByTestId(
    'editor-comment',
  );
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Design signed off the copy');
  await page.getByTestId('text-edit-save').click();

  const edited = await jira.request({ method: 'PUT', path: `${path}/${id}` });
  expect(edited.body).toEqual({
    body: paragraph('Design signed off the copy'),
  });
  await refreshAfter(jira, 'NW-118', edited);
  await allSent(page);
  await expect(comment(page, 'Design signed off the copy')).toBeVisible();
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Design signed off the copy',
  ]);

  await undo(page, 'Edit comment on NW-118');
  const unedited = await jira.request(
    { method: 'PUT', path: `${path}/${id}` },
    2,
  );
  expect(unedited.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', unedited);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toBeVisible();
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Checked the copy with design',
  ]);

  // Deleted, then undone: Jira gets it back as a new comment.
  await commentMenu(page, 'Checked the copy with design', 'delete-comment');
  const confirm = page.getByTestId('confirm-accept');
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  const deleted = await jira.request({
    method: 'DELETE',
    path: `${path}/${id}`,
  });
  await refreshAfter(jira, 'NW-118', deleted);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toHaveCount(0);
  expect(thread(jira, 'NW-118')).toEqual(SEEDED);

  await undo(page, 'Delete comment on NW-118');
  const restored = await jira.request({ method: 'POST', path }, 3);
  expect(restored.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', restored);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toBeVisible();
  await expect(page.getByTestId('comment')).toHaveCount(3);
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Checked the copy with design',
  ]);
});

test('approve a rule’s move, undo, and the ask is back in Inbox', async ({
  page,
  folder,
  jira,
}) => {
  await ready(page);
  await ruleAsks(page, folder, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  const ask = inboxRow(page, 'NW-220');
  await ask.click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(toast(page)).toHaveText('Moved NW-220 to Done');

  const path = `${API}/issue/NW-220/transitions`;
  const moved = await jira.request({ method: 'POST', path });
  expect(moved.body).toEqual({ transition: { id: 'to-10002' } });
  await refreshAfter(jira, 'NW-220', moved);
  await allSent(page);
  await expect(ask).toHaveCount(0);
  expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '10002' });

  await undo(page, 'Move NW-220 to Done');
  const back = await jira.request({ method: 'POST', path }, 2);
  expect(back.body).toEqual({ transition: { id: 'to-3' } });
  await refreshAfter(jira, 'NW-220', back);
  await allSent(page);
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId('inbox-item-summary')).toHaveText(
    'Move to Done',
  );
  expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '3' });
});

test('approve a rule’s “add to release”: Jira gets the version’s id', async ({
  page,
  folder,
  jira,
}) => {
  await ready(page);
  await ruleAsks(page, folder, 'NW-220', {
    do: 'add_to_release',
    version: '4.2',
  });
  await inboxRow(page, 'NW-220').click();
  await page.getByRole('button', { name: 'Approve' }).click();

  const set = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220`,
  });
  // Jira takes ids: the version objects sent before were refused.
  expect(set.body).toEqual({ fields: { fixVersions: [{ id: '10201' }] } });
  expect(set.status).toBe(204);
  await refreshAfter(jira, 'NW-220', set);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.fixVersions).toMatchObject([
    { id: '10201', name: '4.2' },
  ]);
  await openIssue(page, 'NW-220');
  await expect(
    page
      .getByTestId('issue-rail')
      .getByTestId('issue-fix-versions')
      .getByRole('button'),
  ).toHaveText('4.2');
});

test('approve a rule’s “add to release” of the next unreleased version', async ({
  page,
  folder,
  jira,
}) => {
  // "Next unreleased" is Jira's first unreleased version: 4.2 here.
  await ready(page);
  await ruleAsks(page, folder, 'NW-220', {
    do: 'add_to_release',
    version: 'next_unreleased',
  });
  await inboxRow(page, 'NW-220').click();
  await page.getByRole('button', { name: 'Approve' }).click();
  const set = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220`,
  });
  expect(set.body).toEqual({ fields: { fixVersions: [{ id: '10201' }] } });
});

test('a new issue with a comment: discarded before Jira has it, undone, then created under Jira’s key', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  await goOffline(app);
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty basket copy');
  await page.getByTestId('new-issue-create').click();
  await expect(page.getByTestId('issue-title')).toHaveText('Empty basket copy');
  await writeComment(page, 'Worth a look');
  await expect(comment(page, 'Worth a look')).toBeVisible();
  await expect(waiting(page)).toHaveText('2');

  await page.getByTestId('sync-status').click();
  const change = page
    .getByTestId('outbox-change')
    .filter({ hasNotText: 'Worth a look' })
    .first();
  await change.hover();
  await change.getByRole('button', { name: 'Discard' }).click();
  await expect(toast(page)).toContainText(
    'Discarded new issue “Empty basket copy” and 1 comment',
  );
  await allSent(page);
  await undo(page, 'Empty basket copy');
  await expect(waiting(page)).toHaveText('2');
  expect(jira.received({ method: 'POST', path: `${API}/issue` })).toEqual([]);
  await show(page, 'myWork');
  const row = page
    .getByTestId('issue-row')
    .filter({ hasText: 'Empty basket copy' });
  await expect(row).toHaveAttribute('data-issue-key', /^NEW-/);
  await expect(row.getByTestId('issue-row-key')).toHaveText('New');

  await goOnline(app, page);
  const created = await jira.request({ method: 'POST', path: `${API}/issue` });
  expect(created.body).toEqual({
    fields: {
      project: { key: 'NW' },
      issuetype: { id: '101' },
      summary: 'Empty basket copy',
      assignee: { accountId: 'demo-me' },
    },
  });
  // The comment goes after it, under Jira's key.
  const posted = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-222/comment`,
  });
  expect(posted.body).toEqual({ body: paragraph('Worth a look') });
  await refreshAfter(jira, 'NW-222', posted);
  await allSent(page);
  await expect(row).toHaveAttribute('data-issue-key', 'NW-222');
  await expect(row.getByTestId('issue-row-key')).toHaveText('NW-222');
  await expect(page.getByTestId('sidebar-issue')).toContainText('NW-222');
  await row.click();
  await expect(comment(page, 'Worth a look')).toBeVisible();
  expect(thread(jira, 'NW-222')).toEqual(['Worth a look']);
  expect(inJira(jira, 'NW-222').fields.summary).toBe('Empty basket copy');
});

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
  const status = page.getByTestId('sync-status');
  await expect(status).toHaveAttribute('title', '1 change refused by Jira');
  await status.click();
  await expect(page.getByTestId('outbox-popover-title')).toHaveText(
    'Not saved',
  );
  await expect(page.getByTestId('outbox-change')).toContainText(
    'Priority is locked while the release is frozen.',
  );
  await expect(toast(page)).toContainText('Jira refused a change on NW-118');
  expect(inJira(jira, 'NW-118').fields.priority).toMatchObject({
    name: 'Medium',
  });
});

test('a comment whose answer was lost, then edited, is one comment in Jira', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const path = `${API}/issue/NW-118/comment`;
  jira.dropNext({ method: 'POST', path });
  await writeComment(page, 'Checked the copy with design');
  // Jira has it; the app never heard.
  await jira.request({ method: 'POST', path });
  expect(thread(jira, 'NW-118')).toHaveLength(3);
  await expect(waiting(page)).toHaveText('1');

  await commentMenu(page, 'Checked the copy with design', 'edit-comment');
  await comment(page, 'Checked the copy with design')
    .getByTestId('editor-comment')
    .click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Design signed off the copy');
  await page.getByTestId('text-edit-save').click();
  await expect(comment(page, 'Design signed off the copy')).toBeVisible();

  await page.getByTestId('sync-status').click();
  await page.getByTestId('outbox-popover-try-now').click();
  // It looks before sending again, and finds the one Jira took.
  await jira.request({
    method: 'GET',
    path,
    where: (read) => read.query.orderBy === '-created',
  });
  const id = inJira(jira, 'NW-118').comments.at(-1)?.id;
  const edited = await jira.request({ method: 'PUT', path: `${path}/${id}` });
  expect(edited.body).toEqual({
    body: paragraph('Design signed off the copy'),
  });
  await refreshAfter(jira, 'NW-118', edited);
  await allSent(page);
  expect(jira.received({ method: 'POST', path })).toHaveLength(1);
  expect(thread(jira, 'NW-118').slice(2)).toEqual([
    'Design signed off the copy',
  ]);
  await expect(comment(page, 'Design signed off the copy')).toHaveCount(1);
  await expect(page.getByTestId('comment')).toHaveCount(3);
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

test('turned away for too many requests, a change waits and goes on Try now', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  const path = `${API}/issue/NW-220/assignee`;
  jira.rateLimitNext({ method: 'PUT', path }, 0);
  await choose(page, issueAssignee(page), 'sam-okafor');
  const limited = await jira.request({ method: 'PUT', path });
  expect(limited.status).toBe(429);
  await expect(waiting(page)).toHaveText('1');
  // Waiting, not refused.
  await expect(page.getByTestId('sync-status')).toHaveAttribute(
    'title',
    'Sending 1 change to Jira',
  );

  await page.getByTestId('sync-status').click();
  await page.getByTestId('outbox-popover-try-now').click();
  const sent = await jira.request({ method: 'PUT', path }, 2);
  expect(sent.body).toEqual({ accountId: 'demo-sam' });
  expect(sent.status).toBe(204);
  await refreshAfter(jira, 'NW-220', sent);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.assignee).toMatchObject({
    accountId: 'demo-sam',
  });
});
