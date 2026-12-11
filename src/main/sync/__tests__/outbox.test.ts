// @vitest-environment node
import { ApiError, RateLimitError } from 'jira.js';
import { QUERY_READS } from '../../../shared/data/queries';
import {
  CLIENT_REFUSED,
  JiraAuthError,
  SIGN_IN_EXPIRED,
} from '../../jira/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { worklogWeek } from '../ops/worklogs';
import {
  ANA,
  DOING,
  DONE,
  Dropped,
  ME,
  T0,
  TODO,
  outboxHarness,
  refused,
  type Harness,
} from './outbox-harness';

// Backoff timers never fire on their own: a test moves the clock.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const offline = () => {
  const h = outboxHarness();
  h.world.online = false;
  return h;
};

const move = (h: Harness, key: string, to = DOING, from = TODO) =>
  h.write('transition', key, 'status', to, from);

const worklog = (seconds = 3600, startedAt = T0) => ({
  startedAt,
  seconds,
  comment: null,
  issueSummary: 'Summary',
  epic: null,
  author: ME,
});

const comment = (body: string) => ({ body, author: ME });

describe('a write', () => {
  it('shows at once, and waits in the outbox', () => {
    const h = offline();
    h.seed('NW-1');

    const id = move(h, 'NW-1');

    expect(h.issues.row('NW-1')).toMatchObject({
      status_id: DOING.id,
      status_name: DOING.name,
      status_category: DOING.category,
    });
    expect(h.fieldsOf('NW-1').status).toMatchObject({ name: DOING.name });
    expect(h.ops()).toMatchObject([
      {
        id,
        issueKey: 'NW-1',
        kind: 'transition',
        target: 'status',
        state: 'queued',
        origin: 'app',
        createdAt: T0,
      },
    ]);
    expect(h.lastChange()?.keys).toEqual(['NW-1']);
  });

  it('leaves nothing when its local effect fails', () => {
    const h = offline();
    h.seed('NW-1');
    // An op with no payload can't write a comment row.
    expect(() => h.write('comment.add', 'NW-1', 'local:1', null)).toThrow();
    expect(h.ops()).toEqual([]);
  });

  it('keeps the time it was made when the caller gives one', () => {
    const h = offline();
    const id = h.outbox.enqueue({
      issueKey: 'NW-1',
      kind: 'comment.add',
      target: 'local:1',
      payload: comment('Hi'),
      base: null,
      origin: 'mcp',
      createdAt: 5,
    });
    expect(h.op(id)).toMatchObject({ createdAt: 5, origin: 'mcp' });
  });
});

describe('pushing', () => {
  it('sends it, drops the op, then reads the issue again', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();

    expect(h.jira.issues.assignIssue).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      accountId: ANA.id,
    });
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ANA.id);
    expect(h.log).toEqual(['settled NW-1', 'refresh NW-1']);
  });

  it('marks it pushing while its request is out', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    let during: string | undefined;
    h.jira.issues.assignIssue.mockImplementation(async () => {
      during = h.ops()[0].state;
    });
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(during).toBe('pushing');
  });

  it('sends one issue’s changes in the order they were made', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    const sent: string[] = [];
    h.jira.issues.assignIssue.mockImplementation(async () => {
      sent.push('assign');
    });
    h.jira.issues.editIssue.mockImplementation(async () => {
      sent.push('field');
    });
    h.jira.issueComments.addComment.mockImplementation(async () => {
      sent.push('comment');
      return { id: '7', body: undefined } as never;
    });
    h.world.online = false;
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('comment.add', 'NW-1', 'local:1', comment('Hi'));
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(sent).toEqual(['field', 'assign', 'comment']);
  });

  it('pushes a status with the move it read for the status it leaves', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.issueDetails.replaceExtras(
      'NW-1',
      {
        transitions: {
          from: TODO.id,
          moves: [{ transitionId: '41', to: DOING }],
        },
      },
      T0,
    );
    move(h, 'NW-1');
    await h.flush();
    expect(h.jira.issues.doTransition).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      transition: { id: '41' },
    });
    expect(h.jira.issues.getIssue).not.toHaveBeenCalled();
  });

  it('reads the moves when it has none, and sends what the screen asked', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DOING] };
    h.write(
      'transition',
      'NW-1',
      'status',
      {
        ...DOING,
        fields: [{ id: 'resolution', kind: 'option', value: '5' }],
      },
      TODO,
    );
    await h.flush();
    expect(h.jira.issues.doTransition).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      transition: { id: `t${DOING.id}` },
      fields: { resolution: { id: '5' } },
    });
    expect(h.ops()).toEqual([]);
  });

  it('reads the issue for the worklog a move logged', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DOING] };
    h.write(
      'transition',
      'NW-1',
      'status',
      { ...DOING, worklog: { startedAt: T0, seconds: 600 } },
      TODO,
    );
    await h.flush();
    expect(h.log, 'once').toEqual(['settled NW-1', 'refresh NW-1']);
  });
});

describe('with no way to Jira', () => {
  it('waits offline, and goes when the connection is back', async () => {
    const h = offline();
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.jira.issues.assignIssue).not.toHaveBeenCalled();
    expect(h.ops()).toMatchObject([{ state: 'queued', attempts: 0 }]);

    h.world.online = true;
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issues.assignIssue).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
  });

  it('waits signed out', async () => {
    const h = outboxHarness();
    h.world.signedIn = false;
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.jira.issues.assignIssue).not.toHaveBeenCalled();
    expect(h.ops()).toHaveLength(1);
  });

  it('pauses everything on a 401, until signed in again', async () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(401));
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();

    expect(h.outbox.status().paused).toBe(true);
    expect(h.ops()).toHaveLength(2);
    expect(h.ops()[0]).toMatchObject({ state: 'queued', error: null });

    // Nothing goes, on this issue or another.
    h.jira.issues.assignIssue.mockClear();
    h.write('field', 'NW-2', 'duedate', '2026-11-02', null);
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issues.assignIssue).not.toHaveBeenCalled();
    expect(h.jira.issues.editIssue).not.toHaveBeenCalled();

    h.outbox.resume();
    await h.flush();
    expect(h.outbox.status().paused).toBe(false);
    expect(h.ops()).toEqual([]);
  });
});

describe('a 401 nothing signs in again for (an API token)', () => {
  const refusedOnce = async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(401));
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.outbox.status().paused).toBe(true);
    return h;
  };

  it('tries again after a backoff', async () => {
    const h = await refusedOnce();
    await vi.advanceTimersByTimeAsync(15_000);
    await h.flush();
    expect(h.outbox.status().paused).toBe(false);
    expect(h.jira.issues.assignIssue).toHaveBeenCalledTimes(2);
    expect(h.ops()).toEqual([]);
  });

  it('goes at once on Retry', async () => {
    const h = await refusedOnce();
    h.outbox.retry(h.ops()[0].id);
    await h.flush();
    expect(h.outbox.status().paused).toBe(false);
    expect(h.ops()).toEqual([]);
  });
});

describe('when the sign-in fails', () => {
  it('waits for sign-in, not counted as refused: Jira never saw it', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(
      new JiraAuthError('reauthorize', SIGN_IN_EXPIRED),
    );
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();

    expect(h.outbox.status().paused).toBe(true);
    expect(h.ops()).toMatchObject([
      { state: 'queued', error: SIGN_IN_EXPIRED },
    ]);
    expect(h.errorLog.filter((line) => line.startsWith('refused'))).toEqual([]);

    h.outbox.resume();
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('sends one an earlier version marked refused for the sign-in', async () => {
    const h = outboxHarness({
      before: (repo) => {
        const id = repo.add({
          issueKey: 'NW-1',
          kind: 'assign',
          target: 'assignee',
          payload: ANA,
          base: null,
          origin: 'app',
          createdAt: 0,
        });
        repo.setState(id, 'failed', { error: CLIENT_REFUSED });
      },
    });
    h.seed('NW-1');
    h.outbox.kick();
    await h.flush();

    expect(h.jira.issues.assignIssue).toHaveBeenCalled();
    expect(h.ops()).toEqual([]);
  });
});

describe('when Jira refuses', () => {
  it('fails with Jira’s reason, and later changes wait behind it', async () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issues.assignIssue.mockRejectedValueOnce(
      refused(400, 'Ana can’t be assigned.'),
    );
    const failed = h.write('assign', 'NW-1', 'assignee', ANA, null);
    const later = h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    const other = h.write('field', 'NW-2', 'duedate', '2026-11-02', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();

    expect(h.op(failed)).toMatchObject({
      state: 'failed',
      error: 'Ana can’t be assigned.',
    });
    expect(h.op(later)).toMatchObject({ state: 'queued' });
    expect(h.op(other)).toBeNull();
    expect(h.jira.issues.editIssue).toHaveBeenCalledTimes(1);

    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.op(later)).toMatchObject({ state: 'queued' });
    expect(h.jira.issues.assignIssue).toHaveBeenCalledTimes(1);
  });

  it('words a refusal with no message of its own', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(403));
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.op(id).error).toBe('Jira says you aren’t allowed to do this.');
  });

  it('goes again on retry, with what waited behind it', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const failed = h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    h.outbox.retry(failed as number);
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('tells the error log of a refusal, then of the retry that worked', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const failed = h.write('assign', 'NW-1', 'assignee', ANA, null) as number;
    const later = h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.errorLog).toEqual([
      `refused ${failed} ${h.outbox.status().entries[0].label}: No. (400, 1)`,
    ]);
    h.outbox.retry(failed);
    await h.flush();
    expect(h.errorLog.slice(1)).toEqual([
      `succeeded ${failed}`,
      `succeeded ${later}`,
    ]);
  });

  it('tells the error log a refused change was discarded', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const failed = h.write('assign', 'NW-1', 'assignee', ANA, null) as number;
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    h.outbox.discard(failed);
    expect(h.errorLog.at(-1)).toBe(`discarded ${failed}`);
  });

  it('discard puts the value back, reads the issue, frees what waited', async () => {
    const h = offline();
    h.seed('NW-1', { assignee_id: ME.id, jira: { assignee: null } });
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const failed = h.write('assign', 'NW-1', 'assignee', ANA, ME);
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ANA.id);

    h.outbox.discard(failed as number);
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ME.id);
    expect(h.log).toContain('refresh NW-1');

    h.outbox.kick();
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('won’t discard what is being sent', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    let attempted: unknown;
    h.jira.issues.assignIssue.mockImplementation(async () => {
      try {
        h.outbox.discard(h.ops()[0].id);
      } catch (error) {
        attempted = error;
      }
      expect(h.outbox.cancel(h.ops()[0].id)).toBe(false);
    });
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(String(attempted)).toContain('being sent to Jira');
  });

  it('undoes a move the workflow won’t make, and says why', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DONE] };
    const moved = move(h, 'NW-1');
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();

    expect(h.op(moved)).toBeNull();
    expect(h.issues.row('NW-1')?.status_id).toBe(TODO.id);
    expect(h.refusals).toEqual([
      {
        key: 'NW-1',
        message: 'The workflow doesn’t lead from where NW-1 is to Doing.',
        reason: 'no-path',
      },
    ]);
    // The issue's later changes go on with the next kick.
    h.outbox.kick();
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('passes on Jira’s words when it turns a move down', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DOING] };
    h.jira.issues.doTransition.mockRejectedValueOnce(
      refused(400, 'Log your time first.'),
    );
    move(h, 'NW-1');
    await h.flush();
    expect(h.refusals).toEqual([
      { key: 'NW-1', message: 'Log your time first.', reason: 'refused' },
    ]);
    // The user is asked to make it again: nothing for the error log.
    expect(h.errorLog.filter((line) => line.startsWith('refused'))).toEqual([]);
  });
});

describe('when Jira can’t be reached', () => {
  it('backs off, doubling, keeps the op and says why', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValue(refused(503, 'Down.'));
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.op(id)).toMatchObject({
      state: 'queued',
      attempts: 1,
      nextAt: T0 + 15_000,
      error: 'Down.',
    });

    // Not due: a plain kick leaves it.
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.assignIssue).toHaveBeenCalledTimes(1);

    // Its timer wakes the worker when it's due.
    h.world.time = T0 + 15_000;
    await vi.advanceTimersByTimeAsync(15_000);
    await h.flush();
    expect(h.jira.issues.assignIssue).toHaveBeenCalledTimes(2);
    expect(h.op(id)).toMatchObject({
      attempts: 2,
      nextAt: T0 + 15_000 + 30_000,
    });
  });

  it('stops doubling at half an hour', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValue(refused(500));
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await h.flush();
      h.outbox.kick({ now: true });
    }
    await h.flush();
    expect(h.op(id).nextAt - T0).toBe(30 * 60_000);
  });

  it('pushes one backing off when told it’s worth trying', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.ops()).toHaveLength(1);
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.ops()).toEqual([]);
  });

  it('honours Retry-After when it is longer', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(
      new RateLimitError('Slow down', 'Too many', {}, { retryAfterMs: 90_000 }),
    );
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.op(id)).toMatchObject({
      state: 'queued',
      nextAt: T0 + 90_000,
    });
  });

  it('waits out a rate limit’s pause without counting a try', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    Object.assign(h.jira, { pause: { until: () => T0 + 60_000 } });
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.jira.issues.assignIssue).not.toHaveBeenCalled();
    expect(h.op(id)).toMatchObject({ state: 'queued', attempts: 0 });
  });

  it('adopts what reached Jira before the answer was lost', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('comment.add', 'NW-1', 'local:1', {
      body: 'Hello',
      author: ME,
    });
    await h.flush();
    h.jira.issueComments.getComments.mockResolvedValue({
      comments: [
        {
          id: '55',
          body: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Hello' }],
              },
            ],
          },
          author: { accountId: ME.id },
          created: new Date(T0).toISOString(),
        },
      ],
    });
    h.outbox.kick({ now: true });
    await h.flush();

    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('55')?.body_md).toBe('Hello');
    expect(h.issueDetails.commentRow('local:1')).toBeNull();
  });

  // An edit stays apart from an add whose answer was lost: the look finds
  // it by the text it was sent with, and the edit follows it to Jira.
  it('won’t post twice when the text changed after the answer was lost', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await h.flush();
    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
    h.jira.issueComments.getComments.mockResolvedValue({
      comments: [
        {
          id: '55',
          body: {
            type: 'doc',
            version: 1,
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'One' }] },
            ],
          },
          author: { accountId: ME.id },
          created: new Date(T0).toISOString(),
        },
      ],
    });
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(1);
    expect(h.jira.issueComments.updateComment).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
  });

  it('sends it again when Jira doesn’t have it after all', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    h.write('comment.add', 'NW-1', 'local:1', comment('Hello'));
    await h.flush();
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueComments.getComments).toHaveBeenCalledTimes(1);
    expect(h.jira.issueComments.addComment).toHaveBeenCalledTimes(2);
    expect(h.ops()).toEqual([]);
  });

  it('forgets the look when the op is dropped', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(new Dropped('Gone'));
    const id = h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await h.flush();
    h.outbox.discard(id as number);
    // SQLite may give the next op the same id.
    h.write('comment.add', 'NW-1', 'local:2', comment('Two'));
    await h.flush();
    expect(h.jira.issueComments.getComments).not.toHaveBeenCalled();
    expect(h.ops()).toEqual([]);
  });

  it('looks before sending what a past run left mid-request', async () => {
    const h = outboxHarness({
      before: (repo) => {
        const id = repo.add({
          issueKey: 'NW-1',
          kind: 'comment.add',
          target: 'local:1',
          payload: comment('Hello'),
          base: null,
          origin: 'app',
          createdAt: T0,
        });
        repo.setState(id, 'pushing');
      },
    });
    expect(h.ops()).toMatchObject([{ state: 'queued' }]);
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issueComments.getComments).toHaveBeenCalledTimes(1);
  });
});

describe('a field someone else changed', () => {
  const edited = () => {
    const h = offline();
    h.seed('NW-1', { summary: 'Old', jira: { summary: 'Old' } });
    const id = h.write('field', 'NW-1', 'summary', 'Mine', 'Old') as number;
    h.world.online = true;
    return { h, id };
  };

  it('goes when Jira still has what it replaced', async () => {
    const { h } = edited();
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.editIssue).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      fields: { summary: 'Mine' },
    });
    expect(h.ops()).toEqual([]);
  });

  it('is done when Jira already has the new value', async () => {
    const { h } = edited();
    h.jira.fields['NW-1'].summary = 'Mine';
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.editIssue).not.toHaveBeenCalled();
    expect(h.ops()).toEqual([]);
  });

  it('asks the user otherwise, and overwrites nothing', async () => {
    const { h, id } = edited();
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.editIssue).not.toHaveBeenCalled();
    expect(h.op(id)).toMatchObject({
      state: 'conflict',
      theirs: 'Theirs',
      error: 'Changed in Jira since you edited it.',
    });
    expect(h.issues.row('NW-1')?.summary).toBe('Mine');
    expect(h.outbox.status().entries[0]).toMatchObject({ state: 'conflict' });
  });

  it('keep mine pushes over Jira’s value', async () => {
    const { h, id } = edited();
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.outbox.kick();
    await h.flush();
    h.outbox.keepMine(id);
    await h.flush();
    expect(h.jira.issues.editIssue).toHaveBeenCalledTimes(1);
    expect(h.ops()).toEqual([]);
  });

  it('keep theirs drops it and reads the issue', async () => {
    const { h, id } = edited();
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.outbox.kick();
    await h.flush();
    h.outbox.discard(id);
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.summary).toBe('Old');
    expect(h.log).toContain('refresh NW-1');
  });

  it('try now leaves a conflict for the user to pick', async () => {
    const { h, id } = edited();
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.outbox.kick();
    await h.flush();
    h.outbox.retryAll();
    await h.flush();
    expect(h.jira.issues.editIssue).not.toHaveBeenCalled();
    expect(h.op(id)).toMatchObject({ state: 'conflict', theirs: 'Theirs' });
  });

  it('keep mine does nothing unless it conflicts', () => {
    const { h, id } = edited();
    h.outbox.keepMine(id);
    expect(h.op(id).base).toBe('Old');
  });

  it('counts a conflict as Not saved on its row', async () => {
    const { h } = edited();
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.outbox.kick();
    await h.flush();
    expect(h.outbox.markers('NW-1').get('summary')).toEqual({
      syncError: 'Changed in Jira since you edited it.',
    });
  });
});

describe('coalescing', () => {
  it('two edits of a field: the first base, the last value', () => {
    const h = offline();
    h.seed('NW-1', { summary: 'One' });
    const id = h.write('field', 'NW-1', 'summary', 'Two', 'One');
    const again = h.write('field', 'NW-1', 'summary', 'Three', 'Two');
    expect(again).toBe(id);
    expect(h.ops()).toMatchObject([{ base: 'One', payload: 'Three' }]);
    expect(h.issues.row('NW-1')?.summary).toBe('Three');
  });

  it('a field back at its base is no change at all', () => {
    const h = offline();
    h.seed('NW-1', { summary: 'One' });
    h.write('field', 'NW-1', 'summary', 'Two', 'One');
    expect(h.write('field', 'NW-1', 'summary', 'One', 'Two')).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.summary).toBe('One');
  });

  it('different fields don’t merge', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('field', 'NW-1', 'summary', 'Two', 'One');
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    expect(h.ops()).toHaveLength(2);
  });

  it('a change takes over a failed op and sends it again', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    await h.flush();
    expect(h.op(id).state).toBe('failed');
    expect(h.write('assign', 'NW-1', 'assignee', ME, null)).toBe(id);
    await h.flush();
    expect(h.jira.issues.assignIssue).toHaveBeenLastCalledWith({
      issueIdOrKey: 'NW-1',
      accountId: ME.id,
    });
    expect(h.ops()).toEqual([]);
  });

  it('leaves an op in conflict for the user', async () => {
    const h = offline();
    h.seed('NW-1', { summary: 'Old', jira: { summary: 'Old' } });
    h.write('field', 'NW-1', 'summary', 'Mine', 'Old');
    h.jira.fields['NW-1'].summary = 'Theirs';
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    h.write('field', 'NW-1', 'summary', 'Newer', 'Mine');
    expect(h.ops().map((op) => op.state)).toEqual(['conflict', 'queued']);
  });

  it('merges a status while it waits, by status id', () => {
    const h = offline();
    h.seed('NW-1');
    const id = move(h, 'NW-1', DOING, TODO);
    expect(move(h, 'NW-1', DONE, DOING)).toBe(id);
    expect(h.ops()).toMatchObject([
      { base: { id: TODO.id }, payload: { id: DONE.id } },
    ]);
    expect(move(h, 'NW-1', TODO, DONE)).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.status_id).toBe(TODO.id);
  });

  // What a move carries is that move's: a later one goes after it.
  it('keeps time logged with a move a later move would replace', () => {
    const h = offline();
    h.seed('NW-1');
    const worklog = { startedAt: T0, seconds: 600 };
    move(h, 'NW-1', { ...DOING, worklog } as never, TODO);
    move(h, 'NW-1', DONE, DOING);
    expect(h.ops()).toMatchObject([
      { payload: { id: DOING.id, worklog } },
      { payload: { id: DONE.id } },
    ]);
  });

  it('keeps a move’s answers too, and goes on merging what follows it', () => {
    const h = offline();
    h.seed('NW-1');
    const fields = [{ id: 'f1', kind: 'text', value: 'Fixed' }];
    move(h, 'NW-1', { ...DOING, fields } as never, TODO);
    move(h, 'NW-1', DONE, DOING);
    move(h, 'NW-1', TODO, DONE);
    expect(h.ops()).toMatchObject([
      { payload: { id: DOING.id, fields } },
      { payload: { id: TODO.id } },
    ]);
  });

  it('keeps time logged on a move back to where Jira has it', () => {
    const h = offline();
    h.seed('NW-1');
    const worklog = { startedAt: T0, seconds: 600 };
    move(h, 'NW-1', DOING, TODO);
    move(h, 'NW-1', { ...TODO, worklog } as never, DOING);
    expect(h.ops()).toHaveLength(2);
  });

  it('merges an assignee while it waits, nobody included', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null);
    expect(h.write('assign', 'NW-1', 'assignee', ME, ANA)).toBe(id);
    expect(h.write('assign', 'NW-1', 'assignee', null, ME)).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.assignee_id).toBeNull();
  });

  it('a comment edit folds into its add', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    expect(h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' })).toBe(
      id,
    );
    expect(h.ops()).toMatchObject([
      {
        kind: 'comment.add',
        payload: { body: 'Two', author: ME },
      },
    ]);
    expect(h.issueDetails.commentRow('local:1')?.body_md).toBe('Two');
  });

  it('a comment edit takes over a waiting edit, keeping its base', () => {
    const h = offline();
    h.seed('NW-1');
    h.seedDetails('NW-1');
    h.issueDetails.putComment({
      id: '9',
      issue_key: 'NW-1',
      author_id: null,
      author_name: null,
      author_avatar: null,
      body_md: 'One',
      body_adf: null,
      created_at: 1,
      updated_at: 1,
    });
    const id = h.write('comment.edit', 'NW-1', '9', { body: 'Two' });
    expect(h.write('comment.edit', 'NW-1', '9', { body: 'Three' })).toBe(id);
    expect(h.ops()).toMatchObject([
      { base: { body: 'One' }, payload: { body: 'Three' } },
    ]);
    // Back at the original: nothing to send.
    expect(h.write('comment.edit', 'NW-1', '9', { body: 'One' })).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('9')?.body_md).toBe('One');
  });

  it('deleting a comment Jira never saw drops it, edits and all', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    expect(h.write('comment.delete', 'NW-1', 'local:1', null)).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('local:1')).toBeNull();
  });

  it('deleting a comment replaces its waiting edit', () => {
    const h = offline();
    h.seed('NW-1');
    h.issueDetails.putComment({
      id: '9',
      issue_key: 'NW-1',
      author_id: null,
      author_name: null,
      author_avatar: null,
      body_md: 'One',
      body_adf: null,
      created_at: 1,
      updated_at: 1,
    });
    h.write('comment.edit', 'NW-1', '9', { body: 'Two' });
    h.write('comment.delete', 'NW-1', '9', null);
    expect(h.ops()).toMatchObject([
      {
        kind: 'comment.delete',
        // Discarding it puts back the comment as Jira has it.
        base: { id: '9', body_md: 'One' },
      },
    ]);
  });

  it('the newest text wins when an add failed behind its edit', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    // The first edit came while the add's request was out.
    h.jira.issueComments.addComment.mockImplementationOnce(async () => {
      h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
      throw refused(400, 'Not now.');
    });
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await h.flush();
    expect(h.ops().map((op) => op.kind)).toEqual([
      'comment.add',
      'comment.edit',
    ]);

    h.write('comment.edit', 'NW-1', 'local:1', { body: 'Three' });
    expect(h.issueDetails.commentRow('local:1')?.body_md).toBe('Three');
    // Over a sync, too.
    h.outbox.reapply(['NW-1']);
    expect(h.issueDetails.commentRow('local:1')?.body_md).toBe('Three');
  });

  it('a worklog edit folds into its add', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('worklog.add', 'NW-1', 'local:1', worklog());
    expect(
      h.write(
        'worklog.edit',
        'NW-1',
        'local:1',
        { startedAt: T0, seconds: 7200, comment: 'Longer' },
        { startedAt: T0, seconds: 3600, comment: null },
      ),
    ).toBe(id);
    expect(h.ops()).toMatchObject([
      {
        kind: 'worklog.add',
        payload: { seconds: 7200, comment: 'Longer', issueSummary: 'Summary' },
      },
    ]);
    expect(h.worklogs.row('local:1')?.seconds).toBe(7200);
    expect(h.issueDetails.worklogRow('local:1')?.comment).toBe('Longer');
  });

  it('a worklog edit takes over a waiting edit; back at base it’s gone', () => {
    const h = offline();
    h.seed('NW-1');
    const week = worklogWeek(T0);
    h.worklogs.put({
      id: '9',
      week,
      issue_key: 'NW-1',
      issue_summary: 'Summary',
      epic_key: null,
      epic_summary: null,
      started_at: T0,
      seconds: 3600,
      comment: null,
      raw: '{}',
    });
    const base = { startedAt: T0, seconds: 3600, comment: null };
    const id = h.write(
      'worklog.edit',
      'NW-1',
      '9',
      { ...base, seconds: 7200 },
      base,
    );
    expect(
      h.write(
        'worklog.edit',
        'NW-1',
        '9',
        { ...base, seconds: 1800 },
        { ...base, seconds: 7200 },
      ),
    ).toBe(id);
    expect(h.ops()).toMatchObject([{ payload: { seconds: 1800 }, base }]);
    expect(
      h.write('worklog.edit', 'NW-1', '9', base, { ...base, seconds: 1800 }),
    ).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.worklogs.row('9')?.seconds).toBe(3600);
  });

  it('the newest values win when a worklog’s add failed behind its edit', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    const at = (seconds: number) => ({ startedAt: T0, seconds, comment: null });
    h.jira.issueWorklogs.addWorklog.mockImplementationOnce(async () => {
      h.write('worklog.edit', 'NW-1', 'local:1', at(1800), at(3600));
      throw refused(400, 'Not now.');
    });
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    await h.flush();

    h.write('worklog.edit', 'NW-1', 'local:1', at(7200), at(1800));
    h.outbox.reapply(['NW-1']);
    expect(h.worklogs.row('local:1')?.seconds).toBe(7200);
  });

  it('deleting a worklog not yet pushed drops it', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    expect(h.write('worklog.delete', 'NW-1', 'local:1', null)).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.worklogs.row('local:1')).toBeNull();
    expect(h.issueDetails.worklogRow('local:1')).toBeNull();
  });

  it('deleting a file not yet uploaded drops it', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('attachment.add', 'NW-1', 'local:1', {
      name: 'a.txt',
      type: 'text/plain',
      size: 1,
      author: ME,
    });
    expect(h.write('attachment.delete', 'NW-1', 'local:1', null)).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.attachmentRow('local:1')).toBeNull();
  });

  it('removing a link not yet made drops it', () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    const link = {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      side: 'outward',
      other: {
        key: 'NW-2',
        summary: '',
        status: TODO,
        type: null,
      },
    };
    h.write('relation.add', 'NW-1', 'local:1', link);
    expect(h.fieldsOf('NW-1').issuelinks).toHaveLength(1);
    expect(h.fieldsOf('NW-2').issuelinks).toHaveLength(1);
    expect(
      h.write('relation.delete', 'NW-1', 'local:1', link, link),
    ).toBeNull();
    expect(h.ops()).toEqual([]);
    expect(h.fieldsOf('NW-1').issuelinks).toEqual([]);
    expect(h.fieldsOf('NW-2').issuelinks).toEqual([]);
  });

  it('a text that took a later edit goes after the files it now shows', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('comment.add', 'NW-1', 'local:c', comment('One'));
    const file = h.write('attachment.add', 'NW-1', 'local:f', {
      name: 'a.png',
      type: 'image/png',
      size: 1,
      author: ME,
    });
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'mediaSingle',
          content: [{ type: 'media', attrs: { id: 'local:f', alt: 'a.png' } }],
        },
      ],
    };
    const later = h.write('comment.edit', 'NW-1', 'local:c', {
      body: 'Two',
      adf,
    }) as number;

    expect(later).toBeGreaterThan(file as number);
    expect(h.op(id)).toBeNull();
    expect(h.ops().map((op) => op.kind)).toEqual([
      'attachment.add',
      'comment.add',
    ]);
    expect(h.op(later)).toMatchObject({
      target: 'local:c',
      createdAt: T0,
      payload: { body: 'Two', adf },
    });
  });
});

describe('cancelling', () => {
  it('drops a queued op and puts back what it changed', () => {
    const h = offline();
    h.seed('NW-1');
    const id = move(h, 'NW-1') as number;
    expect(h.outbox.cancel(id)).toBe(true);
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.status_id).toBe(TODO.id);
    expect(h.lastChange()?.keys).toEqual(['NW-1']);
  });

  it('keeps later changes standing over what it put back', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('assign', 'NW-1', 'assignee', ANA, null) as number;
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.outbox.cancel(id);
    expect(h.fieldsOf('NW-1').duedate).toBe('2026-11-01');
  });

  it('says false for one that is gone', () => {
    const h = offline();
    expect(h.outbox.cancel(99)).toBe(false);
  });
});

describe('discarding', () => {
  it('takes the edits of what it made with it', () => {
    const h = offline();
    h.seed('NW-1');
    const id = h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    h.jira.issues.assignIssue.mockClear();
    h.repo.add({
      issueKey: 'NW-1',
      kind: 'comment.edit',
      target: 'local:1',
      payload: { body: 'Two' },
      base: { body: 'One' },
      origin: 'app',
      createdAt: T0,
    });
    h.outbox.discard(id as number);
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('local:1')).toBeNull();
  });

  it('doesn’t read the issue offline', () => {
    const h = offline();
    h.seed('NW-1');
    h.outbox.discard(move(h, 'NW-1') as number);
    expect(h.log).toEqual([]);
  });

  // Its comment has nowhere to go: Jira will never know that key.
  it('takes a new issue’s later changes with it', async () => {
    const h = offline();
    const id = h.write('issue.create', 'NEW-0000000A', 'NEW-0000000A', {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'New',
      description: null,
      assignee: null,
      reporter: ME,
      epic: null,
    });
    h.write('comment.add', 'NEW-0000000A', 'local:1', comment('Hi'));
    h.outbox.discard(id as number);
    expect(h.ops()).toEqual([]);
  });
});

describe('an assignment Jira confirms', () => {
  it('takes an issue given to someone else out of My work', async () => {
    const h = outboxHarness();
    h.seed('NW-1', { assignee_id: ME.id });
    h.issues.joinList('assigned', 'NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, ME);
    expect(h.issues.list('assigned').map((one) => one.key)).toEqual(['NW-1']);
    await h.flush();
    expect(h.issues.list('assigned')).toEqual([]);
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ANA.id);
  });

  it('keeps it in My work while Jira hasn’t answered', () => {
    const h = offline();
    h.seed('NW-1', { assignee_id: ME.id });
    h.issues.joinList('assigned', 'NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, ME);
    expect(h.issues.list('assigned').map((one) => one.key)).toEqual(['NW-1']);
  });

  it('puts an issue given to the user in My work', async () => {
    const h = outboxHarness();
    h.seed('NW-1', { assignee_id: ANA.id });
    h.write('assign', 'NW-1', 'assignee', ME, ANA);
    await h.flush();
    expect(h.issues.list('assigned').map((one) => one.key)).toEqual(['NW-1']);
  });
});

describe('sync writes', () => {
  it('put a waiting status back over Jira’s copy', () => {
    const h = offline();
    h.seed('NW-1');
    move(h, 'NW-1');
    h.seed('NW-1', { jira: { summary: 'From Jira' } });
    expect(h.issues.row('NW-1')?.status_id).toBe(DOING.id);
    expect(h.fieldsOf('NW-1')).toMatchObject({
      summary: 'From Jira',
      status: { name: DOING.name },
    });
  });

  it('put a waiting comment back over a new thread', () => {
    const h = offline();
    h.seed('NW-1');
    h.seedDetails('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', comment('Mine'));
    h.seedDetails('NW-1', 'Jira’s description');
    expect(h.issueDetails.comments('NW-1').map((c) => c.body)).toEqual([
      'Mine',
    ]);
  });

  it('put waiting edits back, in order, on every issue they touch', () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.write('relation.add', 'NW-1', 'local:1', {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      side: 'outward',
      other: { key: 'NW-2', summary: '', status: TODO, type: null },
    });
    h.seed('NW-2', { jira: { issuelinks: [] } });
    expect(h.fieldsOf('NW-2').issuelinks).toMatchObject([
      { id: 'local:1', inwardIssue: { key: 'NW-1' } },
    ]);
  });

  it('put a waiting worklog back over the week Jira sent', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    h.worklogs.replaceWeek(worklogWeek(T0), []);
    expect(h.worklogs.row('local:1')).not.toBeNull();
  });

  it('take a waiting delete back out of the week Jira sent', () => {
    const h = offline();
    h.seed('NW-1');
    const week = worklogWeek(T0);
    const row = {
      id: '9',
      week,
      issue_key: 'NW-1',
      issue_summary: 'Summary',
      epic_key: null,
      epic_summary: null,
      started_at: T0,
      seconds: 60,
      comment: null,
      raw: '{}',
    };
    h.worklogs.put(row);
    h.write('worklog.delete', 'NW-1', '9', null);
    h.worklogs.replaceWeek(week, [row]);
    expect(h.worklogs.row('9')).toBeNull();
  });

  it('bring a new issue back to a list Jira replaced, with its later changes', () => {
    const h = offline();
    h.write('issue.create', 'NEW-0000000A', 'NEW-0000000A', {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'New',
      description: null,
      assignee: ME,
      reporter: ME,
      epic: null,
    });
    h.write('field', 'NEW-0000000A', 'summary', 'Newer', 'New');
    h.issues.replaceList('assigned', []);
    expect(h.issues.row('NEW-0000000A')?.summary).toBe('Newer');
    expect(h.issues.list('assigned').map((issue) => issue.key)).toEqual([
      'NEW-0000000A',
    ]);
  });

  it('reapply with no keys puts back everything', () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('assign', 'NW-2', 'assignee', ANA, null);
    h.issues.putRow({ ...h.issues.row('NW-1')!, assignee_id: null });
    h.issues.putRow({ ...h.issues.row('NW-2')!, assignee_id: null });
    h.outbox.reapply();
    expect(h.issues.row('NW-1')?.assignee_id).toBe(ANA.id);
    expect(h.issues.row('NW-2')?.assignee_id).toBe(ANA.id);
  });
});

describe('local ids', () => {
  it('a comment takes Jira’s id, and later changes follow it', async () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.write('comment.delete', 'NW-1', 'other', null);
    h.world.online = true;
    h.jira.issueComments.deleteComment.mockRejectedValueOnce(refused(404));
    h.outbox.kick();
    await h.flush();
    expect(h.outbox.jiraId('local:1')).toBe('101');
    expect(h.issueDetails.commentRow('101')?.body_md).toBe('One');
    expect(h.issueDetails.commentRow('local:1')).toBeNull();
    // The thread still knows its local id: an edit opened on it follows.
    expect(h.issueDetails.comments('NW-1')).toContainEqual(
      expect.objectContaining({ id: '101', localId: 'local:1' }),
    );
  });

  it('an edit queued behind the push goes under Jira’s id', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockImplementationOnce(async () => {
      // Too late to fold in: the request is out.
      h.write('comment.edit', 'NW-1', 'local:1', { body: 'Two' });
      return { id: '55', created: new Date(T0).toISOString() } as never;
    });
    h.write('comment.add', 'NW-1', 'local:1', comment('One'));
    await h.flush();
    expect(h.jira.issueComments.updateComment).toHaveBeenCalledWith(
      expect.objectContaining({ issueIdOrKey: 'NW-1', id: '55' }),
    );
    expect(h.ops()).toEqual([]);
  });

  it('a worklog takes Jira’s id in both its rows', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    await h.flush();
    expect(h.outbox.jiraId('local:1')).toBe('101');
    expect(h.worklogs.row('101')).toMatchObject({
      seconds: 3600,
      issue_key: 'NW-1',
    });
    expect(h.issueDetails.worklogRow('101')?.seconds).toBe(3600);
    expect(h.worklogs.row('local:1')).toBeNull();
    expect(h.issueDetails.worklogRow('local:1')).toBeNull();
  });

  it('a file takes Jira’s id, and an image stays cached', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.files.bytes.set('local:1', new Uint8Array([1, 2]));
    h.write('attachment.add', 'NW-1', 'local:1', {
      name: 'a.png',
      type: 'image/png',
      size: 2,
      author: ME,
    });
    await h.flush();
    expect(h.outbox.jiraId('local:1')).toBe('101');
    expect(h.issueDetails.attachmentRow('101')?.filename).toBe('a.png');
    expect(h.issueDetails.attachmentRow('local:1')).toBeNull();
    expect(h.files.settled).toEqual([['local:1', '101', true]]);
  });

  it('fails a file no longer on this computer', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    const id = h.write('attachment.add', 'NW-1', 'local:1', {
      name: 'a.png',
      type: 'image/png',
      size: 2,
      author: ME,
    });
    await h.flush();
    expect(h.op(id)).toMatchObject({
      state: 'failed',
      error: 'The file is no longer on this computer.',
    });
  });

  it('a link takes Jira’s id on both issues, and a removal follows', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issueLinks.linkIssues.mockImplementationOnce(async (request) => {
      h.write('relation.delete', 'NW-1', 'local:1', null);
      h.jira.fields['NW-1'].issuelinks = [
        {
          id: '77',
          type: request.type,
          outwardIssue: { key: 'NW-2' },
        },
      ];
    });
    h.write('relation.add', 'NW-1', 'local:1', {
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      side: 'outward',
      other: { key: 'NW-2', summary: '', status: TODO, type: null },
    });
    await h.flush();
    expect(h.outbox.jiraId('local:1')).toBe('77');
    expect(h.jira.issueLinks.deleteIssueLink).toHaveBeenCalledWith({
      linkId: '77',
    });
    expect(h.ops()).toEqual([]);
  });

  it('a removal queued under the other issue follows it too', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issueLinks.linkIssues.mockImplementationOnce(async (request) => {
      h.repo.add({
        issueKey: 'NW-2',
        kind: 'relation.delete',
        target: 'local:1',
        payload: null,
        base: null,
        origin: 'app',
        createdAt: T0,
      });
      h.jira.fields['NW-1'].issuelinks = [
        { id: '77', type: request.type, outwardIssue: { key: 'NW-2' } },
      ];
    });
    h.write('relation.add', 'NW-1', 'local:1', {
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      side: 'outward',
      other: { key: 'NW-2', summary: '', status: TODO, type: null },
    });
    await h.flush();
    h.outbox.kick({ now: true });
    await h.flush();
    expect(h.jira.issueLinks.deleteIssueLink).toHaveBeenCalledWith({
      linkId: '77',
    });
    expect(h.ops()).toEqual([]);
  });

  it('a new issue moves to Jira’s key, its later changes after it', async () => {
    const h = offline();
    const key = 'NEW-0000000A';
    h.write('issue.create', key, key, {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'New',
      description: null,
      assignee: null,
      reporter: ME,
      epic: null,
    });
    h.write('comment.add', key, 'local:1', comment('Hi'));
    h.world.online = true;
    h.outbox.kick();
    await h.flush();

    expect(h.jira.issues.createIssue).toHaveBeenCalledWith({
      fields: {
        project: { key: 'NW' },
        issuetype: { id: '1' },
        summary: 'New',
      },
    });
    expect(h.issues.row(key)).toBeNull();
    expect(h.issues.row('NW-100')?.id).toBe('10001');
    expect(h.renames).toEqual([[key, 'NW-100']]);
    expect(h.outbox.jiraId(key)).toBe('NW-100');
    expect(h.jira.issueComments.addComment).toHaveBeenCalledWith(
      expect.objectContaining({ issueIdOrKey: 'NW-100' }),
    );
    expect(h.ops()).toEqual([]);
  });

  it('never asks Jira for a temporary key', async () => {
    const h = outboxHarness();
    const key = 'NEW-0000000A';
    h.write('issue.create', key, key, {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'New',
      description: null,
      assignee: null,
      reporter: ME,
      epic: null,
    });
    await h.flush();
    expect(h.log).toContain('refresh NW-100');
    expect(h.log).not.toContain(`refresh ${key}`);
  });

  it('links waiting under other issues follow a new key', async () => {
    const h = offline();
    const key = 'NEW-0000000A';
    h.seed('NW-1');
    h.write('issue.create', key, key, {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'New',
      description: null,
      assignee: null,
      reporter: ME,
      epic: null,
    });
    const link = h.write('relation.add', 'NW-1', 'local:1', {
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      side: 'outward',
      other: { key, summary: 'New', status: TODO, type: 'Task' },
    });
    // Sent first: it moves behind the create, seen from the new issue.
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.op(link)).toBeNull();
    expect(h.jira.issueLinks.linkIssues).toHaveBeenCalledTimes(1);
    expect(h.jira.issueLinks.linkIssues).toHaveBeenCalledWith(
      expect.objectContaining({ type: { name: 'Relates' } }),
    );
    expect(h.ops()).toEqual([]);
  });
});

describe('drafts', () => {
  const draft = (h: Harness, key = 'D-1') =>
    h.write('issue.create', key, key, {
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      status: TODO,
      summary: 'Draft',
      description: null,
      assignee: null,
      reporter: ME,
      epic: null,
    });

  it('never pushes, and isn’t waiting for Jira', async () => {
    const h = outboxHarness();
    draft(h);
    h.write('comment.add', 'D-1', 'local:1', comment('Hi'));
    h.write('field', 'D-1', 'duedate', '2026-11-01', null);
    h.outbox.kick({ now: true });
    await h.flush();

    expect(h.jira.issues.createIssue).not.toHaveBeenCalled();
    expect(h.jira.issueComments.addComment).not.toHaveBeenCalled();
    expect(h.ops()).toHaveLength(3);
    expect(h.outbox.status().entries).toEqual([]);
    expect(h.outbox.markers('D-1').size).toBe(0);
    expect(h.outbox.issuePending().size).toBe(0);
    expect(h.issues.list('drafts').map((issue) => issue.key)).toEqual(['D-1']);
  });

  it('keeps its ops, and its files, for Publish', () => {
    const h = outboxHarness();
    draft(h);
    h.write('attachment.add', 'D-1', 'local:1', {
      name: 'a.txt',
      type: 'text/plain',
      size: 1,
      author: ME,
    });
    expect(h.outbox.issueKeys()).toEqual(['D-1']);
    expect(h.outbox.fileTargets()).toEqual(['local:1']);
  });

  it('publish folds fields into the create; the rest goes after, in order', async () => {
    const h = offline();
    draft(h);
    h.write('assign', 'D-1', 'assignee', ANA, null);
    h.write('field', 'D-1', 'summary', 'Published', 'Draft');
    h.write('field', 'D-1', 'duedate', '2026-11-01', null);
    h.write('field', 'D-1', 'parent', { key: 'NW-9', summary: 'Epic' }, null);
    const rich = { type: 'doc', version: 1, content: [] };
    h.write('field', 'D-1', 'description', rich, null);
    h.write('comment.add', 'D-1', 'local:1', comment('Hi'));

    const [key] = h.outbox.publishDrafts(['D-1', 'NW-1']);

    expect(key).toMatch(/^NEW-[0-9A-F]{8}$/);
    expect(h.renames).toEqual([['D-1', key]]);
    expect(h.issues.list('drafts')).toEqual([]);
    expect(h.issues.row('D-1')).toBeNull();
    expect(h.ops().map((op) => op.kind)).toEqual([
      'issue.create',
      'field',
      'comment.add',
    ]);
    expect(h.ops()[0]).toMatchObject({
      issueKey: key,
      target: key,
      payload: {
        summary: 'Published',
        assignee: ANA,
        epic: { key: 'NW-9', summary: 'Epic' },
        fields: { duedate: '2026-11-01' },
      },
    });

    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.jira.issues.createIssue).toHaveBeenCalledWith({
      fields: {
        project: { key: 'NW' },
        issuetype: { id: '1' },
        summary: 'Published',
        assignee: { accountId: ANA.id },
        parent: { key: 'NW-9' },
        duedate: '2026-11-01',
      },
    });
    expect(h.ops()).toEqual([]);
  });

  it('publish ignores what isn’t a draft', () => {
    const h = offline();
    expect(h.outbox.publishDrafts(['NW-1'])).toEqual([]);
    expect(h.changes).toEqual([]);
  });

  it('waits for Jira: published under the key Jira gave it', async () => {
    const h = outboxHarness();
    draft(h);
    h.write('comment.add', 'D-1', 'local:1', comment('Hi'));
    const [key] = h.outbox.publishDrafts(['D-1']);

    const outcome = await h.outbox.whenPublished('D-1');

    expect(outcome).toEqual({ state: 'published', key: 'NW-100' });
    expect(h.renames).toEqual([
      ['D-1', key],
      [key, 'NW-100'],
    ]);
  });

  it('refused, it is the draft again, its changes waiting for Publish', async () => {
    const h = outboxHarness();
    draft(h);
    h.write('comment.add', 'D-1', 'local:1', comment('Hi'));
    h.jira.issues.createIssue.mockRejectedValueOnce(
      refused(400, 'Summary is too long.'),
    );
    const [key] = h.outbox.publishDrafts(['D-1']);

    const outcome = await h.outbox.whenPublished('D-1');

    expect(outcome).toEqual({
      state: 'failed',
      key: 'D-1',
      error: expect.stringContaining('Summary is too long.'),
    });
    expect(h.renames).toEqual([
      ['D-1', key],
      [key, 'D-1'],
    ]);
    expect(h.issues.list('drafts').map((issue) => issue.key)).toEqual(['D-1']);
    expect(h.ops().map((op) => [op.issueKey, op.kind, op.state])).toEqual([
      ['D-1', 'issue.create', 'queued'],
      ['D-1', 'comment.add', 'queued'],
    ]);
    // Not a change refused: nothing waits for Jira.
    expect(h.outbox.status().entries).toEqual([]);
    await h.flush();
    expect(h.jira.issueComments.addComment).not.toHaveBeenCalled();

    // Published again, it goes.
    h.outbox.publishDrafts(['D-1']);
    expect(await h.outbox.whenPublished('D-1')).toEqual({
      state: 'published',
      key: 'NW-100',
    });
  });

  it('offline, it waits under its new key', async () => {
    const h = offline();
    draft(h);
    const [key] = h.outbox.publishDrafts(['D-1']);

    expect(await h.outbox.whenPublished('D-1')).toEqual({
      state: 'queued',
      key,
    });
    expect(h.jira.issues.createIssue).not.toHaveBeenCalled();
  });

  it('Jira not answering: it waits under its new key, and tries again', async () => {
    const h = outboxHarness();
    draft(h);
    h.jira.issues.createIssue.mockRejectedValueOnce(refused(503));
    const [key] = h.outbox.publishDrafts(['D-1']);

    expect(await h.outbox.whenPublished('D-1')).toEqual({
      state: 'queued',
      key,
    });
    expect(h.ops()[0]).toMatchObject({ issueKey: key, state: 'queued' });
  });

  it('says there was no draft to publish', async () => {
    const h = outboxHarness();
    expect(await h.outbox.whenPublished('D-9')).toEqual({
      state: 'failed',
      key: 'D-9',
      error: 'No draft to publish.',
    });
  });

  it('discard drops it and all under it; undo puts it back', () => {
    const h = offline();
    h.seed('NW-1');
    draft(h);
    h.write('comment.add', 'D-1', 'local:1', comment('Hi'));
    // A link to it from another issue waits with it.
    h.write('relation.add', 'NW-1', 'local:2', {
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      side: 'outward',
      other: { key: 'D-1', summary: 'Draft', status: TODO, type: 'Task' },
    });
    const before = h.ops();
    expect(before.map((op) => op.issueKey)).toEqual(['D-1', 'D-1', 'D-1']);

    const kept = h.outbox.discardDrafts(['D-1', 'NW-1']);

    expect(h.ops()).toEqual([]);
    expect(h.issues.row('D-1')).toBeNull();
    expect(h.discarded).toEqual([['D-1']]);
    expect(kept.map((op) => op.kind)).toEqual([
      'issue.create',
      'comment.add',
      'relation.add',
    ]);

    h.outbox.restoreDrafts(kept);
    expect(h.ops().map((op) => op.kind)).toEqual([
      'issue.create',
      'comment.add',
      'relation.add',
    ]);
    expect(h.issues.row('D-1')?.summary).toBe('Draft');
    expect(h.issueDetails.commentRow('local:1')?.body_md).toBe('Hi');
    expect(h.fieldsOf('NW-1').issuelinks).toHaveLength(1);
  });

  describe('in a draft epic', () => {
    const story = (h: Harness, key: string, epic: string) =>
      h.write('issue.create', key, key, {
        projectKey: 'NW',
        type: { id: '2', name: 'Story' },
        status: TODO,
        summary: `Story ${key}`,
        description: null,
        assignee: null,
        reporter: ME,
        epic: { key: epic, summary: 'Epic' },
      });
    const created = (h: Harness) => {
      let next = 100;
      h.jira.issues.createIssue.mockImplementation(async () => {
        const n = next++;
        return { id: `1${n}`, key: `NW-${n}` };
      });
    };
    const sent = (h: Harness) =>
      h.jira.issues.createIssue.mock.calls.map(
        ([request]) =>
          (request as { fields: { summary: string; parent?: { key: string } } })
            .fields,
      );

    it('publishes the epic with its stories, and the stories go in the key Jira gave it', async () => {
      const h = offline();
      created(h);
      draft(h, 'D-1');
      story(h, 'D-2', 'D-1');
      story(h, 'D-3', 'D-1');

      // Only the stories are picked: the epic goes first, with them.
      const keys = h.outbox.publishDrafts(['D-2', 'D-3']);
      expect(keys).toHaveLength(3);
      expect(h.renames.map(([from]) => from)).toEqual(['D-1', 'D-2', 'D-3']);
      const epic = h.renames[0][1];
      expect(h.ops().map((op) => op.payload)).toEqual([
        expect.objectContaining({ epic: null }),
        expect.objectContaining({ epic: { key: epic, summary: 'Epic' } }),
        expect.objectContaining({ epic: { key: epic, summary: 'Epic' } }),
      ]);

      h.world.online = true;
      h.outbox.kick();
      await h.flush();

      expect(sent(h)).toEqual([
        expect.not.objectContaining({ parent: expect.anything() }),
        expect.objectContaining({
          summary: 'Story D-2',
          parent: { key: 'NW-100' },
        }),
        expect.objectContaining({
          summary: 'Story D-3',
          parent: { key: 'NW-100' },
        }),
      ]);
      expect(h.ops()).toEqual([]);
    });

    it('a story waits while its epic is a draft, and goes once the epic is in Jira', async () => {
      const h = outboxHarness();
      created(h);
      draft(h, 'D-1');
      story(h, 'NEW-0000000B', 'D-1');
      h.outbox.kick({ now: true });
      await h.flush();
      expect(h.jira.issues.createIssue).not.toHaveBeenCalled();

      h.outbox.publishDrafts(['D-1']);
      await h.flush();

      expect(sent(h)).toEqual([
        expect.objectContaining({ summary: 'Draft' }),
        expect.objectContaining({ parent: { key: 'NW-100' } }),
      ]);
      expect(h.ops()).toEqual([]);
    });

    it('an epic Jira refuses is a draft again, and its stories name it again', async () => {
      const h = outboxHarness();
      draft(h, 'D-1');
      story(h, 'D-2', 'D-1');
      h.jira.issues.createIssue.mockRejectedValueOnce(
        refused(400, 'Summary is too long.'),
      );
      const [, story2] = h.outbox.publishDrafts(['D-2']);

      expect(await h.outbox.whenPublished('D-1')).toMatchObject({
        state: 'failed',
        key: 'D-1',
      });
      expect(h.jira.issues.createIssue).toHaveBeenCalledTimes(1);
      expect(
        h.op(h.ops().find((op) => op.issueKey === story2)!.id),
      ).toMatchObject({
        state: 'queued',
        payload: { epic: { key: 'D-1' } },
      });
    });
  });

  it('a link from an issue to a draft is kept under the draft, from its side', () => {
    const h = offline();
    h.seed('NW-1');
    draft(h);
    h.write('relation.add', 'NW-1', 'local:1', {
      type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      side: 'outward',
      other: { key: 'D-1', summary: 'Draft', status: TODO, type: 'Task' },
    });
    expect(h.ops()[1]).toMatchObject({
      issueKey: 'D-1',
      payload: { side: 'inward', other: { key: 'NW-1' } },
    });
  });
});

describe('what a worklog tells its week', () => {
  const week = worklogWeek(T0);

  const stored = (h: Harness) =>
    h.worklogs.put({
      id: '9',
      week,
      issue_key: 'NW-1',
      issue_summary: 'Summary',
      epic_key: null,
      epic_summary: null,
      started_at: T0,
      seconds: 3600,
      comment: null,
      raw: '{}',
    });

  /** Its week shows it: the worklogs written (windows read them again). */
  const toldWeek = (h: Harness) => {
    expect(h.lastChange()?.keys).toEqual(['NW-1']);
    expect(h.written()).toContain('worklogs');
  };

  it('a delete tells it, on an op that stays', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    h.written();
    h.write('worklog.delete', 'NW-1', '9', null);
    toldWeek(h);
  });

  it('a delete that drops a worklog not yet in Jira tells it', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    h.written();
    h.write('worklog.delete', 'NW-1', 'local:1', null);
    toldWeek(h);
  });

  it('a delete that drops an edited worklog leaves the week it ended up in', () => {
    const h = offline();
    h.seed('NW-1');
    const later = T0 + 7 * 24 * 3600_000;
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    h.write('worklog.edit', 'NW-1', 'local:1', {
      startedAt: later,
      seconds: 60,
      comment: null,
    });
    expect(h.worklogs.week(worklogWeek(later)).length).toBe(1);
    h.written();
    h.write('worklog.delete', 'NW-1', 'local:1', null);
    toldWeek(h);
    expect(h.worklogs.week(worklogWeek(later))).toEqual([]);
  });

  it('a delete behind a waiting edit tells it', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    const base = { startedAt: T0, seconds: 3600, comment: null };
    h.write('worklog.edit', 'NW-1', '9', { ...base, seconds: 60 }, base);
    h.written();
    h.write('worklog.delete', 'NW-1', '9', null);
    expect(h.ops().map((op) => op.kind)).toEqual([
      'worklog.edit',
      'worklog.delete',
    ]);
    toldWeek(h);
  });

  it('a delete behind the add’s push tells it', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    let tables: string[] = [];
    h.jira.issueWorklogs.addWorklog.mockImplementationOnce(async () => {
      h.written();
      h.write('worklog.delete', 'NW-1', 'local:1', null);
      tables = h.written();
      return { id: '55', timeSpentSeconds: 3600 } as never;
    });
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    await h.flush();
    expect(tables).toContain('worklogs');
    expect(h.jira.issueWorklogs.deleteWorklog).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '55',
    });
  });

  it('a delete of a worklog no week holds writes none', () => {
    const h = offline();
    h.seed('NW-1');
    h.written();
    h.write('worklog.delete', 'NW-1', '9', null);
    expect(h.lastChange()).toEqual({ keys: ['NW-1'] });
    expect(h.written()).not.toContain('worklogs');
  });

  it('a delete with its base named by the caller keeps it', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    const row = h.worklogs.row('9');
    h.written();
    h.write('worklog.delete', 'NW-1', '9', null, { row, issueRow: null });
    expect(h.ops()[0].base).toEqual({ row, issueRow: null });
    toldWeek(h);
  });

  it('cancelling and discarding a delete tell it, and put it back', () => {
    const h = offline();
    h.seed('NW-1');
    stored(h);
    const id = h.write('worklog.delete', 'NW-1', '9', null) as number;
    h.written();
    h.outbox.cancel(id);
    toldWeek(h);
    expect(h.worklogs.row('9')).not.toBeNull();

    const again = h.write('worklog.delete', 'NW-1', '9', null) as number;
    h.written();
    h.outbox.discard(again);
    toldWeek(h);
    expect(h.worklogs.row('9')).not.toBeNull();
  });

  it('a push tells it, through the outbox its week reads', async () => {
    const h = outboxHarness();
    h.seed('NW-1');
    stored(h);
    h.write('worklog.delete', 'NW-1', '9', null);
    h.written();
    await h.flush();
    // The row went at the write; the push moves its op (pushing, then
    // done), which the week's pending marks are read from.
    expect(h.written()).toContain('outbox');
    expect(QUERY_READS.worklogs).toContain('outbox');
  });

  it('an add and an edit tell theirs, a moved one going to its new week', () => {
    const h = offline();
    h.seed('NW-1');
    h.written();
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    toldWeek(h);
    stored(h);
    const later = T0 + 7 * 24 * 3600_000;
    h.written();
    h.write(
      'worklog.edit',
      'NW-1',
      '9',
      { startedAt: later, seconds: 60, comment: null },
      { startedAt: T0, seconds: 60, comment: null },
    );
    toldWeek(h);
    expect(h.worklogs.row('9')?.week).toBe(worklogWeek(later));
  });
});

describe('what windows show', () => {
  it('lists each change with its label and text to copy', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', comment('Hello there'));
    h.write('worklog.add', 'NW-1', 'local:2', {
      ...worklog(),
      comment: 'Worked',
    });
    h.write('assign', 'NW-1', 'assignee', null, null);
    expect(h.outbox.status()).toMatchObject({
      paused: false,
      entries: [
        {
          issueKey: 'NW-1',
          kind: 'comment.add',
          target: 'local:1',
          label: 'Comment: “Hello there”',
          state: 'queued',
          copyText: 'Hello there',
          createdAt: T0,
        },
        { kind: 'worklog.add', copyText: 'Worked' },
        { kind: 'assign', label: 'Unassigned', copyText: undefined },
      ],
    });
  });

  it('marks what waits and what Jira refused, by target', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issueComments.addComment.mockRejectedValueOnce(
      refused(400, 'No comment.'),
    );
    h.write('comment.add', 'NW-1', 'local:1', comment('Hi'));
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect([...h.outbox.markers('NW-1')]).toEqual([
      ['local:1', { syncError: 'No comment.' }],
      ['assignee', { pending: true }],
    ]);
    expect([...h.outbox.issuePending()]).toEqual([
      ['NW-1', { assignee: { pending: true } }],
    ]);
  });

  it('marks a status per issue, and worklogs by id', async () => {
    const h = offline();
    h.seed('NW-1');
    move(h, 'NW-1');
    h.write('worklog.add', 'NW-1', 'local:1', worklog());
    expect([...h.outbox.issuePending()]).toEqual([
      ['NW-1', { status: { pending: true } }],
    ]);
    expect([...h.outbox.worklogMarkers()]).toEqual([
      ['local:1', { pending: true }],
    ]);
  });

  it('says which op last touched a target', () => {
    const h = offline();
    h.seed('NW-1');
    h.write('comment.add', 'NW-1', 'local:1', comment('Hi'));
    h.write('comment.delete', 'NW-1', 'x', null);
    expect(h.outbox.pendingFor('NW-1', 'x')).toMatchObject({
      kind: 'comment.delete',
    });
    expect(h.outbox.pendingFor('NW-1', 'none')).toBeUndefined();
  });

  it('try now sends everything waiting, refused ones too', async () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('assign', 'NW-2', 'assignee', ANA, null);
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    expect(h.ops().map((op) => op.state)).toEqual(['failed']);
    h.outbox.pause();
    h.outbox.retryAll();
    await h.flush();
    expect(h.ops()).toEqual([]);
    expect(h.outbox.status().paused).toBe(false);
  });
});

describe('what changes to several issues came to', () => {
  it('done once Jira has them; refused, with Jira’s reason', async () => {
    const h = offline();
    h.seed('NW-1');
    h.seed('NW-2');
    h.jira.issues.assignIssue.mockRejectedValueOnce(
      refused(400, 'Ana can’t be assigned.'),
    );
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    h.write('assign', 'NW-2', 'assignee', ANA, null);
    h.world.online = true;

    const answers = h.outbox.whenPushed([
      { key: 'NW-1', kind: 'assign' },
      { key: 'NW-2', kind: 'assign' },
    ]);
    h.outbox.kick();
    await h.flush();

    expect(await answers).toEqual([
      { key: 'NW-1', state: 'failed', error: 'Ana can’t be assigned.' },
      { key: 'NW-2', state: 'done' },
    ]);
  });

  it('hears why a move was undone at once', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DONE] };
    move(h, 'NW-1');
    h.world.online = true;

    const answers = h.outbox.whenPushed([
      { key: 'NW-1', kind: 'transition', target: 'status' },
    ]);
    h.outbox.kick();
    await h.flush();

    expect(await answers).toEqual([
      {
        key: 'NW-1',
        state: 'failed',
        error: 'The workflow doesn’t lead from where NW-1 is to Doing.',
      },
    ]);
  });

  it('hears why a field off the issue’s screen was undone', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.issues.editIssue.mockRejectedValueOnce(
      new ApiError('Jira said 400', 400, 'Refused', {
        errors: {
          duedate:
            "Field 'duedate' cannot be set. It is not on the appropriate screen, or unknown.",
        },
      }),
    );
    h.write('field', 'NW-1', 'duedate', '2026-11-01', null);
    h.world.online = true;

    const answers = h.outbox.whenPushed([
      { key: 'NW-1', kind: 'field', target: 'duedate' },
    ]);
    h.outbox.kick();
    await h.flush();

    const [answer] = await answers;
    expect(answer).toMatchObject({ key: 'NW-1', state: 'failed' });
    expect(h.offScreen.map((one) => one.target)).toEqual(['duedate']);
  });

  it('two waits on one change each hear Jira’s reason', async () => {
    const h = offline();
    h.seed('NW-1');
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DONE] };
    move(h, 'NW-1');
    h.world.online = true;
    const change = [
      { key: 'NW-1', kind: 'transition' as const, target: 'status' },
    ];

    // Both wait on the same op: the first to hear mustn't take the reason
    // from the other.
    const first = h.outbox.whenPushed(change);
    const second = h.outbox.whenPushed(change);
    h.outbox.kick();
    await h.flush();

    const refused = [
      {
        key: 'NW-1',
        state: 'failed',
        error: 'The workflow doesn’t lead from where NW-1 is to Doing.',
      },
    ];
    expect(await first).toEqual(refused);
    expect(await second).toEqual(refused);
  });

  it('offline, they are on their way', async () => {
    const h = offline();
    h.seed('NW-1');
    h.write('assign', 'NW-1', 'assignee', ANA, null);
    expect(
      await h.outbox.whenPushed([{ key: 'NW-1', kind: 'assign' }]),
    ).toEqual([{ key: 'NW-1', state: 'queued' }]);
  });
});
