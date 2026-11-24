import type {
  InboxActor,
  InboxEvent,
  InboxEventType,
  SnoozeCondition,
} from '../../shared/data/inbox';
import type { Level } from '../../shared/rules/run';
import { rowsOf, transaction, type Database } from './database';
import type { EventLevel } from './rules';
import { parseJson } from './json';

/** A stored event; `self` marks the user's own activity on the issue. */
export interface StoredEvent {
  id: string;
  issueKey: string;
  type: InboxEventType;
  actor?: InboxActor;
  at: number;
  from?: string;
  to?: string;
  body?: string;
  linkedKey?: string;
  /** For `link`: the link type's name and relation as this issue reads it. */
  linkType?: string;
  linkRelation?: string;
  field?: string;
  fieldId?: string;
  /**
   * Status ids for `status` and `link`; account ids for assignee changes
   * (`assigned`, and `field` `assignee`), `from`/`to` their names.
   */
  fromId?: string;
  toId?: string;
  self?: boolean;
}

export interface ItemState {
  itemId: string;
  readThrough: number | null;
  clearedThrough: number | null;
  clearedAt: number | null;
  clearedHow: 'done' | 'dismissed' | null;
  clearedLabel: string | null;
  clearedText: string | null;
  snoozedAt: number | null;
  snoozeUntil: number | null;
  snoozeCondition: SnoozeCondition | null;
}

/** A row of `inbox_events` or `activity_events`. */
export interface EventRow {
  id: string;
  issue_key: string;
  type: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar: string | null;
  at: number;
  payload: string;
}

interface StateRow {
  item_id: string;
  read_through: number | null;
  cleared_through: number | null;
  cleared_at: number | null;
  cleared_how: string | null;
  cleared_label: string | null;
  cleared_text: string | null;
  snoozed_at: number | null;
  snooze_until: number | null;
  snooze_condition: string | null;
}

export const toEvent = (row: EventRow): StoredEvent => {
  const payload = parseJson<
    Partial<
      Pick<
        InboxEvent,
        | 'from'
        | 'to'
        | 'fromId'
        | 'toId'
        | 'body'
        | 'linkedKey'
        | 'linkType'
        | 'linkRelation'
        | 'field'
        | 'fieldId'
        | 'self'
      >
    >
  >(row.payload, {});
  // Before rules, the user's own activity was stored as type `self`.
  const legacySelf = row.type === 'self';
  return {
    id: row.id,
    issueKey: row.issue_key,
    type: legacySelf ? 'field' : (row.type as StoredEvent['type']),
    ...(legacySelf ? { self: true } : {}),
    actor: row.actor_id
      ? {
          id: row.actor_id,
          name: row.actor_name ?? '',
          avatarUrl: row.actor_avatar ?? undefined,
        }
      : undefined,
    at: row.at,
    ...payload,
  };
};

/** An event's column values, in `EVENT_COLUMNS` order. */
export function eventValues(event: StoredEvent) {
  const {
    from,
    to,
    fromId,
    toId,
    body,
    linkedKey,
    linkType,
    linkRelation,
    field,
    fieldId,
  } = event;
  return [
    event.id,
    event.issueKey,
    event.type,
    event.actor?.id ?? null,
    event.actor?.name ?? null,
    event.actor?.avatarUrl ?? null,
    event.at,
    JSON.stringify({
      from,
      to,
      fromId,
      toId,
      body,
      linkedKey,
      linkType,
      linkRelation,
      field,
      fieldId,
      self: event.self,
    }),
  ] as const;
}

/** The columns `inbox_events` and `activity_events` share. */
export const EVENT_COLUMNS =
  'id, issue_key, type, actor_id, actor_name, actor_avatar, at, payload';

const toState = (row: StateRow): ItemState => ({
  itemId: row.item_id,
  readThrough: row.read_through,
  clearedThrough: row.cleared_through,
  clearedAt: row.cleared_at,
  clearedHow: row.cleared_how as ItemState['clearedHow'],
  clearedLabel: row.cleared_label,
  clearedText: row.cleared_text,
  snoozedAt: row.snoozed_at,
  snoozeUntil: row.snooze_until,
  snoozeCondition: row.snooze_condition
    ? parseJson<SnoozeCondition | null>(row.snooze_condition, null)
    : null,
});

export const emptyState = (itemId: string): ItemState => ({
  itemId,
  readThrough: null,
  clearedThrough: null,
  clearedAt: null,
  clearedHow: null,
  clearedLabel: null,
  clearedText: null,
  snoozedAt: null,
  snoozeUntil: null,
  snoozeCondition: null,
});

export interface InboxRepository {
  events(): StoredEvent[];
  /** These issues' events, oldest first. */
  eventsOf(keys: string[]): StoredEvent[];
  /**
   * These issues' assignments, status moves, creations and assignee
   * changes, from Inbox's table and the one Activity keeps (Inbox's copy
   * winning), oldest first: what their times rest on (`issueTimes`).
   */
  historyOf(keys: string[]): StoredEvent[];
  /** One issue's events from `since` on, oldest first, each with its level if decided. */
  issueEvents(
    key: string,
    since: number,
  ): { event: StoredEvent; decided?: Pick<EventLevel, 'level' | 'ruleIds'> }[];
  /**
   * Stored issues with a mention of the user by someone else at `after` or
   * later, the newest mention first.
   */
  mentionedKeys(after: number): string[];
  /** Which of these ids are not stored yet. */
  unknownIds(ids: string[]): Set<string>;
  upsertEvents(events: StoredEvent[]): void;
  /**
   * Moves events older than `before` (epoch ms), except the `keep` ids, out
   * of Inbox into `activity_events`, where Activity keeps them.
   */
  pruneEvents(before: number, keep: Set<string>): void;
  /** What the user did with each item (only these items', if given). */
  states(itemIds?: string[]): Map<string, ItemState>;
  saveState(state: ItemState): void;
  /** Forgets what the user did with an item (undo of its first action). */
  deleteState(itemId: string): void;
  clear(): void;
}

export function createInboxRepository(db: Database): InboxRepository {
  const selectEvents = db.prepare('SELECT * FROM inbox_events ORDER BY at');
  const selectEventsOf = db.prepare(
    `SELECT * FROM inbox_events
      WHERE issue_key IN (SELECT value FROM json_each(?)) ORDER BY at`,
  );
  const HISTORY = `issue_key IN (SELECT value FROM json_each(:keys))
    AND type IN ('assigned', 'status', 'created', 'field')`;
  const selectHistory = db.prepare(
    `SELECT ${EVENT_COLUMNS} FROM inbox_events WHERE ${HISTORY}
     UNION ALL
     SELECT ${EVENT_COLUMNS} FROM activity_events WHERE ${HISTORY}
       AND id NOT IN (SELECT id FROM inbox_events)
     ORDER BY at`,
  );
  const selectIssueEvents = db.prepare(
    `SELECT e.*, l.level, l.rule_ids FROM inbox_events e
       LEFT JOIN event_levels l ON l.event_id = e.id
      WHERE e.issue_key = ? AND e.at >= ? ORDER BY e.at`,
  );
  const upsertEvent = db.prepare(
    `INSERT INTO inbox_events (id, issue_key, type, actor_id, actor_name, actor_avatar, at, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET issue_key = excluded.issue_key, type = excluded.type,
       actor_id = excluded.actor_id, actor_name = excluded.actor_name,
       actor_avatar = excluded.actor_avatar, at = excluded.at, payload = excluded.payload`,
  );
  const selectMentioned = db.prepare(
    `SELECT e.issue_key FROM inbox_events e JOIN issues i ON i.key = e.issue_key
      WHERE e.type = 'mention' AND e.at >= ?
        AND json_extract(e.payload, '$.self') IS NOT 1
      GROUP BY e.issue_key ORDER BY MAX(e.at) DESC`,
  );
  // Older than `before` and not kept (`keep`, a JSON array of ids).
  const OLD = 'at < :before AND id NOT IN (SELECT value FROM json_each(:keep))';
  const archiveOld = db.prepare(
    `INSERT OR REPLACE INTO activity_events (${EVENT_COLUMNS})
     SELECT ${EVENT_COLUMNS} FROM inbox_events WHERE ${OLD}`,
  );
  const deleteOld = db.prepare(`DELETE FROM inbox_events WHERE ${OLD}`);
  const exists = db.prepare('SELECT 1 FROM inbox_events WHERE id = ?');
  const selectStates = db.prepare('SELECT * FROM inbox_state');
  const selectSomeStates = db.prepare(
    'SELECT * FROM inbox_state WHERE item_id IN (SELECT value FROM json_each(?))',
  );
  const upsertState = db.prepare(
    `INSERT INTO inbox_state (item_id, read_through, cleared_through, cleared_at, cleared_how,
       cleared_label, cleared_text, snoozed_at, snooze_until, snooze_condition)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (item_id) DO UPDATE SET read_through = excluded.read_through,
       cleared_through = excluded.cleared_through, cleared_at = excluded.cleared_at,
       cleared_how = excluded.cleared_how, cleared_label = excluded.cleared_label,
       cleared_text = excluded.cleared_text, snoozed_at = excluded.snoozed_at,
       snooze_until = excluded.snooze_until, snooze_condition = excluded.snooze_condition`,
  );

  const removeState = db.prepare('DELETE FROM inbox_state WHERE item_id = ?');

  return {
    events() {
      return rowsOf<EventRow>(selectEvents.all()).map(toEvent);
    },
    eventsOf(keys) {
      return rowsOf<EventRow>(selectEventsOf.all(JSON.stringify(keys))).map(
        toEvent,
      );
    },
    issueEvents(key, since) {
      return rowsOf<
        EventRow & { level: Level | null; rule_ids: string | null }
      >(selectIssueEvents.all(key, since)).map((row) => ({
        event: toEvent(row),
        ...(row.level === null
          ? {}
          : {
              decided: {
                level: row.level,
                ruleIds: parseJson<string[]>(row.rule_ids, []),
              },
            }),
      }));
    },
    historyOf(keys) {
      if (keys.length === 0) return [];
      return rowsOf<EventRow>(
        selectHistory.all({ keys: JSON.stringify(keys) }),
      ).map(toEvent);
    },
    mentionedKeys(after) {
      return rowsOf<{ issue_key: string }>(selectMentioned.all(after)).map(
        (row) => row.issue_key,
      );
    },
    unknownIds(ids) {
      return new Set(ids.filter((id) => !exists.get(id)));
    },
    upsertEvents(events) {
      transaction(db, () => {
        for (const event of events) upsertEvent.run(...eventValues(event));
      });
    },
    pruneEvents(before, keep) {
      const params = { before, keep: JSON.stringify([...keep]) };
      transaction(db, () => {
        archiveOld.run(params);
        deleteOld.run(params);
      });
    },
    states(itemIds) {
      const rows = itemIds
        ? selectSomeStates.all(JSON.stringify(itemIds))
        : selectStates.all();
      return new Map(
        rowsOf<StateRow>(rows).map((row) => [row.item_id, toState(row)]),
      );
    },
    saveState(state) {
      upsertState.run(
        state.itemId,
        state.readThrough,
        state.clearedThrough,
        state.clearedAt,
        state.clearedHow,
        state.clearedLabel,
        state.clearedText,
        state.snoozedAt,
        state.snoozeUntil,
        state.snoozeCondition ? JSON.stringify(state.snoozeCondition) : null,
      );
    },
    deleteState(itemId) {
      removeState.run(itemId);
    },
    clear() {
      transaction(db, () => {
        // Inbox starts over; Activity keeps the events.
        db.exec(
          `INSERT OR REPLACE INTO activity_events (${EVENT_COLUMNS})
           SELECT ${EVENT_COLUMNS} FROM inbox_events`,
        );
        db.exec('DELETE FROM inbox_events');
        db.exec('DELETE FROM inbox_state');
      });
    },
  };
}
