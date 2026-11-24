import type { NotificationEntry } from '../../shared/data/notifications';
import { rowsOf, type Database } from './database';

export interface NotificationRepository {
  /** Newest first: at most `limit`, those after the one `before` names (its id). */
  list(limit: number, before?: number): NotificationEntry[];
  add(entries: Omit<NotificationEntry, 'id'>[]): void;
  prune(before: number): void;
  clear(): void;
}

interface Row {
  id: number;
  at: number;
  batch: number;
  title: string;
  body: string | null;
  issue_key: string | null;
  event_id: string | null;
  rule_id: string | null;
  issue_type: string | null;
}

export function createNotificationRepository(
  db: Database,
): NotificationRepository {
  const select = db.prepare(
    `SELECT n.*, i.issue_type FROM notifications n
     LEFT JOIN issues i ON i.key = n.issue_key
     ORDER BY n.at DESC, n.id DESC LIMIT ?`,
  );
  // After the page's last one, by when it showed.
  const selectBefore = db.prepare(
    `SELECT n.*, i.issue_type FROM notifications n
     LEFT JOIN issues i ON i.key = n.issue_key
     WHERE (n.at, n.id) < (SELECT at, id FROM notifications WHERE id = ?)
     ORDER BY n.at DESC, n.id DESC LIMIT ?`,
  );
  const insert = db.prepare(
    `INSERT INTO notifications (at, batch, title, body, issue_key, event_id, rule_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const prune = db.prepare('DELETE FROM notifications WHERE at < ?');
  return {
    list(limit, before) {
      const rows =
        before === undefined
          ? select.all(limit)
          : selectBefore.all(before, limit);
      return rowsOf<Row>(rows).map((row) => ({
        id: row.id,
        at: row.at,
        batch: row.batch,
        title: row.title,
        body: row.body ?? undefined,
        issueKey: row.issue_key ?? undefined,
        issueType: row.issue_type ?? undefined,
        eventId: row.event_id ?? undefined,
        ruleId: row.rule_id ?? undefined,
      }));
    },
    add(entries) {
      for (const entry of entries) {
        insert.run(
          entry.at,
          entry.batch,
          entry.title,
          entry.body ?? null,
          entry.issueKey ?? null,
          entry.eventId ?? null,
          entry.ruleId ?? null,
        );
      }
    },
    prune(before) {
      prune.run(before);
    },
    clear() {
      db.exec('DELETE FROM notifications');
    },
  };
}
