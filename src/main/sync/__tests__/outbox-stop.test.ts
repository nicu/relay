// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dropped, ME, outboxHarness } from './outbox-harness';

// An account switch stops its outbox (docs/plans/multi-account.md ›
// Switching in place): nothing more goes out, and a push under way writes
// nothing as it ends (its account's database is closing); the op stays as
// being sent, to be looked for in Jira the next time the account opens.

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const comment = (body: string) => ({ body, author: ME });

describe('stopping the outbox as its account closes', () => {
  it('sends nothing more once stopped, even with a push under way', async () => {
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

    h.outbox.stop();
    answer({
      id: '55',
      body: null,
      author: { accountId: ME.id, displayName: ME.name },
      created: new Date().toISOString(),
    });
    // The push under way ends as it may (in the app its writes find the
    // database closed, so its op stays as being sent); nothing follows it.
    await h.flush();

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

    h.outbox.stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
  });
});
