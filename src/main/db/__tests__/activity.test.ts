// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createActivityRepository } from '../activity';
import { createInboxRepository, type StoredEvent } from '../inbox';

const event = (id: string, at: number, self?: boolean): StoredEvent => ({
  id,
  issueKey: 'NW-1',
  type: 'comment',
  at,
  ...(self === undefined ? {} : { self }),
});

describe('activity on a real schema', () => {
  it("reads the user's own events in the window, Inbox's copy first", () => {
    const db = testDatabase();
    const inbox = createInboxRepository(db);
    const activity = createActivityRepository(db);
    inbox.upsertEvents([
      event('mine', 20, true),
      event('theirs', 21),
      event('not-mine', 22, false),
      event('early', 5, true),
      // Inbox says it's someone else's now: the kept copy doesn't count.
      event('moved', 23),
    ]);
    activity.keepEvents([
      event('kept', 24, true),
      event('kept-theirs', 25),
      event('moved', 23, true),
      event('late', 40, true),
    ]);
    // Before rules, the user's own activity was the type `self`.
    db.prepare(
      `INSERT INTO activity_events (id, issue_key, type, at, payload)
       VALUES ('legacy', 'NW-1', 'self', 26, '{}'),
              ('legacy-not', 'NW-1', 'self', 27, '{"self":false}')`,
    ).run();

    expect(activity.ownEvents(10, 30).map((one) => one.id)).toEqual([
      'mine',
      'kept',
      'legacy',
    ]);
    expect(activity.ownEvents(10, 30)[2]).toMatchObject({
      type: 'field',
      self: true,
    });
  });
});

describe('assignments', () => {
  it('reads every assignment to the user in the window, whoever made it', () => {
    const db = testDatabase();
    const assigned = (id: string, at: number, self?: boolean) => ({
      ...event(id, at, self),
      type: 'assigned' as const,
    });
    createInboxRepository(db).upsertEvents([
      assigned('by-tom', 20),
      event('a-comment', 21),
      assigned('early', 5),
    ]);
    createActivityRepository(db).keepEvents([assigned('by-me', 22, true)]);
    expect(
      createActivityRepository(db)
        .assignedEvents(10, 30)
        .map((one) => one.id),
    ).toEqual(['by-tom', 'by-me']);
  });
});

describe('commits', () => {
  it("reads the window's commits of the repositories asked", () => {
    const activity = createActivityRepository(testDatabase());
    const commit = (sha: string, at: number) => ({
      repoId: 'r',
      sha,
      at,
      subject: sha,
      issueKeys: ['NW-1'],
      branch: null,
    });
    activity.replaceCommits('linked', 0, [commit('a', 20), commit('early', 5)]);
    activity.replaceCommits('other', 0, [commit('b', 21)]);
    expect(
      activity.commits(10, 30, ['linked', 'gone']).map((one) => one.sha),
    ).toEqual(['a']);
    expect(activity.commits(10, 30, [])).toEqual([]);
  });
});
