import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import type { WriteAlso } from '../../data/mutations';
import { registerWriteCommands } from '../write-commands';

vi.mock('electron', () => ({}));

type Handler = (
  params: unknown,
  origin: { window: unknown },
) => Promise<{ state: string }>;

const inWindow = { window: {} };
const headless = { window: null };

function setup(overrides: { asks?: unknown } = {}) {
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
  ];
  const versions = {
    versions: [
      { id: 'v1', name: '1.0', unreleased: false },
      { id: 'v2', name: '2.0', unreleased: true },
      { id: 'v3', name: '3.0', unreleased: true },
    ],
  };
  const resolved: string[] = [];
  const changed: unknown[] = [];
  const reopened: string[] = [];
  const undos: (() => void)[] = [];
  const discarded: number[] = [];
  const moveAsks = overrides.asks ?? { state: 'unknown', to: null, asks: null };
  registerWriteCommands(
    {
      commands: {
        handle: (id: string, fn: Handler) => handlers.set(id, fn),
        run: async (id: string) =>
          ({ 'issues.moveAsks': moveAsks, 'issues.versionChoices': versions })[
            id
          ],
      },
      stores: { get: () => ({ status: 'off' }) },
    } as never,
    ((
      name: string,
      params: unknown,
      options: { record: boolean; also?: WriteAlso },
    ) => {
      writes.push({ name, params, record: options.record });
      options.also?.apply();
      undos.push(() => options.also?.revert());
    }) as never,
    {
      issueFields: () => ({
        data: {
          issue: { status: MockIssueStatus({ id: 's1' }) },
          statusChoices: [review],
          labels: [],
          priorityChoices: [],
          fixVersions: ['1.0'],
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
    (topics) => changed.push(topics),
    {
      discard: (id) => void discarded.push(id),
      newIssueAt: (id) => (id === 1 ? 'NEW-0000000A' : null),
      whenPublished: async (key) => ({ state: 'published', key: `NW-${key}` }),
    },
  );
  const run = (
    id: string,
    params?: unknown,
    origin: { window: unknown } = inWindow,
  ) => handlers.get(id)!(params, origin);
  return { run, writes, resolved, changed, discarded, reopened, undos };
}

describe('publishing a draft', () => {
  it('publishes it and answers with what it came to', async () => {
    const { run, writes } = setup();
    expect(await run('issue.publishDraft', { key: 'D-1' })).toEqual({
      state: 'published',
      key: 'NW-D-1',
    });
    expect(writes).toEqual([
      { name: 'issueDraftPublish', params: { keys: ['D-1'] }, record: true },
    ]);
  });

  it('says so when the key isn’t a draft, and writes nothing', async () => {
    const { run, writes } = setup();
    expect(await run('issue.publishDraft', { key: 'A-1' })).toEqual({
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
    expect(await run('issue.move', { key: 'A-1', statusId: 's2' })).toEqual({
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

  it('changes nothing and says what a screen wants', async () => {
    const { run, writes } = setup({ asks: screen });
    const outcome = await run('issue.move', { key: 'A-1', statusId: 's2' });
    expect(outcome).toMatchObject({ state: 'asks', missing: ['Resolution'] });
    expect(writes).toEqual([]);
  });

  it('runs with no window once given what it wants, off the undo stack', async () => {
    const { run, writes } = setup({ asks: screen });
    const fields = [{ id: 'f1', kind: 'text', value: 'Fixed' }];
    await run('issue.move', { key: 'A-1', statusId: 's2', fields }, headless);
    expect(writes).toEqual([
      {
        name: 'issueTransition',
        params: { key: 'A-1', statusId: 's2', fields },
        record: false,
      },
    ]);
  });

  it('logs time before the move, in that order', async () => {
    const { run, writes } = setup();
    const logFirst = { startedAt: 1, seconds: 60 };
    await run('issue.move', { key: 'A-1', statusId: 's2', logFirst });
    expect(writes.map((one) => one.name)).toEqual([
      'worklogAdd',
      'issueTransition',
    ]);
  });

  it('reports a move the workflow no longer offers', async () => {
    const { run, writes } = setup({
      asks: { state: 'gone', to: null, asks: null },
    });
    expect(await run('issue.move', { key: 'A-1', statusId: 's2' })).toEqual({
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
    await t.run('inbox.approveAsk', { id: 'ask:1' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueTransition',
      params: { statusId: 's2' },
    });
    expect(t.resolved).toEqual(['ask:1']);
  });

  it('comes back when the change it made is undone', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:2' });
    expect(t.resolved).toEqual(['ask:2']);
    t.undos.at(-1)?.();
    expect(t.reopened).toEqual(['ask:2']);
  });

  it('is resolved the same with no window, off the undo stack', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:2' }, headless);
    expect(t.writes).toMatchObject([{ record: false }]);
    expect(t.resolved).toEqual(['ask:2']);
  });

  it('posts its comment', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:2' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueCommentAdd',
      params: { key: 'A-1', body: 'Hi' },
    });
  });

  it('adds its release by the version ids, keeping the ones it has', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:4' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueSetField',
      params: { key: 'A-1', field: 'fixVersions', value: ['v1', 'v2'] },
    });
    expect(t.resolved).toEqual(['ask:4']);
  });

  it('adds the next unreleased version: Jira’s first unreleased one', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:5' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueSetField',
      params: { key: 'A-1', field: 'fixVersions', value: ['v1', 'v2'] },
    });
  });

  it('leaves the ask waiting when it can not be done', async () => {
    await expect(t.run('inbox.approveAsk', { id: 'ask:3' })).rejects.toThrow(
      /can't set Team/,
    );
    expect(t.resolved).toEqual([]);
    expect(t.writes).toEqual([]);
  });

  it('refuses what is not waiting', async () => {
    await expect(t.run('inbox.approveAsk', { id: 'nope' })).rejects.toThrow(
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
    expect(await run('inbox.approveAsk', { id: 'ask:1' })).toMatchObject({
      state: 'asks',
    });
    expect(resolved).toEqual([]);
    expect(writes).toEqual([]);
  });
});

describe('several drafts at once (a selection’s menu)', () => {
  it('discards the drafts among the keys as one undo step', async () => {
    const { run, writes } = setup();
    await run('issue.discardDrafts', { keys: ['D-1', 'NW-5', 'D-2', 'D-1'] });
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
    expect(await run('issue.publishDrafts', { keys: ['D-1', 'D-2'] })).toEqual([
      { state: 'published', key: 'NW-D-1' },
      { state: 'published', key: 'NW-D-2' },
    ]);
    expect(writes).toEqual([
      {
        name: 'issueDraftPublish',
        params: { keys: ['D-1', 'D-2'] },
        record: true,
      },
    ]);
  });

  it('does nothing with no draft among them', async () => {
    const { run, writes } = setup();
    expect(await run('issue.publishDrafts', { keys: ['NW-5'] })).toEqual([]);
    await run('issue.discardDrafts', { keys: ['NW-5'] });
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
    await run('inbox.toggleReadOf', { ids: ['a', 'b'] });
    await run('inbox.toggleReadOf', { ids: ['b'] });
    expect(writes.map((one) => one.name)).toEqual([
      'inboxMarkRead',
      'inboxMarkUnread',
    ]);
  });

  it('moves and resizes a draft locally, a worklog through its own write', async () => {
    const { run, writes } = setup();
    await run('worklog.move', { id: 'draft-1', startedAt: 5 });
    await run('worklog.resize', { id: 'w2', seconds: 1800 });
    expect(writes).toMatchObject([
      { name: 'worklogDraftsMove', params: { id: 'draft-1', startedAt: 5 } },
      { name: 'worklogMove', params: { id: 'w2', seconds: 1800 } },
    ]);
  });

  it('splits a delete into drafts and logged time', async () => {
    const { run, writes } = setup();
    await run('worklog.delete', { ids: ['draft-1', 'w2'] });
    expect(writes.map((one) => one.name)).toEqual([
      'worklogDraftsDiscard',
      'worklogDelete',
    ]);
  });
});
