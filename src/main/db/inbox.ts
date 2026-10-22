import type {
  InboxActor,
  InboxEvent,
  InboxEventType,
  SnoozeCondition,
} from '../../shared/data/inbox';
import { transaction, type Database } from './database';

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
  const payload = JSON.parse(row.payload) as Pick<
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
  >;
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
    ? (JSON.parse(row.snooze_condition) as SnoozeCondition)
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
  /** Which of these ids are not stored yet. */
  unknownIds(ids: string[]): Set<string>;
  upsertEvents(events: StoredEvent[]): void;
  /**
   * Moves events older than `before` (epoch ms), except the `keep` ids, out
   * of Inbox into `activity_events`, where Activity keeps them.
   */
  pruneEvents(before: number, keep: Set<string>): void;
  states(): Map<string, ItemState>;
  saveState(state: ItemState): void;
  /** Forgets what the user did with an item (undo of its first action). */
  deleteState(itemId: string): void;
  clear(): void;
}

export function createInboxRepository(db: Database): InboxRepository {
  const selectEvents = db.prepare('SELECT * FROM inbox_events ORDER BY at');
  const upsertEvent = db.prepare(
    `INSERT INTO inbox_events (id, issue_key, type, actor_id, actor_name, actor_avatar, at, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET issue_key = excluded.issue_key, type = excluded.type,
       actor_id = excluded.actor_id, actor_name = excluded.actor_name,
       actor_avatar = excluded.actor_avatar, at = excluded.at, payload = excluded.payload`,
  );
  const selectOld = db.prepare('SELECT id FROM inbox_events WHERE at < ?');
  const deleteEvent = db.prepare('DELETE FROM inbox_events WHERE id = ?');
  const archiveEvent = db.prepare(
    `INSERT OR REPLACE INTO activity_events (${EVENT_COLUMNS})
     SELECT ${EVENT_COLUMNS} FROM inbox_events WHERE id = ?`,
  );
  const exists = db.prepare('SELECT 1 FROM inbox_events WHERE id = ?');
  const selectStates = db.prepare('SELECT * FROM inbox_state');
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
      return (selectEvents.all() as unknown as EventRow[]).map(toEvent);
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
      const old = selectOld.all(before) as unknown as { id: string }[];
      transaction(db, () => {
        for (const { id } of old) {
          if (keep.has(id)) continue;
          archiveEvent.run(id);
          deleteEvent.run(id);
        }
      });
    },
    states() {
      return new Map(
        (selectStates.all() as unknown as StateRow[]).map((row) => [
          row.item_id,
          toState(row),
        ]),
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
