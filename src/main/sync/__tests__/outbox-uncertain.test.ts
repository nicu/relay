// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Dropped,
  ME,
  outboxHarness,
  refused,
  T0,
  TODO,
} from './outbox-harness';

// A send whose answer was lost may be in Jira: nothing folds into it or drops
// it, and the look for it finds it by what was sent.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const comment = (body: string) => ({ body, author: ME });

const jiraHolds = (body: string) => ({
  comments: [
    {
      id: '55',
      body: {
        type: 'doc',
        version: 1,
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: body }] },
        ],
      },
      author: { accountId: ME.id },
      created: new Date(T0).toISOString(),
    },
  ],
});

/** A comment sent, Jira's answer lost. */
async function lostComment(body: string) {
  const h = outboxHarness();
  h.seed('NW-1');
  h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
  h.write('comment.add', 'NW-1', 'local:1', comment(body));
  await h.flush();
  return h;
}

describe('a comment whose answer was lost', () => {
  it('keeps the text it was sent with, and shows the edit', async () => {
    const h = await lostComment('One');
    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
    expect(h.ops()).toMatchObject([
      { kind: 'comment.add', payload: { body: 'One' } },
      { kind: 'comment.edit', payload: { body: 'Two' } },
    ]);
    expect(h.issueDetails.commentRow('local:1')?.body_md).toBe('Two');
  });

  it('posts then edits when Jira never had it', async () => {
    const h = await lostComment('One');
    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
    h.jira.issueComments.getComments.mockResolvedValue({ comments: [] });
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(2);
    expect(h.jira.issueComments.updateComment).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
  });

  it('isn’t cancelled by undo while it may be in Jira', async () => {
    const h = await lostComment('One');
    const [op] = h.ops();
    // Undo falls back to sending the inverse.
    expect(h.outbox.cancel(op.id)).toBe(false);
    expect(h.ops()).toHaveLength(1);
  });

  it('is discarded when asked, even while it may be in Jira', async () => {
    const h = await lostComment('One');
    const [op] = h.ops();
    // Read again after, so what did reach Jira shows.
    h.outbox.discard(op.id);
    expect(h.ops()).toEqual([]);
  });

  it('can be discarded once Jira refuses it', async () => {
    const h = await lostComment('One');
    h.jira.issueComments.addComment.mockRejectedValueOnce(refused(400));
    h.outbox.kick({ now: true });
    await h.flush();
    const [op] = h.ops();
    expect(op.state).toBe('failed');
    h.outbox.discard(op.id);
    expect(h.ops()).toEqual([]);
  });

  it('a second edit takes the waiting one’s place', async () => {
    const h = await lostComment('One');
    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' }, comment('One'));
    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Three' });
    expect(h.ops()).toMatchObject([
      { kind: 'comment.add', payload: { body: 'One' } },
      { kind: 'comment.edit', payload: { body: 'Three' } },
    ]);
  });

  it('is deleted in Jira too, when it’s there', async () => {
    const h = await lostComment('One');
    h.write('comment.delete', 'NW-1', 'local:1', null);
    h.jira.issueComments.getComments.mockResolvedValue(jiraHolds('One'));
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
    expect(h.jira.issueComments.deleteComment).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
  });
});

it('a comment never sent still takes an edit as its own text', () => {
  const h = outboxHarness();
  h.world.online = false;
  h.seed('NW-1');
  h.write('comment.add', 'NW-1', 'local:1', comment('One'));
  h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
  expect(h.ops()).toMatchObject([
    { kind: 'comment.add', payload: { body: 'Two' } },
  ]);
});

describe('a worklog whose answer was lost', () => {
  const logged = {
    startedAt: T0,
    seconds: 3600,
    comment: null,
    issueSummary: 'Summary',
    epic: null,
    author: ME,
  };
  const lostWorklog = async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueWorklogs.addWorklog.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('worklog.add', 'NW-1', 'local:1', logged);
    await h.flush();
    return h;
  };

  it('keeps what it was sent with while an edit waits', async () => {
    const h = await lostWorklog();
    h.write('worklog.edit', 'NW-1', 'local:1', { ...logged, seconds: 7200 });
    expect(h.ops()).toMatchObject([
      { kind: 'worklog.add', payload: { seconds: 3600 } },
      { kind: 'worklog.edit', payload: { seconds: 7200 } },
    ]);
  });

  it('isn’t dropped by a delete: Jira may hold it', async () => {
    const h = await lostWorklog();
    h.write('worklog.delete', 'NW-1', 'local:1', null);
    expect(h.ops().map((op) => op.kind)).toEqual([
      'worklog.add',
      'worklog.delete',
    ]);
  });
});

describe('removing what may already be in Jira', () => {
  const file = { name: 'a.png', type: 'image/png', size: 2, author: ME };
  const link = {
    type: 'Blocks',
    side: 'outward',
    other: { key: 'NW-2', summary: 'Other', status: TODO },
  };
  const triedBefore = (
    kind: 'attachment.add' | 'relation.add',
    payload: unknown,
  ) =>
    outboxHarness({
      before: (repo) => {
        const id = repo.add({
          issueKey: 'NW-1',
          kind,
          target: 'local:1',
          payload,
          base: null,
          origin: 'app',
          createdAt: T0,
        });
        repo.setState(id, 'queued', { attempt: true });
      },
    });

  it('keeps a file’s add, and queues the removal behind it', () => {
    const h = triedBefore('attachment.add', file);
    h.world.online = false;
    h.seed('NW-1');
    h.write('attachment.delete', 'NW-1', 'local:1', null);
    expect(h.ops().map((op) => op.kind)).toEqual([
      'attachment.add',
      'attachment.delete',
    ]);
  });

  it('keeps a link’s add, and queues the removal behind it', () => {
    const h = triedBefore('relation.add', link);
    h.world.online = false;
    h.seed('NW-1');
    h.write('relation.delete', 'NW-1', 'local:1', link);
    expect(h.ops().map((op) => op.kind)).toEqual([
      'relation.add',
      'relation.delete',
    ]);
  });
});

describe('after a restart', () => {
  it('still looks before sending what it tried before', async () => {
    const h = outboxHarness({
      before: (repo) => {
        const id = repo.add({
          issueKey: 'NW-1',
          kind: 'comment.add',
          target: 'local:1',
          payload: comment('One'),
          base: null,
          origin: 'app',
          createdAt: T0,
        });
        repo.setState(id, 'queued', { attempt: true });
      },
    });
    h.seed('NW-1');
    h.jira.issueComments.getComments.mockResolvedValue(jiraHolds('One'));
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).not.toHaveBeenCalled();
    expect(h.ops()).toEqual([]);
  });
});
