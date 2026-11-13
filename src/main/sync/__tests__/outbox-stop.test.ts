// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dropped, ME, outboxHarness } from './outbox-harness';

// An account switch stops its outbox (docs/plans/multi-account.md ›
// Switching in place): the change being sent finishes and is stored before
// the account's database closes, and nothing more goes out after it.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const comment = (body: string) => ({ body, author: ME });

describe('stopping the outbox as its account closes', () => {
  it('waits for the change being sent, stores its answer, then sends nothing', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    type Added = Awaited<ReturnType<typeof h.jira.issueComments.addComment>>;
    let answer: (value: Added) => void = () => undefined;
    h.jira.issueComments.addComment.mockImplementationOnce(
      () => new Promise<Added>((resolve) => (answer = resolve)),
    );
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await vi.waitFor(() =>
      expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1),
    );

    let stopped = false;
    const stopping = h.outbox.stop().then(() => (stopped = true));
    await Promise.resolve();
    expect(stopped).toBe(false);

    answer({
      id: '55',
      body: null,
      author: { accountId: ME.id, displayName: ME.name },
      created: new Date().toISOString(),
    });
    await stopping;
    // Its answer is stored: not waiting, so not sent again on return.
    expect(h.ops()).toEqual([]);

    h.write('comment.add', 'NW-1', 'local:2', comment('Two'));
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
  });

  it('drops the retry a failed change was waiting for', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);

    await h.outbox.stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
  });
});
