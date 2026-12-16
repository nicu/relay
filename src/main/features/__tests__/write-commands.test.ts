// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import type { WriteAlso } from '../../data/mutations';
import { registerWriteCommands } from '../write-commands';

vi.mock('electron', () => {
  throw new Error('Write commands need no Electron.');
});

type Handler = (
  params: unknown,
  origin: { window: unknown },
) => Promise<{ state: string }>;

const inWindow = { window: {} };
const headless = { window: null };

function setup(
  overrides: {
    asks?: unknown;
    transitions?: (key: string) => unknown;
    results?: (key: string) => unknown;
    pushed?: (key: string) => unknown;
    /** What `issues.routes` answers: the statuses only a route reaches. */
    routes?: unknown;
    /** What the captures folder holds to attach. */
    attachable?: (id: string) => unknown;
  } = {},
) {
  const handlers = new Map<string, Handler>();
  const writes: { name: string; params: unknown; record: boolean }[] = [];
  const review = MockIssueStatus({ id: 's2', name: 'In Review' });
  const ask = (id: string, action: unknown) => ({
    id,
    issueKey: 'A-1',
    resolvedAt: null,
    action,
  });
  const asks = [
    ask('ask:1', { do: 'transition', to: { id: 's2', name: 'In Review' } }),
    ask('ask:2', { do: 'comment', text: 'Hi' }),
    ask('ask:3', { do: 'set_field', field: 'Team', value: 'x' }),
    ask('ask:4', { do: 'add_to_release', version: '2.0' }),
    ask('ask:5', { do: 'add_to_release', version: 'next_unreleased' }),
    ask('ask:6', { do: 'playbook', playbookId: 'pb1', playbookName: 'Ship' }),
  ];
  const commandsRan: { id: string; params: unknown }[] = [];
  const versions = {
    versions: [
      { id: 'v1', name: '1.0', unreleased: false },
      { id: 'v2', name: '2.0', unreleased: true },
      { id: 'v3', name: '3.0', unreleased: true },
    ],
  };
  const resolved: string[] = [];
  const reopened: string[] = [];
  const undos: (() => void)[] = [];
  const discarded: number[] = [];
  const moveAsks = overrides.asks ?? { state: 'unknown', to: null, asks: null };
  const batches: {
    calls: { mutation: string; params: { key: string } }[];
    record: boolean;
    step: { label: string; done: string };
  }[] = [];
  const write = Object.assign(
    (
      name: string,
      params: unknown,
      options: { record: boolean; also?: WriteAlso },
    ) => {
      writes.push({ name, params, record: options.record });
      options.also?.apply();
      undos.push(() => options.also?.revert());
    },
    {
      all: (
        calls: { mutation: string; params: { key: string } }[],
        options: {
          record: boolean;
          step: (count: number) => { label: string; done: string };
        },
      ) => {
        batches.push({
          calls,
          record: options.record,
          step: options.step(calls.length),
        });
        return calls.map(
          ({ params }) => overrides.results?.(params.key) ?? 'written',
        );
      },
    },
  );
  registerWriteCommands(
    {
      commands: {
        handle: (id: string, fn: Handler) => handlers.set(id, fn),
        run: async (id: string, params?: { key: string }) =>
          (commandsRan.push({ id, params }), id) === 'issues.transitions'
            ? (overrides.transitions?.(params!.key) ?? {
                state: 'ready',
                moves: [review],
              })
            : (
                {
                  'issues.moveAsks': moveAsks,
                  'issues.routes': overrides.routes ?? { routes: [] },
                  'issues.versionChoices': versions,
                } as Record<string, unknown>
              )[id],
      },
      stores: { get: () => ({ status: 'off' }) },
      captures: {
        store: { attachable: overrides.attachable ?? (() => null) },
      },
    } as never,
    write as never,
    {
      issueFields: ({ key }: { key: string }) => ({
        data: key.startsWith('GONE')
          ? null
          : {
              issue: { status: MockIssueStatus({ id: 's1', name: 'To Do' }) },
              statusChoices: [review],
              labels: key === 'A-2' ? ['ui'] : [],
              priorityChoices: [],
              fixVersions: ['1.0'],
              dueDate: key === 'A-1' ? '2026-11-30' : undefined,
            },
        syncedAt: 1,
      }),
      inbox: () => ({
        data: {
          items: [
            { id: 'a', unread: true },
            { id: 'b', unread: false },
          ],
        },
        syncedAt: 1,
      }),
    } as never,
    {
      ask: (id: string) => asks.find((one) => one.id === id) as never,
      resolveAsk: (id: string) => void resolved.push(id),
      reopenAsk: (id: string) => void reopened.push(id),
    },
    {
      discard: (id) => void discarded.push(id),
      // D-3 goes in draft epic D-9.
      draftsToPublish: (keys) =>
        keys
          .filter((key) => /^D-\d+$/.test(key))
          .flatMap((key) => (key === 'D-3' ? ['D-9', key] : [key])),
      newIssueAt: (id) => (id === 1 ? 'NEW-0000000A' : null),
      whenPublished: async (key) => ({ state: 'published', key: `NW-${key}` }),
      whenPushed: async (changes) =>
        changes.map(
          ({ key }) =>
            (overrides.pushed?.(key) as never) ?? { key, state: 'done' },
        ),
    },
  );
  const run = (
    id: string,
    params?: unknown,
    origin: { window: unknown } = inWindow,
  ) => handlers.get(id)!(params, origin);
  return {
    run,
    writes,
    batches,
    resolved,
    commandsRan,
    discarded,
    reopened,
    undos,
  };
}

describe('an issue calendar’s ⌥← ⌥→', () => {
  it('moves the due date a day, an undo step from a window only', async () => {
    const { run, writes } = setup();
    expect(await run('issues.dueDateLater', { key: 'A-1' })).toBe('2026-12-01');
    expect(await run('issues.dueDateEarlier', { key: 'A-1' }, headless)).toBe(
      '2026-11-29',
    );
    expect(writes).toEqual([
      {
        name: 'issueSetField',
        params: { key: 'A-1', field: 'duedate', value: '2026-12-01' },
        record: true,
      },
      {
        name: 'issueSetField',
        params: { key: 'A-1', field: 'duedate', value: '2026-11-29' },
        record: false,
      },
    ]);
  });

  it('refuses an issue with no due date, or not stored', async () => {
    const { run, writes } = setup();
    await expect(run('issues.dueDateLater', { key: 'A-2' })).rejects.toThrow(
      'A-2 has no due date.',
    );
    await expect(run('issues.dueDateLater', { key: 'GONE-1' })).rejects.toThrow(
      'isn’t stored',
    );
    expect(writes).toEqual([]);
  });
});

describe('the Errors page’s deletes', () => {
  it('are writes: an undo step from a window, not from MCP', async () => {
    const { run, writes } = setup();
    await run('errors.delete', { ids: [3, 4] });
    await run('errors.clear', undefined);
    await run('errors.delete', { ids: [5] }, headless);
    expect(writes).toEqual([
      { name: 'errorDelete', params: { ids: [3, 4] }, record: true },
      { name: 'errorsClear', params: {}, record: true },
      { name: 'errorDelete', params: { ids: [5] }, record: false },
    ]);
  });
});

describe('Inbox’s triage on explicit items', () => {
  it('clears or snoozes them: an undo step from a window, not from MCP', async () => {
    const { run, writes } = setup();
    await run('inbox.done', { ids: ['a'] });
    await run('inbox.dismiss', { ids: ['b'] }, headless);
    await run('inbox.snooze', { ids: ['c'], until: 5 });
    expect(writes).toEqual([
      { name: 'inboxClear', params: { ids: ['a'], how: 'done' }, record: true },
      {
        name: 'inboxClear',
        params: { ids: ['b'], how: 'dismissed' },
        record: false,
      },
      {
        name: 'inboxSnooze',
        params: { ids: ['c'], until: 5, condition: undefined },
        record: true,
      },
    ]);
  });
});

describe('publishing a draft', () => {
  it('publishes it and answers with what it came to', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDraft', { key: 'D-1' })).toEqual({
      state: 'published',
      key: 'NW-D-1',
    });
    expect(writes).toEqual([
      { name: 'issueDraftPublish', params: { keys: ['D-1'] }, record: true },
    ]);
  });

  it('publishes the draft epic it goes in with it, and answers for the draft', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDraft', { key: 'D-3' })).toEqual({
      state: 'published',
      key: 'NW-D-3',
    });
    expect(writes).toEqual([
      { name: 'issueDraftPublish', params: { keys: ['D-3'] }, record: true },
    ]);
  });

  it('says so when the key isn’t a draft, and writes nothing', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDraft', { key: 'A-1' })).toEqual({
      state: 'failed',
      key: 'A-1',
      error: 'A-1 isn’t a draft.',
    });
    expect(writes).toEqual([]);
  });
});

describe('moving an issue', () => {
  const screen = {
    state: 'ready',
    to: MockIssueStatus({ id: 's2', name: 'Done' }),
    asks: {
      fields: [{ id: 'f1', name: 'Resolution', kind: 'text' }],
      worklog: null,
    },
  };

  it('moves straight away when nothing is wanted', async () => {
    const { run, writes } = setup();
    expect(await run('issues.move', { key: 'A-1', statusId: 's2' })).toEqual({
      state: 'moved',
    });
    expect(writes).toEqual([
      {
        name: 'issueTransition',
        params: { key: 'A-1', statusId: 's2' },
        record: true,
      },
    ]);
  });

  it('walks a status several moves away along its route, as one change', async () => {
    const approved = MockIssueStatus({ id: 's9', name: 'Approved' });
    const { run, writes } = setup({
      routes: {
        routes: [
          { to: MockIssueStatus({ id: 's3', name: 'Built' }), via: [approved] },
        ],
      },
    });
    expect(await run('issues.move', { key: 'A-1', statusId: 's3' })).toEqual({
      state: 'moved',
      via: [approved],
    });
    expect(writes).toEqual([
      {
        name: 'issueTransition',
        params: { key: 'A-1', statusId: 's3', via: [approved] },
        record: true,
      },
    ]);
  });

  it('changes nothing and says what a screen wants', async () => {
    const { run, writes } = setup({ asks: screen });
    const outcome = await run('issues.move', { key: 'A-1', statusId: 's2' });
    expect(outcome).toMatchObject({ state: 'asks', missing: ['Resolution'] });
    expect(writes).toEqual([]);
  });

  it('runs with no window once given what it wants, off the undo stack', async () => {
    const { run, writes } = setup({ asks: screen });
    const fields = [{ id: 'f1', kind: 'text', value: 'Fixed' }];
    await run('issues.move', { key: 'A-1', statusId: 's2', fields }, headless);
    expect(writes).toEqual([
      {
        name: 'issueTransition',
        params: { key: 'A-1', statusId: 's2', fields },
        record: false,
      },
    ]);
  });

  it('takes the screen’s answers by field name, as a client gives them', async () => {
    const { run, writes } = setup({ asks: screen });
    await run(
      'issues.move',
      { key: 'A-1', statusId: 's2', named: { Resolution: 'Fixed' } },
      headless,
    );
    expect(writes[0]?.params).toEqual({
      key: 'A-1',
      statusId: 's2',
      fields: [{ id: 'f1', kind: 'text', value: 'Fixed' }],
    });
  });

  it('logs time before the move, in that order', async () => {
    const { run, writes } = setup();
    const logFirst = { startedAt: 1, seconds: 60 };
    await run('issues.move', { key: 'A-1', statusId: 's2', logFirst });
    expect(writes.map((one) => one.name)).toEqual([
      'worklogAdd',
      'issueTransition',
    ]);
  });

  it('reports a move the workflow no longer offers', async () => {
    const { run, writes } = setup({
      asks: { state: 'gone', to: null, asks: null },
    });
    expect(await run('issues.move', { key: 'A-1', statusId: 's2' })).toEqual({
      state: 'gone',
    });
    expect(writes).toEqual([]);
  });
});

describe('approving what a rule asked', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('runs its move and clears the ask', async () => {
    await t.run('rules.approveAsk', { id: 'ask:1' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueTransition',
      params: { statusId: 's2' },
    });
    expect(t.resolved).toEqual(['ask:1']);
  });

  it('comes back when the change it made is undone', async () => {
    await t.run('rules.approveAsk', { id: 'ask:2' });
    expect(t.resolved).toEqual(['ask:2']);
    t.undos.at(-1)?.();
    expect(t.reopened).toEqual(['ask:2']);
  });

  it('is resolved the same with no window, off the undo stack', async () => {
    await t.run('rules.approveAsk', { id: 'ask:2' }, headless);
    expect(t.writes).toMatchObject([{ record: false }]);
    expect(t.resolved).toEqual(['ask:2']);
  });

  it('posts its comment', async () => {
    await t.run('rules.approveAsk', { id: 'ask:2' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueCommentAdd',
      params: { key: 'A-1', body: 'Hi' },
    });
  });

  it('adds its release by the version ids, keeping the ones it has', async () => {
    await t.run('rules.approveAsk', { id: 'ask:4' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueSetField',
      params: { key: 'A-1', field: 'fixVersions', value: ['v1', 'v2'] },
    });
    expect(t.resolved).toEqual(['ask:4']);
  });

  it('adds the next unreleased version: Jira’s first unreleased one', async () => {
    await t.run('rules.approveAsk', { id: 'ask:5' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueSetField',
      params: { key: 'A-1', field: 'fixVersions', value: ['v1', 'v2'] },
    });
  });

  it('leaves the ask waiting when it can not be done', async () => {
    await expect(t.run('rules.approveAsk', { id: 'ask:3' })).rejects.toThrow(
      /can’t set Team/,
    );
    expect(t.resolved).toEqual([]);
    expect(t.writes).toEqual([]);
  });

  it('runs its playbook on the issue, then the ask is resolved', async () => {
    await t.run('rules.approveAsk', { id: 'ask:6' });
    expect(t.commandsRan).toContainEqual({
      id: 'playbooks.run',
      params: { id: 'pb1', keys: ['A-1'] },
    });
    expect(t.resolved).toEqual(['ask:6']);
    expect(t.writes).toEqual([]);
  });

  it('refuses what is not waiting', async () => {
    await expect(t.run('rules.approveAsk', { id: 'nope' })).rejects.toThrow(
      /no longer waiting/,
    );
  });

  it('dismisses it as one undo step, writing nothing to Jira', async () => {
    await t.run('rules.dismissAsk', { id: 'ask:2' });
    expect(t.writes).toEqual([
      { name: 'ruleAskDismiss', params: { id: 'ask:2' }, record: true },
    ]);
    await expect(t.run('rules.dismissAsk', { id: 'nope' })).rejects.toThrow(
      /no longer waiting/,
    );
  });

  it('leaves a move that wants more waiting, for the dialog', async () => {
    const { run, resolved, writes } = setup({
      asks: {
        state: 'ready',
        to: MockIssueStatus({ id: 's2' }),
        asks: {
          fields: [{ id: 'f', name: 'Why', kind: 'text' }],
          worklog: null,
        },
      },
    });
    expect(await run('rules.approveAsk', { id: 'ask:1' })).toMatchObject({
      state: 'asks',
    });
    expect(resolved).toEqual([]);
    expect(writes).toEqual([]);
  });
});

describe('several drafts at once (a selection’s menu)', () => {
  it('discards the drafts among the keys as one undo step', async () => {
    const { run, writes } = setup();
    await run('issues.discardDrafts', { keys: ['D-1', 'NW-5', 'D-2', 'D-1'] });
    expect(writes).toEqual([
      {
        name: 'issueDraftDiscard',
        params: { keys: ['D-1', 'D-2'] },
        record: true,
      },
    ]);
  });

  it('publishes them together and answers for each', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDrafts', { keys: ['D-1', 'D-2'] })).toEqual(
      [
        { state: 'published', key: 'NW-D-1' },
        { state: 'published', key: 'NW-D-2' },
      ],
    );
    expect(writes).toEqual([
      {
        name: 'issueDraftPublish',
        params: { keys: ['D-1', 'D-2'] },
        record: true,
      },
    ]);
  });

  it('publishes the draft epics they go in first, and answers for those too', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDrafts', { keys: ['D-3', 'D-1'] })).toEqual(
      [
        { state: 'published', key: 'NW-D-9' },
        { state: 'published', key: 'NW-D-3' },
        { state: 'published', key: 'NW-D-1' },
      ],
    );
    expect(writes).toEqual([
      {
        name: 'issueDraftPublish',
        params: { keys: ['D-9', 'D-3', 'D-1'] },
        record: true,
      },
    ]);
  });

  it('does nothing with no draft among them', async () => {
    const { run, writes } = setup();
    expect(await run('issues.publishDrafts', { keys: ['NW-5'] })).toEqual([]);
    await run('issues.discardDrafts', { keys: ['NW-5'] });
    expect(writes).toEqual([]);
  });
});

describe('discarding a change', () => {
  it('takes a new issue as an undo step when it comes from a window', async () => {
    const { run, writes, discarded } = setup();
    await run('outbox.discard', { id: 1 });
    expect(writes).toEqual([
      {
        name: 'issueDraftDiscard',
        params: { keys: ['NEW-0000000A'] },
        record: true,
      },
    ]);
    expect(discarded).toEqual([]);
  });

  it('runs off the undo stack with no window', async () => {
    const { run, writes } = setup();
    await run('outbox.discard', { id: 1 }, headless);
    expect(writes).toMatchObject([{ record: false }]);
  });

  it('leaves any other change to the outbox', async () => {
    const { run, writes, discarded } = setup();
    await run('outbox.discard', { id: 2 });
    expect(writes).toEqual([]);
    expect(discarded).toEqual([2]);
  });
});

describe('inbox commands', () => {
  it('marks read while any is unread, else unread', async () => {
    const { run, writes } = setup();
    await run('inbox.toggleRead', { ids: ['a', 'b'] });
    await run('inbox.toggleRead', { ids: ['b'] });
    expect(writes.map((one) => one.name)).toEqual([
      'inboxMarkRead',
      'inboxMarkUnread',
    ]);
  });

  it('moves and resizes a draft locally, a worklog through its own write', async () => {
    const { run, writes } = setup();
    await run('worklogs.move', { id: 'draft-1', startedAt: 5 });
    await run('worklogs.resize', { id: 'w2', seconds: 1800 });
    expect(writes).toMatchObject([
      { name: 'worklogDraftsMove', params: { id: 'draft-1', startedAt: 5 } },
      { name: 'worklogMove', params: { id: 'w2', seconds: 1800 } },
    ]);
  });

  it('splits a delete into drafts and logged time', async () => {
    const { run, writes } = setup();
    await run('worklogs.delete', { ids: ['draft-1', 'w2'] });
    expect(writes.map((one) => one.name)).toEqual([
      'worklogDraftsDiscard',
      'worklogDelete',
    ]);
  });
});

describe('timesheet drafts by id', () => {
  it('discards, pins and unpins the drafts named', async () => {
    const { run, writes } = setup();
    await run('timesheet.discardDrafts', { ids: ['draft-1'] });
    await run('timesheet.pinDrafts', { ids: ['draft-2', 'draft-3'] });
    await run('timesheet.unpinDrafts', { ids: ['draft-3'] });
    expect(writes).toMatchObject([
      { name: 'worklogDraftsDiscard', params: { ids: ['draft-1'] } },
      {
        name: 'worklogDraftsPin',
        params: { ids: ['draft-2', 'draft-3'], pinned: true },
      },
      { name: 'worklogDraftsPin', params: { ids: ['draft-3'], pinned: false } },
    ]);
  });
});

describe('changing several issues at once', () => {
  it('assigns them all in one undo step', async () => {
    const { run, batches } = setup();
    const outcome = await run('issues.assignMany', {
      keys: ['A-1', 'a-2', 'A-1'],
      accountId: 'ana',
      person: { name: 'Ana' },
    });

    expect(batches).toEqual([
      {
        calls: ['A-1', 'A-2'].map((key) => ({
          mutation: 'issueAssign',
          params: { key, accountId: 'ana', person: { name: 'Ana' } },
        })),
        record: true,
        step: {
          label: 'Assign 2 issues to Ana',
          done: 'Assigned 2 issues to Ana',
        },
      },
    ]);
    expect(outcome).toEqual({
      changed: ['A-1', 'A-2'],
      unchanged: [],
      refused: [],
    });
  });

  it('reports the keys refused, by the app or by Jira, and why', async () => {
    const { run } = setup({
      results: (key) =>
        key === 'A-3'
          ? { error: 'A-3 isn’t stored.' }
          : key === 'A-2'
            ? 'unchanged'
            : undefined,
      pushed: (key) =>
        key === 'A-4'
          ? { key, state: 'failed', error: 'Ana can’t be assigned.' }
          : undefined,
    });
    expect(
      await run('issues.assignMany', {
        keys: ['A-1', 'A-2', 'A-3', 'A-4'],
        accountId: null,
      }),
    ).toEqual({
      changed: ['A-1'],
      unchanged: ['A-2'],
      refused: [
        { key: 'A-3', error: 'A-3 isn’t stored.' },
        { key: 'A-4', error: 'Ana can’t be assigned.' },
      ],
    });
  });

  it('isn’t an undo step without a window', async () => {
    const { run, batches } = setup();
    await run(
      'issues.setFieldMany',
      { keys: ['A-1'], field: 'priority', value: '2' },
      headless,
    );
    expect(batches[0]).toMatchObject({
      record: false,
      calls: [
        {
          mutation: 'issueSetField',
          params: { key: 'A-1', field: 'priority', value: '2' },
        },
      ],
    });
  });

  it('adds a label to each, keeping what each has', async () => {
    const { run, batches } = setup();
    const outcome = await run('issues.editListMany', {
      keys: ['A-1', 'A-2'],
      field: 'labels',
      add: ['ui'],
    });
    // A-2 has it already.
    expect(batches[0].calls).toEqual([
      {
        mutation: 'issueSetField',
        params: { key: 'A-1', field: 'labels', value: ['ui'] },
      },
    ]);
    expect(outcome).toMatchObject({ changed: ['A-1'], unchanged: ['A-2'] });
  });

  it('adds a fix version by name, keeping the ones it has', async () => {
    const { run, batches } = setup();
    const outcome = await run('issues.editListMany', {
      keys: ['A-1'],
      field: 'fixVersions',
      add: ['2.0', '9.9'],
    });
    expect(batches[0].calls).toEqual([]);
    expect(outcome).toMatchObject({
      refused: [{ key: 'A-1', error: 'Its project has no version 9.9.' }],
    });

    await run('issues.editListMany', {
      keys: ['A-1'],
      field: 'fixVersions',
      add: ['2.0'],
    });
    expect(batches[1].calls).toEqual([
      {
        mutation: 'issueSetField',
        params: { key: 'A-1', field: 'fixVersions', value: ['v1', 'v2'] },
      },
    ]);
  });

  it('moves each one its workflow lets, and says why not for the others', async () => {
    const { run, batches } = setup({
      transitions: (key) =>
        key === 'B-1'
          ? { state: 'ready', moves: [] }
          : {
              state: 'ready',
              moves: [MockIssueStatus({ id: 's2', name: 'In Review' })],
            },
    });
    const outcome = await run('issues.moveMany', {
      keys: ['A-1', 'B-1', 'GONE-1'],
      to: { id: 's2', name: 'In Review' },
    });

    expect(batches[0]).toMatchObject({
      calls: [
        { mutation: 'issueTransition', params: { key: 'A-1', statusId: 's2' } },
      ],
      step: { label: 'Move A-1 to In Review' },
    });
    expect(outcome).toEqual({
      changed: ['A-1'],
      unchanged: [],
      refused: [
        { key: 'B-1', error: expect.stringContaining('doesn’t lead') },
        { key: 'GONE-1', error: 'GONE-1 isn’t stored here.' },
      ],
      asks: [],
    });
  });

  it('walks the route of one no move takes there, saying so when done', async () => {
    const approved = MockIssueStatus({ id: 's9', name: 'Approved' });
    const built = MockIssueStatus({ id: 's3', name: 'Built' });
    const { run, batches, commandsRan } = setup({
      transitions: (key) => ({
        state: 'ready',
        moves: key === 'A-1' ? [built] : [approved],
      }),
      routes: { routes: [{ to: built, via: [approved] }] },
    });
    const outcome = await run('issues.moveMany', {
      keys: ['A-1', 'B-1'],
      to: { id: 's3', name: 'Built' },
    });

    expect(batches[0]).toMatchObject({
      calls: [
        { mutation: 'issueTransition', params: { key: 'A-1', statusId: 's3' } },
        {
          mutation: 'issueTransition',
          params: { key: 'B-1', statusId: 's3', via: [approved] },
        },
      ],
      step: { done: 'Moved 2 issues to Built (B-1 along its route)' },
    });
    // A route's screens aren't read ahead: the walk sends what each wants.
    expect(
      commandsRan.filter(
        (one) =>
          one.id === 'issues.moveAsks' &&
          (one.params as { key: string }).key === 'B-1',
      ),
    ).toEqual([]);
    expect(outcome).toMatchObject({ changed: ['A-1', 'B-1'], refused: [] });
  });

  it('leaves a move whose screen wants more for the window, unmade', async () => {
    const to = MockIssueStatus({ id: 's2', name: 'In Review' });
    const asks = {
      fields: [{ id: 'f1', name: 'Resolution', kind: 'text' }],
      worklog: null,
    };
    const { run, batches } = setup({ asks: { state: 'ready', to, asks } });
    const outcome = await run('issues.moveMany', {
      keys: ['A-1'],
      to: { id: 's2', name: 'In Review' },
    });
    expect(batches[0].calls).toEqual([]);
    expect(outcome).toMatchObject({
      changed: [],
      asks: [{ key: 'A-1', statusId: 's2', to, asks, missing: ['Resolution'] }],
    });
  });
});

describe('linking an issue that mentions another (backlinks)', () => {
  it('links it as Relates to unless a type is asked for, an undo step from a window', async () => {
    const { run, writes } = setup();
    await run('issues.linkMention', { key: 'A-1', otherKey: 'A-7' });
    await run(
      'issues.linkMention',
      { key: 'A-1', otherKey: 'A-8', type: 'Blocks', side: 'inward' },
      headless,
    );
    expect(writes).toEqual([
      {
        name: 'issueRelationAdd',
        params: {
          key: 'A-1',
          otherKey: 'A-7',
          type: 'Relates',
          side: 'outward',
        },
        record: true,
      },
      {
        name: 'issueRelationAdd',
        params: { key: 'A-1', otherKey: 'A-8', type: 'Blocks', side: 'inward' },
        record: false,
      },
    ]);
  });

  it('keeps the link with a draft that mentions it, seen from its side', async () => {
    const { run, writes } = setup();
    await run('issues.linkMention', {
      key: 'A-1',
      otherKey: 'D-2',
      type: 'Blocks',
      side: 'inward',
    });
    expect(writes[0].params).toEqual({
      key: 'D-2',
      otherKey: 'A-1',
      type: 'Blocks',
      side: 'outward',
    });
  });
});

describe('a capture on an issue', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'relay-attach-'));
  const har = path.join(folder, 'c.har');
  const log = path.join(folder, 'c.console.json');
  writeFileSync(har, '{"log":{}}');
  writeFileSync(log, '[]');
  const recording = (unredacted?: boolean) => () => ({
    capture: {
      kind: 'recording',
      at: 0,
      ...(unredacted ? { unredacted } : {}),
    },
    files: [
      {
        path: har,
        name: 'network 1970-01-01 00-00-00.har',
        type: 'application/json',
      },
      {
        path: log,
        name: 'console 1970-01-01 00-00-00.json',
        type: 'application/json',
      },
    ],
  });

  it('attaches each of its files through the outbox, an undo step from a window', async () => {
    const { run, writes } = setup({ attachable: recording() });
    expect(await run('captures.attach', { id: 'c', key: 'A-1' })).toEqual({
      key: 'A-1',
      attached: [
        'network 1970-01-01 00-00-00.har',
        'console 1970-01-01 00-00-00.json',
      ],
    });
    expect(writes).toMatchObject([
      {
        name: 'issueAttachmentAdd',
        params: { key: 'A-1', name: 'network 1970-01-01 00-00-00.har' },
        record: true,
      },
      { name: 'issueAttachmentAdd', record: true },
    ]);
  });

  it('refuses a recording that kept its secrets, or one not there', async () => {
    const kept = setup({ attachable: recording(true) });
    await expect(async () =>
      kept.run('captures.attach', { id: 'c', key: 'A-1' }),
    ).rejects.toThrow(/kept its secrets/);
    expect(kept.writes).toEqual([]);
    await expect(async () =>
      setup().run('captures.attach', { id: 'x', key: 'A-1' }),
    ).rejects.toThrow(/No capture x/);
  });
});
