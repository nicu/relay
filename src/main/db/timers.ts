// Timers (docs/plans/playbooks.md › Timers), in relay.db: one entry per
// issue per day, a running one's `running_since` set; their starts and
// stops behind them (`timer_events`). Written by main only.

import {
  TIMER_EVENT_KINDS,
  timerOrigin,
  type TimerEventKind,
  type TimerEntry,
  type TimerEvent,
  type TimerSource,
} from '../../shared/timers';
import { rowsOf, transaction, type Database } from './database';

export interface TimerRepository {
  /** The running entries, oldest run first. */
  running(): TimerEntry[];
  /** Entries for days from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  between(from: string, to: string): TimerEntry[];
  /** An issue's entries on `day` (one, unless its time went into a draft before). */
  onDay(issueKey: string, day: string): TimerEntry[];
  get(id: string): TimerEntry | null;
  byIds(ids: readonly string[]): TimerEntry[];
  /** The entries whose time went into these drafts. */
  ofDrafts(draftIds: readonly string[]): TimerEntry[];
  /** Adds entries, or writes them back as they were (stop, adjust, undo). */
  put(entries: readonly TimerEntry[]): void;
  remove(ids: readonly string[]): void;
  /** Keeps a start or a stop. */
  log(events: readonly TimerEvent[]): void;
  /** An entry's starts and stops, oldest first. */
  events(entryId: string): TimerEvent[];
  clear(): void;
}

interface Row {
  id: string;
  issue_key: string;
  day: string;
  started_at: number;
  seconds: number;
  running_since: number | null;
  source: string;
  started_from: string | null;
  hidden: number;
  draft_id: string | null;
}

interface EventRow {
  entry_id: string;
  issue_key: string;
  kind: string;
  at: number;
  started_from: string | null;
}

const SOURCES: readonly TimerSource[] = [
  'manual',
  'playbook',
  'agent',
  'mcp',
  'rule',
];

const toEntry = (row: Row): TimerEntry => {
  const from = timerOrigin(row.started_from);
  return {
    id: row.id,
    issueKey: row.issue_key,
    day: row.day,
    startedAt: row.started_at,
    seconds: row.seconds,
    runningSince: row.running_since,
    source: SOURCES.includes(row.source as TimerSource)
      ? (row.source as TimerSource)
      : 'manual',
    ...(from ? { startedFrom: from } : {}),
    ...(row.hidden ? { hidden: true } : {}),
    ...(row.draft_id ? { draftId: row.draft_id } : {}),
  };
};

export function createTimerRepository(db: Database): TimerRepository {
  const selectRunning = db.prepare(
    `SELECT * FROM timer_entries WHERE running_since IS NOT NULL
     ORDER BY running_since, rowid`,
  );
  const selectBetween = db.prepare(
    `SELECT * FROM timer_entries WHERE day >= ? AND day < ?
     ORDER BY started_at, rowid`,
  );
  const selectOnDay = db.prepare(
    `SELECT * FROM timer_entries WHERE issue_key = ? AND day = ?
     ORDER BY started_at, rowid`,
  );
  const selectOne = db.prepare('SELECT * FROM timer_entries WHERE id = ?');
  const selectOfDraft = db.prepare(
    'SELECT * FROM timer_entries WHERE draft_id = ? ORDER BY started_at, rowid',
  );
  const insert = db.prepare(
    `INSERT OR REPLACE INTO timer_entries
       (id, issue_key, day, started_at, seconds, running_since, source, started_from, hidden, draft_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const removeOne = db.prepare('DELETE FROM timer_entries WHERE id = ?');
  const insertEvent = db.prepare(
    `INSERT INTO timer_events (entry_id, issue_key, kind, at, started_from)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const selectEvents = db.prepare(
    'SELECT * FROM timer_events WHERE entry_id = ? ORDER BY at, rowid',
  );
  const one = (id: string) => {
    const row = selectOne.get(id) as Row | undefined;
    return row ? toEntry(row) : null;
  };
  return {
    running: () => rowsOf<Row>(selectRunning.all()).map(toEntry),
    between: (from, to) =>
      rowsOf<Row>(selectBetween.all(from, to)).map(toEntry),
    onDay: (issueKey, day) =>
      rowsOf<Row>(selectOnDay.all(issueKey, day)).map(toEntry),
    get: one,
    byIds: (ids) => ids.flatMap((id) => one(id) ?? []),
    ofDrafts: (draftIds) =>
      draftIds.flatMap((id) => rowsOf<Row>(selectOfDraft.all(id)).map(toEntry)),
    put(entries) {
      transaction(db, () => {
        for (const entry of entries) {
          insert.run(
            entry.id,
            entry.issueKey,
            entry.day,
            entry.startedAt,
            Math.round(entry.seconds),
            entry.runningSince,
            entry.source,
            entry.startedFrom ?? null,
            entry.hidden ? 1 : 0,
            entry.draftId ?? null,
          );
        }
      });
    },
    remove(ids) {
      transaction(db, () => {
        for (const id of ids) removeOne.run(id);
      });
    },
    log(events) {
      transaction(db, () => {
        for (const event of events) {
          insertEvent.run(
            event.entryId,
            event.issueKey,
            event.kind,
            event.at,
            event.from ?? null,
          );
        }
      });
    },
    events: (entryId) =>
      rowsOf<EventRow>(selectEvents.all(entryId)).map((row) => {
        const from = timerOrigin(row.started_from);
        return {
          entryId: row.entry_id,
          issueKey: row.issue_key,
          kind: TIMER_EVENT_KINDS.includes(row.kind as TimerEventKind)
            ? (row.kind as TimerEventKind)
            : 'start',
          at: row.at,
          ...(from ? { from } : {}),
        };
      }),
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM timer_entries');
        db.exec('DELETE FROM timer_events');
      });
    },
  };
}
