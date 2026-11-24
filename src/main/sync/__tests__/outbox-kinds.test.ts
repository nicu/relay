// @vitest-environment node
// Each kind of op: how it reads, what it writes locally and takes back, what
// it sends, and the payloads real outboxes already hold.
import { ApiError } from 'jira.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxKind } from '../../../shared/data/outbox';
import { topics } from '../../../shared/data/topics';
import {
  ANA,
  DOING,
  Dropped,
  ME,
  T0,
  TODO,
  outboxHarness,
  refused,
} from './outbox-harness';

const media = vi.hoisted(() => ({ id: null as string | null }));

// The media id comes from a redirect only real requests have.
vi.mock('../../jira/attachment-writes', async (actual) => ({
  ...(await actual<typeof import('../../jira/attachment-writes')>()),
  attachmentMediaId: async () => media.id,
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  media.id = null;
});
afterEach(() => {
  vi.useRealTimers();
});

const offline = () => {
  const h = outboxHarness();
  h.world.online = false;
  return h;
};

const BLOCKS = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
const blocks = (other = 'NW-2') => ({
  type: BLOCKS,
  side: 'outward',
  other: { key: other, summary: 'Other', status: TODO, type: 'Task' },
});
const newIssue = (summary = 'New one') => ({
  projectKey: 'NW',
  type: { id: '1', name: 'Task' },
  status: TODO,
  summary,
  description: null,
  assignee: null,
  reporter: ME,
  epic: null,
});
const worklog = {
  startedAt: T0,
  seconds: 5400,
  comment: ' Worked ',
  issueSummary: 'Summary',
  epic: null,
  author: ME,
};
const file = { name: 'a.png', type: 'image/png', size: 2, author: ME };
const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const text = (words: string) =>
  doc({ type: 'paragraph', content: [{ type: 'text', text: words }] });
const shown = (id: string) =>
  doc({
    type: 'mediaSingle',
    attrs: { layout: 'align-start' },
    content: [{ type: 'media', attrs: { id, alt: 'a.png', type: 'file' } }],
  });

describe('the list of changes', () => {
  const cases: [string, OutboxKind, string, unknown, unknown, string][] = [
    [
      'new issue',
      'issue.create',
      'NEW-0000000A',
      newIssue(),
      null,
      'New issue: “New one”',
    ],
    ['file', 'attachment.add', 'local:1', file, null, 'File: a.png'],
    [
      'file gone',
      'attachment.delete',
      '5',
      null,
      { filename: 'a.png' },
      'File removed: a.png',
    ],
    ['link', 'relation.add', 'local:1', blocks(), null, 'Blocks NW-2'],
    [
      'link gone',
      'relation.delete',
      '7',
      blocks(),
      blocks(),
      'Link removed: Blocks NW-2',
    ],
    [
      'comment',
      'comment.add',
      'local:1',
      { body: ' Hi\n there ', author: ME },
      null,
      'Comment: “Hi there”',
    ],
    [
      'comment edit',
      'comment.edit',
      '9',
      { body: 'x'.repeat(60) },
      { body: '' },
      `Comment edited: “${'x'.repeat(47)}…”`,
    ],
    ['comment gone', 'comment.delete', '9', null, {}, 'Comment deleted'],
    ['move', 'transition', 'status', DOING, TODO, 'To Do → Doing'],
    [
      'move from unknown',
      'transition',
      'status',
      DOING,
      null,
      'Moved to Doing',
    ],
    ['nobody', 'assign', 'assignee', null, null, 'Unassigned'],
    ['you', 'assign', 'assignee', ME, null, 'Assigned to you'],
    ['someone', 'assign', 'assignee', ANA, null, 'Assigned to Ana'],
    ['worklog', 'worklog.add', 'local:1', worklog, null, 'Logged 1h 30m'],
    [
      'worklog edit',
      'worklog.edit',
      '9',
      { startedAt: T0, seconds: 1800 },
      null,
      'Worklog changed to 30m',
    ],
    ['worklog gone', 'worklog.delete', '9', null, null, 'Worklog deleted'],
    ['title', 'field', 'summary', 'Better', 'Old', 'Title: “Better”'],
    ['description', 'field', 'description', 'Text', null, 'Description edited'],
    ['labels', 'field', 'labels', ['a', 'b'], [], 'Labels: a, b'],
    ['no labels', 'field', 'labels', [], ['a'], 'Labels: none'],
    ['due', 'field', 'duedate', '2026-11-01', null, 'Due 2026-11-01'],
    ['no due', 'field', 'duedate', null, '2026-11-01', 'Due date removed'],
    [
      'priority',
      'field',
      'priority',
      { id: '1', name: 'High' },
      null,
      'Priority: High',
    ],
    [
      'epic',
      'field',
      'parent',
      { key: 'NW-9', summary: 'Launch' },
      null,
      'Epic: Launch',
    ],
    [
      'no epic',
      'field',
      'parent',
      null,
      { key: 'NW-9', summary: 'Launch' },
      'Epic removed',
    ],
    [
      'reporter',
      'field',
      'reporter',
      { accountId: 'ana', name: 'Ana' },
      null,
      'Reporter: Ana',
    ],
    [
      'versions',
      'field',
      'fixVersions',
      [{ versionId: '1', name: '1.0' }],
      [],
      'Fix versions: 1.0',
    ],
    [
      'sprint',
      'field',
      'customfield_1',
      { sprintId: 4, name: 'Sprint 4' },
      null,
      'Sprint: Sprint 4',
    ],
    [
      'backlog',
      'field',
      'customfield_1',
      { sprintId: null, name: '' },
      null,
      'Moved to the backlog',
    ],
    [
      'rich field',
      'field',
      'customfield_2',
      text('Steps'),
      null,
      'Testing edited',
    ],
    ['named field', 'field', 'customfield_2', 5, null, 'Testing: 5'],
    ['unnamed field', 'field', 'customfield_3', 5, null, 'customfield_3: 5'],
  ];

  it.each(cases)('%s', (_name, kind, target, payload, base, label) => {
    const h = offline();
    h.world.fieldNames.customfield_2 = 'Testing';
    h.seed('NW-1');
    h.seed('NW-2');
    h.write(kind, 'NW-1', target, payload, base);
    expect(h.outbox.status().entries[0].label).toBe(label);
  });
});

describe('fields, in the local rows', () => {
  it('a title goes to its column and the raw fields', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('field', 'NW-1', 'summary', 'Better', 'NW-1 summary');
    expect(h.issues.row('NW-1')?.summary).toBe('Better');
    expect(h.fieldsOf('NW-1').summary).toBe('Better');
  });

  it('a description goes to the details, with its ADF', () => {
    const h = offline();
    h.seed('NW-1');
    h.seedDetails('NW-1', 'Old');
    h.write('field', 'NW-1', 'description', text('New words'), null);
    expect(h.issueDetails.details('NW-1')).toMatchObject({
      description: 'New words',
      adf: text('New words'),
    });
  });

  it('a Markdown description, as older ops hold it, still shows', () => {
    const h = offline();
    h.seed('NW-1');
    h.seedDetails('NW-1', 'Old');
    h.write('field', 'NW-1', 'description', 'Plain', null);
    expect(h.issueDetails.details('NW-1')?.description).toBe('Plain');
  });

  it('a rich field goes with the details, and the raw fields when kept there', () => {
    const h = offline();
    h.seed('NW-1', { jira: { customfield_5: null } });
    h.seedDetails('NW-1');
    h.write('field', 'NW-1', 'customfield_5', text('Steps'), null);
    h.write('field', 'NW-1', 'customfield_6', text('Other'), null);
    expect(h.issueDetails.richFields('NW-1')?.values).toMatchObject({
      customfield_5: { md: 'Steps' },
      customfield_6: { md: 'Other' },
    });
    expect(h.fieldsOf('NW-1').customfield_5).toEqual(text('Steps'));
    expect(h.fieldsOf('NW-1')).not.toHaveProperty('customfield_6');
  });

  it('a rich field with no details stored stays in the raw fields', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('field', 'NW-1', 'customfield_5', text('Steps'), null);
    expect(h.fieldsOf('NW-1').customfield_5).toEqual(text('Steps'));
  });

  it('a reporter reads as Jira’s, nobody as null', () => {
    const h = offline();
    h.seed('NW-1');
    const ana = { accountId: 'ana', name: 'Ana', avatarUrl: 'a.png' };
    const id = h.write('field', 'NW-1', 'reporter', ana, null) as number;
    expect(h.fieldsOf('NW-1').reporter).toEqual({
      accountId: 'ana',
      displayName: 'Ana',
      avatarUrls: { '48x48': 'a.png' },
    });
    h.outbox.cancel(id);
    expect(h.fieldsOf('NW-1').reporter).toBeNull();
  });

  it('a field the issue’s screen lacks is undone at once, not left to retry', async () => {
    const h = outboxHarness();
    // Jira's reporter is the one the change started from.
    h.seed('NW-1', {
      jira: { reporter: { accountId: 'dan', displayName: 'Daniel' } },
    });
    const daniel = { accountId: 'dan', name: 'Daniel', avatarUrl: 'd.png' };
    h.jira.issues.editIssue.mockRejectedValueOnce(
      new ApiError('Jira said 400', 400, 'Refused', {
        errors: {
          reporter:
            "Field 'reporter' cannot be set. It is not on the appropriate screen, or unknown.",
        },
      }),
    );
    const ana = { accountId: 'ana', name: 'Ana', avatarUrl: 'a.png' };
    h.write('field', 'NW-1', 'reporter', ana, daniel);
    // A later change of the same issue isn't held behind it.
    h.write('assign', 'NW-1', 'assignee', { id: 'ana', name: 'Ana' }, null);
    await h.flush();
    expect(h.offScreen).toEqual([
      { key: 'NW-1', target: 'reporter', label: 'Reporter: Ana' },
    ]);
    expect(h.fieldsOf('NW-1').reporter).toMatchObject({ accountId: 'dan' });
    expect(h.ops()).toEqual([]);
    expect(h.jira.issues.assignIssue).toHaveBeenCalled();
    // Nothing left to fix, so nothing kept as an error.
    expect(h.errorLog.filter((line) => line.startsWith('refused'))).toEqual([]);
  });

  it('one an earlier version left failed is undone on the next push', async () => {
    const h = outboxHarness({
      before: (repo) => {
        const id = repo.add({
          issueKey: 'NW-1',
          kind: 'field',
          target: 'reporter',
          payload: { accountId: 'ana', name: 'Ana', avatarUrl: 'a.png' },
          base: null,
          origin: 'app',
          createdAt: T0,
        });
        repo.setState(id, 'failed', {
          error:
            "Field 'reporter' cannot be set. It is not on the appropriate screen, or unknown.",
        });
      },
    });
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', { id: 'ana', name: 'Ana' }, null);
    // Not inside the kick: the first comes while the account is opening,
    // before the toast's store is there.
    expect(h.offScreen).toEqual([]);
    await h.flush();
    expect(h.offScreen.map((one) => one.target)).toEqual(['reporter']);
    expect(h.ops()).toEqual([]);
    expect(h.jira.issues.assignIssue).toHaveBeenCalled();
  });

  it('another 400 on a field still waits to be fixed', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.editIssue.mockRejectedValueOnce(refused(400, 'Bad value.'));
    h.write('field', 'NW-1', 'duedate', '2026-13-40', null);
    await h.flush();
    expect(h.offScreen).toEqual([]);
    expect(h.ops().map((op) => op.state)).toEqual(['failed']);
  });

  it('fix versions read as Jira’s', () => {
    const h = offline();
    h.seed('NW-1');
    h.write(
      'field',
      'NW-1',
      'fixVersions',
      [{ versionId: '1', name: '1.0' }],
      [],
    );
    expect(h.fieldsOf('NW-1').fixVersions).toEqual([{ id: '1', name: '1.0' }]);
  });

  it('a priority keeps what Jira had with it', () => {
    const h = offline();
    h.seed('NW-1', {
      jira: { priority: { id: '3', name: 'Low', iconUrl: 'i' } },
    });
    h.write('field', 'NW-1', 'priority', { id: '1', name: 'High' }, null);
    expect(h.fieldsOf('NW-1').priority).toEqual({
      id: '1',
      name: 'High',
      iconUrl: 'i',
    });
  });

  it('a sprint keeps the closed ones', () => {
    const h = offline();
    const closed = { id: 1, name: 'Old', state: 'closed' };
    h.seed('NW-1', {
      jira: {
        customfield_1: [closed, { id: 2, name: 'Now', state: 'active' }],
      },
    });
    h.write(
      'field',
      'NW-1',
      'customfield_1',
      { sprintId: 3, name: 'Next', state: 'future' },
      null,
    );
    expect(h.fieldsOf('NW-1').customfield_1).toEqual([
      closed,
      { id: 3, name: 'Next', state: 'future' },
    ]);
  });

  it('a fix version moves it between the releases’ pages, and back', () => {
    const h = offline();
    const from = [{ versionId: '1', name: 'v4.2.0' }];
    const to = [{ versionId: '2', name: '4.3.0' }];
    h.seed('NW-1');
    h.issues.joinList('release:#4.2', 'NW-1');
    h.issues.joinList('assigned', 'NW-1');
    const releases = () => h.issues.listsHolding('NW-1', 'release:');

    const id = h.write('field', 'NW-1', 'fixVersions', to, from);
    expect(releases()).toEqual(['release:#4.3']);
    // The page it left hears of it too, and the Releases page.
    expect(h.lastChange()?.topics).toEqual(
      expect.arrayContaining([
        topics.list('release:#4.2'),
        topics.list('release:#4.3'),
        topics.list('releases'),
      ]),
    );
    h.outbox.discard(id as number);
    expect(releases()).toEqual(['release:#4.2']);
  });

  it('a fix version taken off keeps a row only a release holds', () => {
    const h = offline();
    h.seed('NW-1');
    h.issues.joinList('release:#4.2', 'NW-1');
    h.write(
      'field',
      'NW-1',
      'fixVersions',
      [],
      [{ versionId: '1', name: '4.2' }],
    );
    expect(h.issues.has('NW-1')).toBe(true);
    expect(h.issues.listsHolding('NW-1', 'release:')).toEqual(['release:#4.2']);
  });

  it('an epic moves it between the epics’ pages', () => {
    const h = offline();
    h.seed('NW-1', { epic_key: 'NW-8', epic_summary: 'Old' });
    h.issues.joinList('assigned', 'NW-1');
    h.issues.joinList('epic:NW-8', 'NW-1');
    h.write(
      'field',
      'NW-1',
      'parent',
      { key: 'NW-9', summary: 'New' },
      { key: 'NW-8', summary: 'Old' },
    );
    expect(h.issues.row('NW-1')).toMatchObject({
      epic_key: 'NW-9',
      epic_summary: 'New',
    });
    expect(h.issues.listsHolding('NW-1', 'epic:')).toEqual(['epic:NW-9']);
    expect(h.fieldsOf('NW-1').parent).toMatchObject({
      key: 'NW-9',
      fields: { summary: 'New' },
    });
    expect(h.lastChange()?.topics).toEqual([
      topics.list('epic:NW-9'),
      topics.list('epic:NW-8'),
    ]);
  });

  it('an epic’s old page keeps it when no other list would', () => {
    const h = offline();
    h.seed('NW-1', { epic_key: 'NW-8', epic_summary: 'Old' });
    h.issues.joinList('epic:NW-8', 'NW-1');
    h.write('field', 'NW-1', 'parent', null, { key: 'NW-8', summary: 'Old' });
    expect(h.issues.listsHolding('NW-1', 'epic:')).toEqual(['epic:NW-8']);
    expect(h.issues.row('NW-1')?.epic_key).toBeNull();
    expect(h.fieldsOf('NW-1').parent).toBeNull();
  });

  it('any other field is kept as it is', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('field', 'NW-1', 'customfield_7', 8, null);
    expect(h.fieldsOf('NW-1').customfield_7).toBe(8);
  });

  it('an unreadable raw payload doesn’t stop the columns', () => {
    const h = offline();
    h.seed('NW-1', { raw: 'not json' });
    h.write('field', 'NW-1', 'summary', 'Better', null);
    expect(h.issues.row('NW-1')?.summary).toBe('Better');
  });
});

describe('status and assignee, in the local rows', () => {
  it('a move keeps what Jira said of the status', () => {
    const h = offline();
    h.seed('NW-1', { jira: { status: { id: '1', iconUrl: 'i' } } });
    h.write('transition', 'NW-1', 'status', DOING, TODO);
    expect(h.fieldsOf('NW-1').status).toEqual({
      id: DOING.id,
      name: DOING.name,
      iconUrl: 'i',
      statusCategory: { key: DOING.category },
    });
  });

  it('a move with no base has nothing to put back', () => {
    const h = offline();
    h.seed('NW-1');
    h.outbox.cancel(
      h.write('transition', 'NW-1', 'status', DOING, null) as number,
    );
    expect(h.issues.row('NW-1')?.status_id).toBe(DOING.id);
  });

  it('an assignee reads as Jira’s, and goes back', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write(
      'assign',
      'NW-1',
      'assignee',
      { ...ANA, avatarUrl: 'a.png' },
      ME,
    );
    expect(h.fieldsOf('NW-1').assignee).toEqual({
      accountId: ANA.id,
      displayName: ANA.name,
      avatarUrls: { '48x48': 'a.png' },
    });
    h.outbox.cancel(id as number);
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ME.id);
    expect(h.fieldsOf('NW-1').assignee).toMatchObject({ accountId: ME.id });
  });

  it('unassigns in Jira', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', null, ANA);
    await h.flush();
    expect(h.jira.issues.assignIssue).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      accountId: null,
    });
  });
});

describe('comments', () => {
  it('shows the new one, its author and time', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', {
      body: 'Hi',
      adf: text('Hi'),
      author: { ...ME, avatarUrl: 'a.png' },
    });
    expect(h.issueDetails.commentRow('local:1')).toEqual({
      id: 'local:1',
      issue_key: 'NW-1',
      author_id: ME.id,
      author_name: ME.name,
      author_avatar: 'a.png',
      body_md: 'Hi',
      body_adf: JSON.stringify(text('Hi')),
      created_at: T0,
      updated_at: T0,
    });
  });

  it('sends its ADF, or Markdown for older ops', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', {
      body: 'Hi',
      adf: text('Rich'),
      author: ME,
    });
    h.write('comment.add', 'NW-1', 'local:2', { body: 'Plain', author: null });
    await h.flush();
    expect(h.jira.issueComments.addComment.mock.calls[0][0].body).toEqual(
      text('Rich'),
    );
    expect(h.jira.issueComments.addComment.mock.calls[1][0].body).toMatchObject(
      {
        type: 'doc',
      },
    );
  });

  const stored = (h: ReturnType<typeof outboxHarness>) =>
    h.issueDetails.putComment({
      id: '9',
      issue_key: 'NW-1',
      author_id: 'ana',
      author_name: 'Ana',
      author_avatar: null,
      body_md: 'Before',
      body_adf: JSON.stringify(text('Before')),
      created_at: 1,
      updated_at: 2,
    });

  it('an edit keeps what it replaced, and discard puts it back', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    const id = h.write('comment.edit', 'NW-1', '9', {
      body: 'After',
    }) as number;
    expect(h.op(id).base).toEqual({ body: 'Before', adf: text('Before') });
    expect(h.issueDetails.commentRow('9')).toMatchObject({
      body_md: 'After',
      body_adf: null,
      updated_at: T0,
    });
    h.outbox.discard(id);
    expect(h.issueDetails.commentRow('9')).toMatchObject({
      body_md: 'Before',
      body_adf: JSON.stringify(text('Before')),
      updated_at: T0,
    });
  });

  it('pushes an edit and a delete', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    stored(h);
    h.write('comment.edit', 'NW-1', '9', {
      body: 'After',
      adf: text('After'),
    });
    await h.flush();
    expect(h.jira.issueComments.updateComment).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '9',
      body: { body: text('After') },
    });
    h.write('comment.delete', 'NW-1', '9', null);
    await h.flush();
    expect(h.jira.issueComments.deleteComment).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '9',
    });
    expect(h.ops()).toEqual([]);
  });

  it('a delete Jira has no comment for is done', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.deleteComment.mockRejectedValueOnce(refused(404));
    h.write('comment.delete', 'NW-1', '9', null);
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('a delete Jira refuses for another reason fails', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.deleteComment.mockRejectedValueOnce(
      refused(403, 'No.'),
    );
    h.write('comment.delete', 'NW-1', '9', null);
    await h.flush();
    expect(h.ops()).toMatchObject([{ state: 'failed', error: 'No.' }]);
  });

  it('discarding a delete puts the comment back', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    const id = h.write('comment.delete', 'NW-1', '9', null) as number;
    expect(h.issueDetails.commentRow('9')).toBeNull();
    h.outbox.discard(id);
    expect(h.issueDetails.commentRow('9')?.body_md).toBe('Before');
  });

  it('won’t adopt someone else’s, or an old one', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('comment.add', 'NW-1', 'local:1', { body: 'Hi', author: ME });
    await h.flush();
    h.jira.issueComments.getComments.mockResolvedValue({
      comments: [
        {
          id: '1',
          body: text('Hi'),
          author: { accountId: ANA.id },
          created: new Date(T0).toISOString(),
        },
        {
          id: '2',
          body: text('Hi'),
          author: { accountId: ME.id },
          created: new Date(T0 - 5 * 60_000 - 1).toISOString(),
        },
      ],
    });
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(2);
  });
});

describe('worklogs', () => {
  it('shows a new one on the week and the issue', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', {
      ...worklog,
      epic: { key: 'NW-9', summary: 'Epic' },
    });
    expect(h.worklogs.row('local:1')).toMatchObject({
      issue_key: 'NW-1',
      issue_summary: 'Summary',
      epic_key: 'NW-9',
      epic_summary: 'Epic',
      started_at: T0,
      seconds: 5400,
      comment: 'Worked',
      raw: '{}',
    });
    expect(h.issueDetails.worklogRow('local:1')).toEqual({
      id: 'local:1',
      issue_key: 'NW-1',
      author_id: ME.id,
      author_name: ME.name,
      author_avatar: null,
      started_at: T0,
      seconds: 5400,
      comment: 'Worked',
    });
  });

  it('keeps what Jira answered, and takes its time when it gives one', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    const started = T0 + 60_000;
    h.jira.issueWorklogs.addWorklog.mockResolvedValueOnce({
      id: '55',
      started: new Date(started).toISOString(),
      timeSpentSeconds: 5460,
    } as never);
    h.write('worklog.add', 'NW-1', 'local:1', worklog);
    await h.flush();
    expect(h.worklogs.row('55')).toMatchObject({
      started_at: started,
      seconds: 5460,
    });
    expect(JSON.parse(h.worklogs.row('55')?.raw ?? '')).toMatchObject({
      id: '55',
    });
    expect(h.issueDetails.worklogRow('55')).toMatchObject({
      started_at: started,
      seconds: 5460,
    });
  });

  it('fails when Jira answers with no id', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueWorklogs.addWorklog.mockResolvedValueOnce({} as never);
    h.write('worklog.add', 'NW-1', 'local:1', worklog);
    await h.flush();
    expect(h.ops()).toMatchObject([
      { state: 'failed', error: 'Jira took the worklog but returned no id.' },
    ]);
    expect(h.worklogs.row('local:1')).not.toBeNull();
  });

  it('adopts by author, length and start', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueWorklogs.addWorklog.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('worklog.add', 'NW-1', 'local:1', worklog);
    await h.flush();
    h.jira.issueWorklogs.getIssueWorklog.mockResolvedValue({
      worklogs: [
        {
          id: '1',
          author: { accountId: ANA.id },
          timeSpentSeconds: 5400,
          started: new Date(T0).toISOString(),
        },
        {
          id: '2',
          author: { accountId: ME.id },
          timeSpentSeconds: 60,
          started: new Date(T0).toISOString(),
        },
        {
          id: '3',
          author: { accountId: ME.id },
          timeSpentSeconds: 5400,
          started: new Date(T0).toISOString(),
        },
      ],
    });
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueWorklogs.getIssueWorklog).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      startedAfter: T0 - 60_000,
      maxResults: 100,
    });
    expect(h.jira.issueWorklogs.addWorklog).toHaveBeenCalledTimes(1);
    expect(h.worklogs.row('3')).not.toBeNull();
  });

  it('edits both rows, moves the week, and discard puts them back', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog);
    h.repo.remove(h.ops()[0].id);
    const later = T0 + 7 * 24 * 3600_000;
    const base = { startedAt: T0, seconds: 5400, comment: 'Worked' };
    const id = h.write(
      'worklog.edit',
      'NW-1',
      'local:1',
      { startedAt: later, seconds: 60, comment: '  ' },
      base,
    ) as number;
    expect(h.worklogs.row('local:1')).toMatchObject({
      started_at: later,
      seconds: 60,
      comment: null,
    });
    expect(h.issueDetails.worklogRow('local:1')).toMatchObject({
      started_at: later,
      seconds: 60,
      comment: null,
    });
    h.outbox.discard(id);
    expect(h.worklogs.row('local:1')).toMatchObject({
      started_at: T0,
      seconds: 5400,
      comment: 'Worked',
    });
  });

  it('pushes an edit and a delete; a delete of one gone is done', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('worklog.edit', 'NW-1', '9', {
      startedAt: T0,
      seconds: 60,
      comment: null,
    });
    await h.flush();
    expect(h.jira.issueWorklogs.updateWorklog).toHaveBeenCalledWith(
      expect.objectContaining({
        issueIdOrKey: 'NW-1',
        id: '9',
        body: expect.objectContaining({ timeSpentSeconds: 60 }),
      }),
    );
    h.jira.issueWorklogs.deleteWorklog.mockRejectedValueOnce(refused(404));
    h.write('worklog.delete', 'NW-1', '9', null);
    await h.flush();
    expect(h.ops()).toEqual([]);
  });
});

describe('files', () => {
  it('shows it in the list until uploaded', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('attachment.add', 'NW-1', 'local:1', file);
    expect(h.issueDetails.attachmentRow('local:1')).toEqual({
      id: 'local:1',
      issue_key: 'NW-1',
      filename: 'a.png',
      mime_type: 'image/png',
      size: 2,
      author: ME.name,
      created_at: T0,
    });
  });

  it('adopts one with its name and size', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.files.bytes.set('local:1', new Uint8Array([1, 2]));
    h.jira.issueAttachments.addAttachment.mockRejectedValueOnce(
      new Dropped('Gone'),
    );
    h.write('attachment.add', 'NW-1', 'local:1', file);
    await h.flush();
    h.jira.fields['NW-1'].attachment = [
      {
        id: '6',
        filename: 'b.png',
        size: 2,
        created: new Date(T0).toISOString(),
      },
      {
        id: '7',
        filename: 'a.png',
        size: 2,
        mimeType: 'image/png',
        created: new Date(T0).toISOString(),
      },
    ];
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueAttachments.addAttachment).toHaveBeenCalledTimes(1);
    expect(h.issueDetails.attachmentRow('7')?.filename).toBe('a.png');
    expect(h.files.settled).toEqual([['local:1', '7', true]]);
  });

  it('deletes; a delete of one gone is done; discard puts it back', async () => {
    const h = offline();
    h.seed('NW-1');
    h.issueDetails.putAttachment({
      id: '5',
      issue_key: 'NW-1',
      filename: 'a.png',
      mime_type: 'image/png',
      size: 2,
      author: null,
      created_at: 1,
    });
    const id = h.write('attachment.delete', 'NW-1', '5', null) as number;
    expect(h.issueDetails.attachmentRow('5')).toBeNull();
    expect(h.op(id).base).toMatchObject({ filename: 'a.png' });
    h.outbox.discard(id);
    expect(h.issueDetails.attachmentRow('5')?.filename).toBe('a.png');

    h.write('attachment.delete', 'NW-1', '5', null);
    h.jira.issueAttachments.removeAttachment.mockRejectedValueOnce(
      refused(404),
    );
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issueAttachments.removeAttachment).toHaveBeenCalledWith({
      id: '5',
    });
    expect(h.ops()).toEqual([]);
  });
});

describe('rich text showing a file added in the app', () => {
  const upload = (h: ReturnType<typeof outboxHarness>) => {
    h.files.bytes.set('local:f', new Uint8Array([1, 2]));
    h.write('attachment.add', 'NW-1', 'local:f', file);
  };

  it('takes the file’s media id once it’s uploaded', async () => {
    media.id = 'media-1';
    const h = offline();
    h.seed('NW-1');
    upload(h);
    h.write('comment.add', 'NW-1', 'local:c', {
      body: '',
      adf: shown('local:f'),
      author: ME,
    });
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issueComments.addComment.mock.calls[0][0].body).toEqual(
      doc({
        type: 'mediaSingle',
        attrs: { layout: 'align-start' },
        content: [
          {
            type: 'media',
            attrs: {
              id: 'media-1',
              alt: 'a.png',
              type: 'file',
              collection: '',
            },
          },
        ],
      }),
    );
  });

  it('links to the file when Jira won’t say its media id', async () => {
    const h = offline();
    h.seed('NW-1');
    upload(h);
    h.write('field', 'NW-1', 'description', shown('local:f'), null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.editIssue).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      fields: {
        description: doc({
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'a.png',
              marks: [
                {
                  type: 'link',
                  attrs: {
                    href: 'https://acme.atlassian.net/secure/attachment/101/a.png',
                  },
                },
              ],
            },
          ],
        }),
      },
    });
  });

  it('says the file’s name when it never reached Jira', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:c', {
      body: '',
      adf: shown('local:gone'),
      author: ME,
    });
    await h.flush();
    expect(h.jira.issueComments.addComment.mock.calls[0][0].body).toEqual(
      doc({ type: 'paragraph', content: [{ type: 'text', text: 'a.png' }] }),
    );
  });

  it('goes for a rich field and a new issue’s description, not plain fields', async () => {
    const h = offline();
    h.seed('NW-1');
    upload(h);
    h.write('field', 'NW-1', 'customfield_5', shown('local:f'), null);
    h.write('issue.create', 'NEW-0000000A', 'NEW-0000000A', {
      ...newIssue(),
      description: shown('local:gone'),
    });
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.editIssue.mock.calls[0][0]).toMatchObject({
      fields: { customfield_5: { content: [{ type: 'paragraph' }] } },
    });
    expect(h.jira.issues.createIssue.mock.calls[0][0]).toMatchObject({
      fields: { description: { content: [{ type: 'paragraph' }] } },
    });
  });
});

describe('links', () => {
  it('shows on both issues, each from its side', () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.write('relation.add', 'NW-1', 'local:1', blocks());
    expect(h.fieldsOf('NW-1').issuelinks).toEqual([
      {
        id: 'local:1',
        type: BLOCKS,
        outwardIssue: {
          key: 'NW-2',
          fields: {
            summary: 'Other',
            status: {
              id: TODO.id,
              name: TODO.name,
              statusCategory: { key: TODO.category },
            },
            issuetype: { name: 'Task' },
          },
        },
      },
    ]);
    expect(h.fieldsOf('NW-2').issuelinks).toMatchObject([
      {
        id: 'local:1',
        inwardIssue: { key: 'NW-1', fields: { summary: 'NW-1 summary' } },
      },
    ]);
    expect(h.lastChange()).toEqual({
      keys: ['NW-1'],
      topics: [topics.issue('NW-2')],
    });
  });

  it('makes it in Jira, and the local link takes its id on both', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.seed('NW-2');
    h.write('relation.add', 'NW-1', 'local:1', blocks());
    await h.flush();
    expect(h.jira.issueLinks.linkIssues).toHaveBeenCalledWith({
      type: { name: 'Blocks' },
      inwardIssue: { key: 'NW-1' },
      outwardIssue: { key: 'NW-2' },
    });
    expect(h.fieldsOf('NW-1').issuelinks).toMatchObject([{ id: '101' }]);
    expect(h.fieldsOf('NW-2').issuelinks).toMatchObject([{ id: '101' }]);
    expect(h.outbox.jiraId('local:1')).toBe('101');
  });

  it('adopts one Jira has', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issueLinks.linkIssues.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('relation.add', 'NW-1', 'local:1', blocks());
    await h.flush();
    h.jira.fields['NW-1'].issuelinks = [
      { id: '88', type: { name: 'Blocks' }, outwardIssue: { key: 'NW-2' } },
    ];
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueLinks.linkIssues).toHaveBeenCalledTimes(1);
    expect(h.outbox.jiraId('local:1')).toBe('88');
  });

  it('a removal takes it off both, and discard puts it back', async () => {
    const h = offline();
    h.seed('NW-1', { jira: { issuelinks: [{ id: '7' }] } });
    h.seed('NW-2', { jira: { issuelinks: [{ id: '7' }] } });
    const id = h.write(
      'relation.delete',
      'NW-1',
      '7',
      blocks(),
      blocks(),
    ) as number;
    expect(h.fieldsOf('NW-1').issuelinks).toEqual([]);
    expect(h.fieldsOf('NW-2').issuelinks).toEqual([]);
    expect(h.lastChange()?.topics).toEqual([topics.issue('NW-2')]);
    h.outbox.discard(id);
    expect(h.fieldsOf('NW-1').issuelinks).toMatchObject([{ id: '7' }]);

    h.write('relation.delete', 'NW-1', '7', blocks(), blocks());
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issueLinks.deleteIssueLink).toHaveBeenCalledWith({
      linkId: '7',
    });
    expect(h.ops()).toEqual([]);
  });

  it('a link to an issue still waiting goes behind its create', async () => {
    const h = offline();
    const key = 'NEW-0000000A';
    h.seed('NW-1');
    h.write('relation.add', 'NW-1', 'local:1', blocks(key));
    h.write('issue.create', key, key, newIssue());
    h.jira.issues.createIssue.mockRejectedValueOnce(refused(503));
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.ops()).toMatchObject([
      { kind: 'issue.create' },
      {
        kind: 'relation.add',
        issueKey: key,
        target: 'local:1',
        createdAt: T0,
        payload: { side: 'inward', other: { key: 'NW-1' } },
      },
    ]);
    expect(h.lastChange()?.keys).toContain(key);
  });
});

describe('new issues', () => {
  const key = 'NEW-0000000A';

  it('shows as Jira would have it', () => {
    const h = offline();
    h.write('issue.create', key, key, {
      ...newIssue(),
      description: text('Words'),
      assignee: { ...ME, avatarUrl: 'a.png' },
      epic: { key: 'NW-9', summary: 'Epic' },
    });
    expect(h.issues.row(key)).toMatchObject({
      key,
      id: key,
      project_key: 'NW',
      summary: 'New one',
      status_id: TODO.id,
      issue_type: 'Task',
      epic_key: 'NW-9',
      epic_summary: 'Epic',
      assignee_id: ME.id,
      created_at: T0,
      updated_at: T0,
    });
    expect(h.fieldsOf(key)).toMatchObject({
      project: { key: 'NW' },
      issuetype: { id: '1', name: 'Task' },
      assignee: { accountId: ME.id, avatarUrls: { '48x48': 'a.png' } },
      reporter: { accountId: ME.id, avatarUrls: {} },
      parent: { key: 'NW-9', fields: { issuetype: { name: 'Epic' } } },
    });
    expect(h.issueDetails.details(key)).toMatchObject({
      description: 'Words',
      adf: text('Words'),
      syncedAt: T0,
    });
    expect(h.issues.list('assigned').map((issue) => issue.key)).toEqual([key]);
    expect(h.issues.list('involved').map((issue) => issue.key)).toEqual([key]);
    expect(h.issues.list('epic:NW-9').map((issue) => issue.key)).toEqual([key]);
  });

  it('isn’t on My work when it’s someone else’s', () => {
    const h = offline();
    h.write('issue.create', key, key, { ...newIssue(), assignee: ANA });
    expect(h.issues.list('assigned')).toEqual([]);
  });

  it('cancelling forgets it', () => {
    const h = offline();
    h.outbox.cancel(h.write('issue.create', key, key, newIssue()) as number);
    expect(h.issues.row(key)).toBeNull();
    expect(h.issueDetails.details(key)).toBeNull();
  });

  it('sends what a published draft folded in, as Jira takes it', async () => {
    const h = outboxHarness();
    h.write('issue.create', key, key, {
      ...newIssue(),
      assignee: ANA,
      epic: { key: 'NW-9', summary: 'Epic' },
      fields: {
        priority: { id: '1', name: 'High' },
        fixVersions: [{ versionId: '2', name: '2.0' }],
      },
    });
    await h.flush();
    expect(h.jira.issues.createIssue).toHaveBeenCalledWith({
      fields: {
        project: { key: 'NW' },
        issuetype: { id: '1' },
        summary: 'New one',
        assignee: { accountId: ANA.id },
        parent: { key: 'NW-9' },
        priority: { id: '1' },
        fixVersions: [{ id: '2' }],
      },
    });
    expect(h.issues.row(key)).toBeNull();
    expect(h.lastChange()?.keys).toBeDefined();
    expect(h.log).toContain('refresh NW-100');
  });

  it('adopts one with its title created since', async () => {
    const h = outboxHarness();
    h.jira.issues.createIssue.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('issue.create', key, key, newIssue());
    await h.flush();
    h.jira.issueSearch.searchIssues.mockResolvedValue({
      isLast: true,
      issues: [
        {
          id: '2',
          key: 'NW-2',
          fields: { summary: 'Other', created: new Date(T0).toISOString() },
        },
        {
          id: '3',
          key: 'NW-3',
          fields: { summary: 'New one', created: new Date(T0).toISOString() },
        },
      ],
    });
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issues.createIssue).toHaveBeenCalledTimes(1);
    expect(h.renames).toEqual([[key, 'NW-3']]);
    expect(h.issues.row('NW-3')?.id).toBe('3');
  });
});

describe('what real outboxes already hold', () => {
  // Rows written by shipped versions: these shapes can't change.
  const stored = (
    kind: OutboxKind,
    target: string,
    payload: unknown,
    base: unknown = null,
  ) => ({
    issueKey: 'NW-1',
    kind,
    target,
    payload,
    base,
    origin: 'app' as const,
    createdAt: T0,
  });

  it('pushes each, as written then', async () => {
    const h = outboxHarness({
      before: (repo) => {
        repo.add(
          stored('comment.add', 'local:1', { body: 'Old', author: null }),
        );
        repo.add(stored('field', 'description', 'Markdown', ''));
        repo.add(
          stored(
            'transition',
            'status',
            { id: '2', name: 'Doing', category: 'indeterminate' },
            null,
          ),
        );
        repo.add(
          stored('assign', 'assignee', { id: 'ana', name: 'Ana' }, null),
        );
        repo.add(
          stored('worklog.add', 'local:2', {
            startedAt: T0,
            seconds: 60,
            issueSummary: 'S',
            epic: null,
          }),
        );
        repo.add(stored('worklog.delete', '9', null, null));
        repo.add(
          stored('comment.edit', '10', { body: 'Edited' }, { body: 'Was' }),
        );
      },
    });
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DOING] };
    h.outbox.kick();
    await h.flush();

    expect(h.ops()).toEqual([]);
    expect(h.jira.issues.editIssue.mock.calls[0][0]).toMatchObject({
      fields: { description: { type: 'doc' } },
    });
    expect(h.jira.issueWorklogs.deleteWorklog).toHaveBeenCalledTimes(1);
  });

  it('writes today’s payloads as stored ever since', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', {
      body: 'Hi',
      adf: text('Hi'),
      author: ME,
    });
    const [row] = h.db
      .prepare(
        'SELECT issue_key, kind, target, payload, base, state, origin FROM outbox',
      )
      .all();
    expect(row).toEqual({
      issue_key: 'NW-1',
      kind: 'comment.add',
      target: 'local:1',
      payload: JSON.stringify({ body: 'Hi', adf: text('Hi'), author: ME }),
      base: 'null',
      state: 'queued',
      origin: 'app',
    });
  });

  it('a read of a discarded delete with a row but no details still restores', () => {
    const h = offline();
    h.seed('NW-1');
    const row = {
      id: '9',
      week: '2026-10-12',
      issue_key: 'NW-1',
      issue_summary: 'S',
      epic_key: null,
      epic_summary: null,
      started_at: T0,
      seconds: 60,
      comment: null,
      raw: '{}',
    };
    h.outbox.discard(
      h.write('worklog.delete', 'NW-1', '9', null, {
        row,
        issueRow: null,
      }) as number,
    );
    expect(h.worklogs.row('9')).toMatchObject({ seconds: 60 });
    expect(h.issueDetails.worklogRow('9')).toBeNull();
  });
});
