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
  openEpic,
  openIssue,
  palette,
  pick,
  press,
  ready,
  redo,
  ruleAsks,
  show,
  sidebarStatus,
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
    'Unknown product codes and bad currencies now show inline.',
    '@Alex Morgan can you check the unknown-product copy with design before Friday?',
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
    page.getByTestId('issue-rail').getByTestId('issue-fix-versions-value'),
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
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await goOffline(app);
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty price list copy');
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
  // Its actions show on hover; the popover settles as its rows arrive and
  // can move the row from under the pointer, so hover until they show.
  const discard = change.getByRole('button', { name: 'Discard' });
  await expect(async () => {
    await change.hover();
    await expect(discard).toBeVisible({ timeout: 500 });
  }).toPass();
  await discard.click();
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
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(made);
  await show(page, 'myWork');
  await row.click();
  await expect(comment(page, 'Worth a look')).toBeVisible();
  expect(thread(jira, made)).toEqual(['Worth a look']);
  expect(inJira(jira, made).fields.summary).toBe('Empty price list copy');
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
  const status = sidebarStatus(page).getByTestId('sync-status');
  await expect(status).toHaveAttribute('title', '1 change refused by Jira');
  await status.click();
  await expect(
    sidebarStatus(page).getByTestId('outbox-popover-title'),
  ).toHaveText('Not saved');
  await expect(sidebarStatus(page).getByTestId('outbox-change')).toContainText(
    'Priority is locked while the release is frozen.',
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

  await sidebarStatus(page).getByTestId('sync-status').click();
  await sidebarStatus(page).getByTestId('outbox-popover-try-now').click();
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
  // Try now doesn't cut the pause short.
  await page.waitForTimeout(2_000);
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

/** A file tile under the description, by its name. */
const fileTile = (page: Page, name: string) =>
  page.getByTestId('issue-attachment').filter({ hasText: name });

/** Attaches a file (text unless said) from the issue page's header, as the picker gives it. */
async function attach(
  page: Page,
  name: string,
  content: Buffer,
  mimeType = 'text/plain',
) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('issue-page-header-attach').click();
  await (await chooser).setFiles({ name, mimeType, buffer: content });
}

/** A small PNG, drawn in the window. */
const drawnPng = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(160, 100);
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no 2d context');
      g.fillStyle = '#2f6fde';
      g.fillRect(0, 0, 160, 100);
      g.fillStyle = '#ffffff';
      g.fillRect(20, 20, 120, 60);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }),
    'base64',
  );

test('attach a file from the issue page, undo takes it off Jira, redo and remove', async ({
  page,
  jira,
}) => {
  const path = `${API}/issue/NW-118/attachments`;
  const notes = Buffer.from('Unknown-product copy, checked with design.\n');
  await ready(page);
  await openIssue(page, 'NW-118');

  await attach(page, 'copy-notes.txt', notes);
  await expect(fileTile(page, 'copy-notes.txt')).toBeVisible();
  // One multipart part, the file as chosen, with the header Jira's XSRF
  // check wants.
  const sent = await jira.request({ method: 'POST', path });
  expect(sent.status).toBe(200);
  expect(sent.headers['x-atlassian-token']).toBe('no-check');
  expect(sent.headers['content-type']).toMatch(/^multipart\/form-data;/);
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);
  const [file] = inJira(jira, 'NW-118').attachments;
  expect(file).toMatchObject({
    filename: 'copy-notes.txt',
    mimeType: 'text/plain',
    size: notes.length,
  });
  expect(file.content.equals(notes)).toBe(true);

  await undo(page, 'Attach copy-notes.txt to NW-118');
  const removed = await jira.request({
    method: 'DELETE',
    path: `${API}/attachment/${file.id}`,
  });
  await refreshAfter(jira, 'NW-118', removed);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toHaveCount(0);
  expect(inJira(jira, 'NW-118').attachments).toEqual([]);

  await redo(page, 'Attach copy-notes.txt to NW-118');
  const again = await jira.request({ method: 'POST', path }, 2);
  await refreshAfter(jira, 'NW-118', again);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toBeVisible();
  const [back] = inJira(jira, 'NW-118').attachments;
  expect(back.content.equals(notes)).toBe(true);

  // Removed from its menu: Jira deletes it.
  await fileTile(page, 'copy-notes.txt').click({ button: 'right' });
  await pick(page, 'remove-file');
  const deleted = await jira.request({
    method: 'DELETE',
    path: `${API}/attachment/${back.id}`,
  });
  await refreshAfter(jira, 'NW-118', deleted);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toHaveCount(0);
  expect(inJira(jira, 'NW-118').attachments).toEqual([]);
});

test('an image attached online shows the thumbnail Jira makes of it', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const png = await drawnPng(page);

  await attach(page, 'unknown-product.png', png, 'image/png');
  const sent = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/attachments`,
  });
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);
  const [file] = inJira(jira, 'NW-118').attachments;
  expect(file).toMatchObject({ mimeType: 'image/png', size: png.length });

  // Uploaded, the tile draws Jira's thumbnail of it, asked at the tile's size
  // and with no generic icon in its place.
  const thumbnail = await jira.request({
    method: 'GET',
    path: `${API}/attachment/thumbnail/${file.id}`,
  });
  expect(thumbnail.status).toBe(200);
  expect(thumbnail.query).toMatchObject({ fallbackToDefault: 'false' });
  const image = fileTile(page, 'unknown-product.png').locator('img');
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(160);
});

test('a file removed while offline and undone never leaves Jira', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await attach(page, 'checklist.txt', Buffer.from('Release checklist.\n'));
  const sent = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/attachments`,
  });
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);

  await goOffline(app);
  await fileTile(page, 'checklist.txt').click({ button: 'right' });
  await pick(page, 'remove-file');
  await expect(fileTile(page, 'checklist.txt')).toHaveCount(0);
  await expect(waiting(page)).toHaveText('1');

  await undo(page, 'Remove checklist.txt from NW-118');
  await expect(fileTile(page, 'checklist.txt')).toBeVisible();
  await allSent(page);
  await goOnline(app, page);
  expect(jira.received({ method: 'DELETE', path: /\/attachment\// })).toEqual(
    [],
  );
  expect(inJira(jira, 'NW-118').attachments).toHaveLength(1);
});

/** A row of Related, by the other issue's key. */
const relatedRow = (page: Page, key: string) =>
  page.locator(`[data-testid="related-row"][data-issue-key="${key}"]`);

test('link a blocker, remove the link, undo: Jira has it the right way round', async ({
  page,
  jira,
}) => {
  const path = `${API}/issueLink`;
  await ready(page);
  await openIssue(page, 'NW-118');

  await page.getByTestId('issue-related-link-to-issue').click();
  await pick(page, 'blocked-by');
  await page
    .getByTestId('menu-item-issue')
    .filter({ hasText: 'NW-121' })
    .click();
  await expect(relatedRow(page, 'NW-121')).toBeVisible();
  await expect(
    page.locator('[data-testid="related-group"][data-group="Blocked by"]'),
  ).toBeVisible();

  // NW-121 blocks NW-118: made once, the right way round, nothing undone.
  const made = await jira.request({ method: 'POST', path });
  expect(made.body).toEqual({
    type: { name: 'Blocks' },
    inwardIssue: { key: 'NW-121' },
    outwardIssue: { key: 'NW-118' },
  });
  await allSent(page);
  expect(jira.received({ method: 'POST', path })).toHaveLength(1);
  expect(jira.received({ method: 'DELETE', path: /\/issueLink\// })).toEqual(
    [],
  );
  const [link] = jira.state.links;
  expect(link).toMatchObject({ inwardIssue: 'NW-121', outwardIssue: 'NW-118' });
  await expect(
    relatedRow(page, 'NW-121').getByTestId('related-row-sync'),
  ).toHaveCount(0);

  await relatedRow(page, 'NW-121').click({ button: 'right' });
  await pick(page, 'remove-link');
  const removed = await jira.request({
    method: 'DELETE',
    path: `${path}/${link.id}`,
  });
  expect(removed.body).toBeNull();
  await refreshAfter(jira, 'NW-118', removed);
  await allSent(page);
  await expect(relatedRow(page, 'NW-121')).toHaveCount(0);
  expect(jira.state.links).toEqual([]);

  await undo(page, 'Remove link from NW-118');
  const back = await jira.request({ method: 'POST', path }, 2);
  expect(back.body).toEqual(made.body);
  await allSent(page);
  await expect(relatedRow(page, 'NW-121')).toBeVisible();
  expect(jira.state.links).toEqual([
    expect.objectContaining({ inwardIssue: 'NW-121', outwardIssue: 'NW-118' }),
  ]);
});

/** The time a worklog write sends, as Jira takes it: `started` with its offset. */
const worklogBody = (seconds: number) => ({
  started: expect.stringMatching(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d{4}$/,
  ),
  timeSpentSeconds: seconds,
});

/** A week's worklogs as the app asks Jira for them. */
const WEEK_SEARCH = {
  method: 'GET',
  path: `${API}/search/jql`,
  where: (read: Received) => read.query.jql?.startsWith('worklogAuthor'),
};

/** Refresh Everything, from the palette, as a user asks for it. */
async function refreshEverything(page: Page) {
  await palette(page, 'Refresh everything');
  await press(page, 'Enter');
}

test('edit and delete a worklog, each undone, read back through what changed since', async ({
  page,
  jira,
}) => {
  // Searches bring ten worklogs inline: NW-118, NW-204 and NW-215 have more,
  // so a week holding them reads the rest another way.
  jira.inlineWorklogs(10);
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  const block = page
    .locator('[data-testid="worklog-block"][data-issue-key="NW-220"]')
    .first();
  await expect(block).toBeVisible();
  const before = await block.getByTestId('worklog-block-duration').innerText();

  // The week's first read from Jira: each of those issues' worklogs.
  await refreshEverything(page);
  await jira.request(WEEK_SEARCH);
  await jira.request({ method: 'GET', path: `${API}/issue/NW-204/worklog` });
  expect(jira.received({ path: /^\/rest\/api\/3\/worklog\// })).toEqual([]);

  await block.click({ button: 'right' });
  await pick(page, 'edit-worklog');
  await page.getByTestId('worklog-fields-duration').fill('3h 15m');
  await page.getByTestId('log-time-submit').click();
  const edited = await jira.request({
    method: 'PUT',
    path: /\/issue\/NW-220\/worklog\/\d+$/,
  });
  expect(edited.body).toEqual(worklogBody(11_700));
  const id = edited.path.split('/').at(-1);
  const worklog = () =>
    inJira(jira, 'NW-220').worklogs.find((one) => one.id === id);
  await allSent(page);
  expect(worklog()?.timeSpentSeconds).toBe(11_700);
  // Meanwhile someone makes NW-204's worklogs 7h each in Jira.
  const theirs = inJira(jira, 'NW-204').worklogs;
  for (const one of theirs) {
    one.timeSpentSeconds = 7 * 3600;
    one.updated = new Date().toISOString();
  }

  // Read again: only what changed since, site-wide, then those in full.
  await refreshEverything(page);
  await jira.request(WEEK_SEARCH, 2);
  await jira.request({ method: 'GET', path: `${API}/worklog/updated` });
  await jira.request({ method: 'GET', path: `${API}/worklog/deleted` });
  const changed = await jira.request({
    method: 'POST',
    path: `${API}/worklog/list`,
  });
  expect((changed.body as { ids: number[] }).ids.sort()).toEqual(
    [id, ...theirs.map((one) => one.id)].map(Number).sort(),
  );
  // Not each issue's worklogs again: no week's read twice. (This week's,
  // read on opening the Timesheet, holds enough of NW-204 to read it too on
  // some days, so it may read once more than the shown week.)
  const weeks = jira
    .received({ method: 'GET', path: `${API}/issue/NW-204/worklog` })
    .map((read) => read.query.startedAfter);
  expect(weeks).toEqual([...new Set(weeks)]);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(
    '3h 15m',
  );
  await expect(
    page
      .locator('[data-testid="worklog-block"][data-issue-key="NW-204"]')
      .first()
      .getByTestId('worklog-block-duration'),
  ).toHaveText('7h');

  await undo(page, /NW-220/);
  const unedited = await jira.request({ method: 'PUT', path: edited.path }, 2);
  const { started, timeSpentSeconds } = unedited.body as {
    started: string;
    timeSpentSeconds: number;
  };
  expect(unedited.body).toEqual(worklogBody(timeSpentSeconds));
  expect(timeSpentSeconds).not.toBe(11_700);
  await allSent(page);
  expect(worklog()?.timeSpentSeconds).toBe(timeSpentSeconds);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(before);

  await block.click({ button: 'right' });
  await pick(page, 'delete-worklog');
  const deleted = await jira.request({ method: 'DELETE', path: edited.path });
  expect(deleted.body).toBeNull();
  await allSent(page);
  expect(worklog()).toBeUndefined();

  await undo(page, /NW-220/);
  const restored = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-220/worklog`,
  });
  expect(restored.body).toEqual({ started, timeSpentSeconds });
  await allSent(page);
  expect(inJira(jira, 'NW-220').worklogs.at(-1)).toMatchObject({
    started,
    timeSpentSeconds,
  });
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(before);
});

test('Development shows what GitHub reports through Jira, offline first, then read again', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  // An epic's rows carry their pull request, from what's stored.
  await openEpic(page, 'NW-100');
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-pull-request'),
  ).toHaveText('#44');
  await expect(
    issueRow(page, 'NW-121').getByTestId('issue-row-pull-request'),
  ).toHaveCount(0);

  await openIssue(page, 'NW-118');
  const development = page.getByTestId('issue-development');
  const pr = development.locator(
    '[data-testid="dev-row"][data-kind="pull-request"]',
  );
  await expect(pr).toContainText('#44 NW-118 Price list error states');
  await expect(pr.getByTestId('dev-row-pill')).toHaveText('In review');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="branch"]'),
  ).toHaveText('feature/NW-118-price-list-errors');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="commits"]'),
  ).toContainText('2 commits');

  // Meanwhile the pull request is approved and merged on GitHub.
  const pullRequest = inJira(jira, 'NW-118').development?.pullRequests[0];
  if (!pullRequest) throw new Error('NW-118 has no pull request.');
  pullRequest.status = 'merged';
  delete pullRequest.review;
  await palette(page, 'Refresh issue NW-118');
  await press(page, 'Enter');
  await jira.request({
    path: '/rest/dev-status/latest/issue/detail',
    where: (read) =>
      read.query.issueId === inJira(jira, 'NW-118').id &&
      read.query.dataType === 'pullrequest',
  });
  await expect(pr.getByTestId('dev-row-pill')).toHaveText('Merged');

  // A row opens on GitHub (demo mode records the link instead).
  await pr.click();
  await expect
    .poll(() =>
      app.evaluate(() =>
        (
          globalThis as unknown as Record<
            string,
            { records(): { kind: string; target: string }[] }
          >
        ).__relayOutbound.records(),
      ),
    )
    .toContainEqual({
      kind: 'open',
      target: 'https://github.com/example/northwind/pull/44',
    });
});
