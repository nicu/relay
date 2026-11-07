// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createInboxRepository, emptyState, type StoredEvent } from '../inbox';
import { createRulesRepository } from '../rules';

const event = (id: string, issueKey: string, at: number): StoredEvent => ({
  id,
  issueKey,
  type: 'comment',
  at,
  body: id,
});

describe('inbox events on a real schema', () => {
  it("reads one issue's events since a time, with their levels", () => {
    const db = testDatabase();
    const inbox = createInboxRepository(db);
    const rules = createRulesRepository(db);
    inbox.upsertEvents([
      event('old', 'NW-1', 5),
      event('b', 'NW-1', 30),
      event('a', 'NW-1', 20),
      event('other', 'NW-2', 25),
    ]);
    rules.setLevels([{ eventId: 'a', level: 'needs_me', ruleIds: ['r1'] }], 1);

    expect(inbox.issueEvents('NW-1', 10)).toEqual([
      {
        event: expect.objectContaining({ id: 'a', issueKey: 'NW-1', at: 20 }),
        decided: { level: 'needs_me', ruleIds: ['r1'] },
      },
      { event: expect.objectContaining({ id: 'b', at: 30 }) },
    ]);
  });
});

describe("several issues' events", () => {
  it('reads only those issues, oldest first', () => {
    const inbox = createInboxRepository(testDatabase());
    inbox.upsertEvents([
      event('b', 'NW-2', 30),
      event('a', 'NW-1', 20),
      event('c', 'NW-3', 10),
    ]);
    expect(inbox.eventsOf(['NW-1', 'NW-2']).map((one) => one.id)).toEqual([
      'a',
      'b',
    ]);
    expect(inbox.eventsOf([])).toEqual([]);
  });
});

describe("issues' history", () => {
  it('reads assignments, moves and creations from Inbox and the kept events, each once', () => {
    const inbox = createInboxRepository(testDatabase());
    inbox.upsertEvents([
      { id: 'made', issueKey: 'NW-1', type: 'created', at: 5 },
      { id: 'mine', issueKey: 'NW-1', type: 'assigned', at: 10 },
      { id: 'said', issueKey: 'NW-1', type: 'comment', at: 15 },
      { id: 'moved', issueKey: 'NW-1', type: 'status', at: 20, to: 'Doing' },
      { id: 'else', issueKey: 'NW-2', type: 'assigned', at: 25 },
    ]);
    // The oldest go to the kept table; the history still reads them.
    inbox.pruneEvents(12, new Set());
    inbox.upsertEvents([
      { id: 'later', issueKey: 'NW-1', type: 'assigned', at: 30 },
    ]);
    expect(inbox.historyOf(['NW-1']).map((one) => one.id)).toEqual([
      'made',
      'mine',
      'moved',
      'later',
    ]);
    expect(inbox.historyOf([])).toEqual([]);
  });
});

describe('pruning events', () => {
  it('moves old events not kept into Activity, with their levels gone', () => {
    const db = testDatabase();
    const inbox = createInboxRepository(db);
    const rules = createRulesRepository(db);
    inbox.upsertEvents([
      event('old', 'NW-1', 5),
      event('kept', 'NW-1', 6),
      event('new', 'NW-1', 50),
    ]);
    rules.setLevels([{ eventId: 'old', level: 'needs_me', ruleIds: [] }], 1);
    inbox.pruneEvents(10, new Set(['kept']));

    expect(inbox.events().map((one) => one.id)).toEqual(['kept', 'new']);
    expect(rules.levels().has('old')).toBe(false);
    expect(db.prepare('SELECT id FROM activity_events').all()).toMatchObject([
      { id: 'old' },
    ]);
    expect(
      (
        db.prepare('SELECT payload FROM activity_events').get() as {
          payload: string;
        }
      ).payload,
    ).toContain('"body":"old"');
  });

  it("reads only the items' states asked for", () => {
    const inbox = createInboxRepository(testDatabase());
    inbox.saveState({ ...emptyState('a'), readThrough: 3 });
    inbox.saveState(emptyState('b'));
    expect([...inbox.states(['a', 'c']).keys()]).toEqual(['a']);
    expect(inbox.states(['a']).get('a')?.readThrough).toBe(3);
    expect([...inbox.states().keys()].sort()).toEqual(['a', 'b']);
  });
});
