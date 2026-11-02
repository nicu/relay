import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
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
  ];
  const resolved: string[] = [];
  const changed: unknown[] = [];
  const discarded: number[] = [];
  const moveAsks = overrides.asks ?? { state: 'unknown', to: null, asks: null };
  registerWriteCommands(
    {
      commands: {
        handle: (id: string, fn: Handler) => handlers.set(id, fn),
        run: async (id: string) =>
          id === 'issues.moveAsks' ? moveAsks : undefined,
      },
      stores: { get: () => ({ status: 'off' }) },
    } as never,
    ((name: string, params: unknown, options: { record: boolean }) =>
      writes.push({ name, params, record: options.record })) as never,
    {
      issueFields: () => ({
        data: {
          issue: { status: MockIssueStatus({ id: 's1' }) },
          statusChoices: [review],
          labels: [],
          priorityChoices: [],
          fixVersions: [],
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
      asks: () => asks as never,
      resolveAsk: (id: string) => void resolved.push(id),
    },
    (topics) => changed.push(topics),
    {
      discard: (id) => void discarded.push(id),
      newIssueAt: (id) => (id === 1 ? 'NEW-0000000A' : null),
    },
  );
  const run = (
    id: string,
    params?: unknown,
    origin: { window: unknown } = inWindow,
  ) => handlers.get(id)!(params, origin);
  return { run, writes, resolved, changed, discarded };
}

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
    expect(t.changed).toEqual([['inbox']]);
  });

  it('posts its comment', async () => {
    await t.run('inbox.approveAsk', { id: 'ask:2' });
    expect(t.writes[0]).toMatchObject({
      name: 'issueCommentAdd',
      params: { key: 'A-1', body: 'Hi' },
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

  it('splits a delete into drafts and logged time', async () => {
    const { run, writes } = setup();
    await run('worklog.delete', { ids: ['draft-1', 'w2'] });
    expect(writes.map((one) => one.name)).toEqual([
      'worklogDraftsDiscard',
      'worklogDelete',
    ]);
  });
});
