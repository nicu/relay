// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { OutboxKind } from '../../../shared/data/outbox';
import { testDatabase } from '../../../test/db';
import { createOutboxRepository } from '../outbox';

const op = (kind: OutboxKind, issueKey = 'NW-1') => ({
  issueKey,
  kind,
  target: `${kind}:${issueKey}`,
  payload: null,
  base: null,
  origin: 'app' as const,
  createdAt: 1,
});

describe('the outbox on a real schema', () => {
  it('reads the ops of some kinds, in push order', () => {
    const outbox = createOutboxRepository(testDatabase());
    outbox.add(op('worklog.add', 'NW-2'));
    outbox.add(op('comment.add'));
    outbox.add(op('worklog.delete'));
    outbox.add(op('transition'));
    expect(
      outbox
        .byKinds(['worklog.add', 'worklog.delete'])
        .map((one) => one.target),
    ).toEqual(['worklog.add:NW-2', 'worklog.delete:NW-1']);
    expect(outbox.byKinds(['issue.create'])).toEqual([]);
  });

  it('says when the next backed-off op is due', () => {
    const outbox = createOutboxRepository(testDatabase());
    expect(outbox.nextDue(100)).toBeNull();
    const soon = outbox.add(op('comment.add'));
    const later = outbox.add(op('comment.edit'));
    const failed = outbox.add(op('assign'));
    const past = outbox.add(op('transition'));
    outbox.setState(soon, 'queued', { nextAt: 300 });
    outbox.setState(later, 'queued', { nextAt: 500 });
    outbox.setState(failed, 'failed', { nextAt: 200 });
    outbox.setState(past, 'queued', { nextAt: 50 });
    expect(outbox.nextDue(100)).toBe(300);
    expect(outbox.nextDue(600)).toBeNull();
  });
});
