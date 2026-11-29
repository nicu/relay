// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { data, ME, NOW, READER, toolHarness, WRITER } from './harness';
import { createMcpRequestQueries } from '../../data/mcp-request-queries';

const READ_ONLY = /may only read in Relay/;

const comment = (id: string, authorId: string, body = 'Hello') => ({
  id,
  issue_key: 'NW-1',
  author_id: authorId,
  author_name: authorId === ME.id ? ME.name : 'Someone Else',
  author_avatar: null,
  body_md: body,
  created_at: 1,
  updated_at: 1,
});

const worklog = (id: string, authorId: string) => ({
  id,
  issue_key: 'NW-1',
  author_id: authorId,
  author_name: authorId === ME.id ? ME.name : 'Someone Else',
  author_avatar: null,
  started_at: NOW - 3_600_000,
  seconds: 3600,
  comment: null,
});

describe('an issue the app has not stored', () => {
  it('says how to fetch it, in lower or upper case', async () => {
    const { call } = toolHarness();
    const result = await call('transition_issue', {
      key: 'nw-404',
      status: 'Done',
    });
    expect(result).toEqual({
      ok: false,
      error:
        "NW-404 isn't stored locally. Find it with search_issues, or, when Jira searches are allowed, fetch it with search_jira (`key = NW-404`), then try again.",
    });
  });

  it('answers the same from a read', async () => {
    const { call } = toolHarness();
    const result = await call('get_issue', { key: 'NW-404' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/NW-404 isn't stored locally/);
  });
});

describe('transition_issue', () => {
  const asks = {
    fields: [
      { id: 'customfield_1', name: 'Resolution', kind: 'text', required: true },
    ],
    worklog: 'none',
  };

  it('runs the app’s own move, with the status resolved by name', async () => {
    const { addIssue, call, ran } = toolHarness({
      commands: { 'issues.move': { state: 'moved' } },
    });
    addIssue('NW-1');
    const answer = data(
      await call('transition_issue', { key: 'nw-1', status: 'in review' }),
    );
    expect(answer).toMatchObject({
      status: 'done',
      message: 'Done: Move NW-1 to In Review.',
      local: { key: 'NW-1' },
    });
    expect(answer.jira).toMatch(/syncs to Jira in the background/);
    expect(ran).toEqual([
      { id: 'issues.move', params: { key: 'NW-1', statusId: 'review' } },
    ]);
  });

  it('passes the screen’s answers by name, and the time to log first', async () => {
    const { addIssue, call, ran } = toolHarness({
      commands: { 'issues.move': { state: 'moved' } },
    });
    addIssue('NW-1');
    await call('transition_issue', {
      key: 'NW-1',
      status: 'In Review',
      fields: { Resolution: 'Fixed' },
      time: '1h',
      logFirst: true,
      approves: 'ask-1',
    });
    expect(ran[0]).toEqual({
      id: 'issues.move',
      params: {
        key: 'NW-1',
        statusId: 'review',
        named: { Resolution: 'Fixed' },
        logFirst: { startedAt: NOW, seconds: 3600 },
        approves: 'ask-1',
      },
    });
  });

  it('says what the screen wants when the move comes back asking', async () => {
    const { addIssue, call } = toolHarness({
      commands: {
        'issues.move': {
          state: 'asks',
          to: { id: 'review', name: 'In Review' },
          asks,
          missing: ['Resolution'],
        },
      },
    });
    addIssue('NW-1');
    const result = await call('transition_issue', {
      key: 'NW-1',
      status: 'In Review',
    });
    expect(result).toEqual({
      ok: false,
      error:
        'Moving NW-1 to In Review needs Resolution. Send them in `fields` and `time`.',
    });
  });

  it('refuses a move the workflow no longer offers', async () => {
    const { addIssue, call } = toolHarness({
      commands: { 'issues.move': { state: 'gone' } },
    });
    addIssue('NW-1');
    const result = await call('transition_issue', {
      key: 'NW-1',
      status: 'In Review',
    });
    expect(!result.ok && result.error).toMatch(/no longer moves NW-1/);
  });

  it('names where it can go, for a status it can not reach', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    const result = await call('transition_issue', {
      key: 'NW-1',
      status: 'Shipped',
    });
    expect(!result.ok && result.error).toBe(
      "NW-1 can't move to “Shipped” from To Do. It can move to: In Review.",
    );
  });

  it('changes nothing when the issue is already there', async () => {
    const { addIssue, call, ran } = toolHarness();
    addIssue('NW-1');
    const answer = data(
      await call('transition_issue', { key: 'NW-1', status: 'to do' }),
    );
    expect(answer).toEqual({
      status: 'done',
      message: 'Nothing to change: NW-1 is already To Do.',
    });
    expect(ran).toEqual([]);
  });

  it('refuses a read-only client before it looks at anything', async () => {
    const { call } = toolHarness();
    const result = await call(
      'transition_issue',
      { key: 'NW-404', status: 'Done' },
      READER,
    );
    expect(!result.ok && result.error).toMatch(READ_ONLY);
  });
});

describe('a write waiting for approval', () => {
  const ask = () => {
    const harness = toolHarness({
      askFirst: true,
      commands: { 'issues.moveAsks': { state: 'unknown', asks: null } },
    });
    harness.addIssue('NW-1');
    return harness;
  };

  it('stores the call and changes nothing yet', async () => {
    const { call, requests } = ask();
    const answer = data(
      await call('add_comment', { key: 'NW-1', body: 'Looks good' }),
    );
    expect(answer).toMatchObject({
      status: 'pending',
      requestId: 'request-1',
    });
    expect(answer.message).toMatch(/Nothing changed yet: Comment on NW-1/);
    expect(requests.get('request-1')).toMatchObject({
      tool: 'add_comment',
      status: 'pending',
      summary: 'Comment on NW-1: “Looks good”',
      call: {
        mutation: 'issueCommentAdd',
        params: { key: 'NW-1', body: 'Looks good' },
      },
    });
    const issue = data(await call('get_issue', { key: 'NW-1' }));
    expect(issue.comments).toEqual([]);
  });

  it('waits in Relay’s review with the change sets, never Inbox', async () => {
    const { call, requests, rules, announced } = ask();
    const answer = data(
      await call('add_comment', { key: 'NW-1', body: 'Looks good' }),
    );
    expect(answer.message).toMatch(/approval in Relay's review/);
    expect(answer.message).not.toMatch(/Inbox/);
    expect(announced.flat()).toContain('mcp_requests');
    expect(announced.flat()).not.toEqual(
      expect.arrayContaining(['inbox_state']),
    );
    expect(announced.flat()).not.toContain('rule_asks');
    const review = createMcpRequestQueries({ requests, rules, now: () => NOW });
    expect(review.mcpRequests({}).data).toMatchObject([
      {
        id: 'request-1',
        tool: 'add_comment',
        summary: 'Comment on NW-1: “Looks good”',
        args: { key: 'NW-1', body: 'Looks good' },
      },
    ]);
    expect(review.mcpRequests({}).data[0]).not.toHaveProperty('call');
  });

  it('an approval’s undo puts it back in the review, opened on it', async () => {
    const { call, mutations } = ask();
    await call('add_comment', { key: 'NW-1', body: 'Looks good' });
    const plan = mutations.mcpRequestApprove.undoable?.({ id: 'request-1' });
    expect(plan?.afterUndo).toEqual({
      id: 'changes.review',
      params: { id: 'request-1' },
    });
  });

  it('lets a client change its own comment while Jira hasn’t got it, but asks for one Jira has', async () => {
    const harness = toolHarness({
      askFirst: true,
      commands: { 'issues.moveAsks': { state: 'unknown', asks: null } },
    });
    harness.addIssue('NW-1', {}, { comments: [comment('c1', ME.id)] });
    const { call, mutations } = harness;
    await call('add_comment', { key: 'NW-1', body: 'Draft words' });
    mutations.mcpRequestApprove.run({ id: 'request-1' });
    const issue = data(await call('get_issue', { key: 'NW-1' }));
    const made = (issue.comments as { id: string; pending?: boolean }[]).find(
      (one) => one.id !== 'c1',
    )!;
    expect(made.pending).toBe(true);
    // Its own, still in the outbox: no asking.
    expect(
      data(
        await call('edit_comment', { key: 'NW-1', id: made.id, body: 'Fixed' }),
      ),
    ).toMatchObject({ status: 'done' });
    // The user's comment Jira has: asks, as every Jira change does.
    expect(
      data(await call('edit_comment', { key: 'NW-1', id: 'c1', body: 'New' })),
    ).toMatchObject({ status: 'pending' });
  });

  it('reports the request to its own client only', async () => {
    const { call } = ask();
    await call('assign_issue', { key: 'NW-1', accountId: 'me' });
    expect(data(await call('get_request', { id: 'request-1' }))).toMatchObject({
      status: 'pending',
      tool: 'assign_issue',
      summary: 'Assign NW-1 to me',
    });
    const other = await call('get_request', { id: 'request-1' }, READER);
    expect(!other.ok && other.error).toMatch(/No request with id request-1/);
  });

  it('runs the stored call once approved, and says it syncs', async () => {
    const { call, mutations } = ask();
    await call('add_comment', { key: 'NW-1', body: 'Looks good' });
    mutations.mcpRequestApprove.run({ id: 'request-1' });
    const issue = data(await call('get_issue', { key: 'NW-1' }));
    expect(issue.comments).toMatchObject([{ body: 'Looks good' }]);
    const request = data(await call('get_request', { id: 'request-1' }));
    expect(request).toMatchObject({ status: 'approved' });
    expect(request.jira).toMatch(/syncs to Jira in the background/);
    expect(request).not.toHaveProperty('call');
  });
});

describe('read-only clients', () => {
  it('can not reach a Jira write through a local tool', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    const result = await call(
      'set_field',
      { key: 'NW-1', field: 'priority', value: 'High' },
      READER,
    );
    expect(!result.ok && result.error).toMatch(READ_ONLY);
    const comment = await call(
      'add_comment',
      { key: 'NW-1', body: 'Hi' },
      READER,
    );
    expect(!comment.ok && comment.error).toMatch(READ_ONLY);
  });

  it('is refused set_fields as a whole, before any field', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    const result = await call(
      'set_fields',
      { key: 'NW-1', fields: { priority: 'High' } },
      READER,
    );
    expect(!result.ok && result.error).toMatch(READ_ONLY);
  });
});

describe('draft issues', () => {
  const commands = {
    'issues.createOptions': { types: [{ id: 't1', name: 'Task' }] },
    'issues.newDraftKey': 'D-1',
  };

  it('are made, filled and listed by a read-only client', async () => {
    const { call } = toolHarness({ commands });
    const made = data(
      await call(
        'create_issue_draft',
        {
          project: 'nw',
          type: 'task',
          summary: 'Fix the login',
          fields: { priority: 'High', nope: 'x' },
        },
        READER,
      ),
    );
    expect(made).toMatchObject({
      key: 'D-1',
      status: 'draft',
      fields: {
        priority: {
          status: 'done',
          local: { key: 'D-1', field: 'priority' },
        },
        nope: { error: expect.stringMatching(/^No field "nope"/) },
      },
    });
    expect(made.note).toMatch(/only in the app/);
    const list = data(await call('list_issue_drafts', {}, READER));
    expect(list).toMatchObject({
      count: 1,
      drafts: [{ key: 'D-1', summary: 'Fix the login' }],
    });
  });

  it('names the types a project has', async () => {
    const { call } = toolHarness({ commands });
    const result = await call('create_issue_draft', {
      project: 'NW',
      type: 'Bug',
      summary: 'x',
    });
    expect(result).toEqual({
      ok: false,
      error: 'NW has no type "Bug"; it has Task.',
    });
  });

  it('change at once, without approval, for a client that may write', async () => {
    const { call, requests } = toolHarness({ commands, askFirst: true });
    await call(
      'create_issue_draft',
      { project: 'NW', type: 'Task', summary: 'One' },
      READER,
    );
    // add_comment reaches Jira on any other issue: a reader doesn't get it.
    const refused = await call(
      'add_comment',
      { key: 'D-1', body: 'Note' },
      READER,
    );
    expect(!refused.ok && refused.error).toMatch(READ_ONLY);
    const answer = data(
      await call('add_comment', { key: 'D-1', body: 'Note' }, WRITER),
    );
    expect(answer).toMatchObject({
      status: 'done',
      local: { key: 'D-1', comment: { body: 'Note' } },
    });
    expect(answer.draft).toMatch(/only in the app/);
    expect(requests.pending()).toEqual([]);
  });

  it('refuses to publish what is not a draft', async () => {
    const { call } = toolHarness();
    const result = await call('publish_issue_drafts', { keys: ['NW-1'] });
    expect(result).toEqual({ ok: false, error: 'Not drafts: NW-1.' });
  });

  it('asks before publishing, when approval is on', async () => {
    const { call } = toolHarness({ commands, askFirst: true });
    const answer = data(
      await call('publish_issue_drafts', { keys: ['d-1', 'd-2'] }),
    );
    expect(answer).toMatchObject({ status: 'pending' });
    expect(answer.message).toMatch(/Publish 2 draft issues to Jira/);
  });

  it('discards only drafts', async () => {
    const { call } = toolHarness({ commands });
    await call('create_issue_draft', {
      project: 'NW',
      type: 'Task',
      summary: 'One',
    });
    const answer = data(
      await call('discard_issue_drafts', { keys: ['d-1', 'NW-7'] }, READER),
    );
    expect(answer).toEqual({ status: 'done', discarded: ['D-1'] });
    const none = await call('discard_issue_drafts', { keys: ['NW-7'] }, READER);
    expect(none).toEqual({ ok: false, error: 'No draft keys given.' });
  });
});

describe('set_field', () => {
  it('resolves a priority by name, and names the choices otherwise', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    const done = data(
      await call('set_field', {
        key: 'NW-1',
        field: 'priority',
        value: 'high',
      }),
    );
    expect(done).toMatchObject({
      message: 'Done: Set the priority of NW-1 to High.',
      local: { key: 'NW-1', field: 'priority' },
    });
    const wrong = await call('set_field', {
      key: 'NW-1',
      field: 'priority',
      value: 'Urgent',
    });
    expect(wrong).toEqual({
      ok: false,
      error: 'No priority “Urgent” on this site. The priorities: High, Low.',
    });
  });

  it('reads a sprint from Jira only when it needs one', async () => {
    const { addIssue, call, ran } = toolHarness({
      commands: { 'issues.sprintChoices': { sprints: [] } },
    });
    addIssue('NW-1');
    const wrong = await call('set_field', {
      key: 'NW-1',
      field: 'sprint',
      value: 'Next',
    });
    expect(!wrong.ok && wrong.error).toBe(
      'No open sprint “Next” for NW-1. Its sprints: none known.',
    );
    expect(ran).toEqual([
      { id: 'issues.sprintChoices', params: { key: 'NW-1' } },
    ]);
    await call('set_field', { key: 'NW-1', field: 'sprint', value: null });
    expect(ran).toHaveLength(1);
  });

  it('takes a rich-text field by its name, and lists them when lost', async () => {
    const { addIssue, call } = toolHarness({
      richFields: [{ id: 'customfield_9', name: 'Testing instructions' }],
    });
    addIssue('NW-1');
    const wrong = await call('set_field', {
      key: 'NW-1',
      field: 'Nope',
      value: 'x',
    });
    expect(!wrong.ok && wrong.error).toMatch(
      /^No field "Nope"\. It takes summary, .*, or a rich-text field: Testing instructions\.$/,
    );
    const notText = await call('set_field', {
      key: 'NW-1',
      field: 'testing instructions',
      value: 3,
    });
    expect(!notText.ok && notText.error).toBe(
      'Testing instructions takes Markdown text, or null.',
    );
  });

  it('reads a reporter who is the user as me', async () => {
    const { addIssue, call, requests } = toolHarness({ askFirst: true });
    addIssue('NW-1');
    await call('set_field', {
      key: 'NW-1',
      field: 'reporter',
      value: ME.id,
    });
    expect(requests.get('request-1')?.summary).toBe(
      'Set the reporter of NW-1 to me',
    );
  });
});

describe('assign_issue', () => {
  it('says so when it is already there', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    expect(
      data(await call('assign_issue', { key: 'NW-1', accountId: null })),
    ).toEqual({
      status: 'done',
      message: 'Nothing to change: NW-1 is already unassigned.',
    });
  });

  it('needs Jira connected for "me"', async () => {
    const { addIssue, call } = toolHarness({ connected: false });
    addIssue('NW-1');
    expect(
      await call('assign_issue', { key: 'NW-1', accountId: 'me' }),
    ).toEqual({ ok: false, error: 'Connect Relay to Jira first.' });
  });
});

describe('comments', () => {
  const withComments = () => {
    const harness = toolHarness();
    harness.addIssue(
      'NW-1',
      {},
      { comments: [comment('c1', ME.id), comment('c2', 'other')] },
    );
    return harness;
  };

  it('changes the user’s own', async () => {
    const { call } = withComments();
    expect(
      data(await call('edit_comment', { key: 'NW-1', id: 'c1', body: 'New' })),
    ).toMatchObject({ local: { comment: { id: 'c1', body: 'New' } } });
    expect(
      data(await call('delete_comment', { key: 'NW-1', id: 'c1' })),
    ).toMatchObject({
      message: 'Done: Delete your comment on NW-1: “New”.',
      local: { key: 'NW-1', id: 'c1' },
    });
  });

  it('refuses someone else’s, and one that isn’t there', async () => {
    const { call } = withComments();
    expect(
      await call('edit_comment', { key: 'NW-1', id: 'c2', body: 'New' }),
    ).toEqual({
      ok: false,
      error: 'Only your own comments can be changed or deleted.',
    });
    expect(await call('delete_comment', { key: 'NW-1', id: 'c9' })).toEqual({
      ok: false,
      error:
        'No comment c9 on NW-1. get_issue lists its comments with their ids.',
    });
  });
});

describe('worklogs', () => {
  const withWorklogs = () => {
    const harness = toolHarness();
    harness.addIssue(
      'NW-1',
      {},
      { worklogs: [worklog('w1', ME.id), worklog('w2', 'other')] },
    );
    return harness;
  };

  it('logs a duration Jira-style, starting now', async () => {
    const { call } = withWorklogs();
    const answer = data(
      await call('add_worklog', { key: 'NW-1', duration: '1h 30m' }),
    );
    expect(answer).toMatchObject({
      message: 'Done: Log 1h 30m on NW-1.',
      local: { key: 'NW-1', worklog: { startedAt: NOW, seconds: 5400 } },
    });
  });

  it('refuses what isn’t a duration or a date', async () => {
    const { call } = withWorklogs();
    const duration = await call('add_worklog', {
      key: 'NW-1',
      duration: 'soon',
    });
    expect(!duration.ok && duration.error).toMatch(/isn't a duration/);
    const date = await call('add_worklog', {
      key: 'NW-1',
      duration: '1h',
      startedAt: 'monday',
    });
    expect(!date.ok && date.error).toMatch(/isn't a date-time/);
  });

  it('edits only the user’s own, and only with something to change', async () => {
    const { call } = withWorklogs();
    expect(await call('edit_worklog', { key: 'NW-1', id: 'w1' })).toEqual({
      ok: false,
      error: 'Give a `duration`, `startedAt` or `comment` to change.',
    });
    expect(await call('delete_worklog', { key: 'NW-1', id: 'w2' })).toEqual({
      ok: false,
      error: 'Only your own worklogs can be changed or deleted.',
    });
    expect(
      data(
        await call('edit_worklog', { key: 'NW-1', id: 'w1', duration: '2h' }),
      ),
    ).toMatchObject({
      message: 'Done: Change your 1h worklog on NW-1 to 2h.',
      local: { worklog: { id: 'w1', seconds: 7200 } },
    });
  });
});

describe('links', () => {
  it('links two issues by the site’s words, from either side', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    addIssue('NW-2');
    const answer = data(
      await call('link_issues', {
        key: 'NW-1',
        other: 'nw-2',
        relation: 'blocked by',
      }),
    );
    expect(answer).toMatchObject({
      message: 'Done: Link NW-1: Blocked by NW-2.',
      local: { key: 'NW-1' },
    });
    expect(answer.local['related' as never]).toMatchObject([
      { key: 'NW-2', relation: 'Blocked by' },
    ]);
  });

  it('names the relations a site has', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    addIssue('NW-2');
    const result = await call('link_issues', {
      key: 'NW-1',
      other: 'NW-2',
      relation: 'Friends with',
    });
    expect(!result.ok && result.error).toMatch(
      /^No relation “Friends with” on this site\. The relations: Blocked by, Blocks/,
    );
  });

  it('keeps a web link in Relay and removes it by its local id', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    const added = data(
      await call('add_web_link', {
        key: 'NW-1',
        url: 'https://example.com/spec',
        title: 'Spec',
      }),
    );
    const links = added.local['links' as never] as { id: string }[];
    expect(links).toMatchObject([{ title: 'Spec' }]);
    const kept = await call('remove_web_link', { key: 'NW-1', id: 'jira-1' });
    expect(!kept.ok && kept.error).toMatch(/Only links added in Relay/);
    expect(
      data(await call('remove_web_link', { key: 'NW-1', id: links[0].id })),
    ).toMatchObject({ local: { links: [] } });
  });
});

describe('remove_attachment', () => {
  it('names a file the issue does not have', async () => {
    const { addIssue, call } = toolHarness();
    addIssue('NW-1');
    expect(await call('remove_attachment', { key: 'NW-1', id: 'f1' })).toEqual({
      ok: false,
      error: 'NW-1 has no file f1.',
    });
  });
});

describe('find_people', () => {
  it('answers account ids, from the command', async () => {
    const { call } = toolHarness({
      commands: { 'people.search': [{ id: 'a1', name: 'Bo' }] },
    });
    expect(data(await call('find_people', { query: 'bo' }))).toEqual({
      count: 1,
      people: [{ accountId: 'a1', name: 'Bo' }],
      syncedAt: NOW,
    });
  });
});

describe("an epic's issues", () => {
  /** NW-1, an epic, with NW-2 and NW-3 in it, as its page stores them. */
  function epicWithIssues() {
    const harness = toolHarness();
    harness.addIssue('NW-1', { issue_type: 'Epic' });
    for (const key of ['NW-2', 'NW-3']) {
      harness.addIssue(key, { epic_key: 'NW-1', epic_summary: 'NW-1 summary' });
      harness.issues.joinList('epic:NW-1', key);
    }
    return harness;
  }

  it('lists every one with list_epic_issues', async () => {
    const { call } = epicWithIssues();
    const answer = data(await call('list_epic_issues', { key: 'nw-1' }));
    expect(answer.count).toBe(2);
    expect(
      (answer.issues as { key: string; status: string }[]).map(
        ({ key, status }) => [key, status],
      ),
    ).toEqual([
      ['NW-2', 'To Do'],
      ['NW-3', 'To Do'],
    ]);
  });

  it('says when the key is no epic', async () => {
    const { call } = epicWithIssues();
    const answer = data(await call('list_epic_issues', { key: 'NW-2' }));
    expect(answer.count).toBe(0);
    expect(answer.note).toMatch(/not an epic/);
  });

  it('finds them with search_issues written as JQL, saying how it read it', async () => {
    const { call } = epicWithIssues();
    const answer = data(
      await call('search_issues', { text: 'parent = NW-1' }, READER),
    );
    expect(answer.readAs).toBe('parent:NW-1');
    expect(answer.count).toBe(2);
  });
});

describe('list_comments', () => {
  const MISI = { id: 'misi', name: 'Misi Reman' };
  const TIMOTEI = { id: 'timotei', name: 'Timotei Hasas' };
  /** A comment by `by`, @-mentioning `named` first, as Jira stores it. */
  const said = (
    id: string,
    key: string,
    by: { id: string; name: string },
    named: { id: string; name: string } | null,
    text: string,
    at: number,
  ) => ({
    id,
    issue_key: key,
    author_id: by.id,
    author_name: by.name,
    author_avatar: null,
    body_md: named ? `@${named.name} ${text}` : text,
    body_adf: JSON.stringify({
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            ...(named
              ? [
                  {
                    type: 'mention',
                    attrs: { id: named.id, text: `@${named.name}` },
                  },
                ]
              : []),
            { type: 'text', text: ` ${text}` },
          ],
        },
      ],
    }),
    created_at: at,
    updated_at: at,
  });

  /** NW-2 in epic NW-1, with a reply each way; NW-3 outside it. */
  const thread = () => {
    const harness = toolHarness();
    harness.addIssue('NW-1', { issue_type: 'Epic' });
    harness.addIssue(
      'NW-2',
      { epic_key: 'NW-1' },
      {
        comments: [
          said('c1', 'NW-2', MISI, TIMOTEI, 'please check', 1),
          said('c2', 'NW-2', TIMOTEI, MISI, 'discussed it', 2),
        ],
      },
    );
    harness.addIssue(
      'NW-3',
      {},
      { comments: [said('c3', 'NW-3', TIMOTEI, null, 'Done.', 3)] },
    );
    return harness;
  };
  type Listed = {
    issue: string;
    author: string;
    mentions: string[];
    byline: string;
  }[];
  const listed = async (
    call: ReturnType<typeof toolHarness>['call'],
    args: Record<string, unknown>,
  ) => data(await call('list_comments', args, READER)).comments as Listed;

  it('lists what someone wrote, newest first, apart from who it names', async () => {
    const { call } = thread();
    expect(await listed(call, { author: 'Timotei' })).toMatchObject([
      {
        issue: 'NW-3',
        author: 'Timotei Hasas',
        mentions: [],
        byline: 'Timotei Hasas',
      },
      {
        issue: 'NW-2',
        author: 'Timotei Hasas',
        mentions: ['Misi Reman'],
        byline: 'Timotei Hasas → Misi Reman',
      },
    ]);
  });

  it('lists what mentions someone, written by others', async () => {
    const { call } = thread();
    expect(await listed(call, { mentions: 'Timotei Hasas' })).toMatchObject([
      { issue: 'NW-2', author: 'Misi Reman', mentions: ['Timotei Hasas'] },
    ]);
  });

  it('keeps to an epic, and says when there are more', async () => {
    const { call } = thread();
    expect(
      await listed(call, { author: 'Timotei', epic: 'nw-1' }),
    ).toMatchObject([{ issue: 'NW-2' }]);
    const first = data(
      await call('list_comments', { author: 'Timotei', limit: 1 }, READER),
    );
    expect([first.count, first.more]).toEqual([1, true]);
  });

  it('asks for something to narrow it by', async () => {
    const { call } = thread();
    const result = await call('list_comments', {}, READER);
    expect(!result.ok && result.error).toMatch(/at least one/);
  });
});
