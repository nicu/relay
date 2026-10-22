import { transaction, type Database } from './database';
import {
  EVENT_COLUMNS,
  eventValues,
  toEvent,
  type EventRow,
  type StoredEvent,
} from './inbox';

/** One commit as a scan stores it. */
export interface CommitRow {
  repoId: string;
  sha: string;
  at: number;
  subject: string;
  issueKeys: string[];
  /** The branch it was found on: the issue-named one its key came from, else the one `git log --source` names. */
  branch: string | null;
}

interface StoredCommit {
  repo_id: string;
  sha: string;
  at: number;
  subject: string;
  issue_keys: string;
  branch: string | null;
}

/**
 * What Activity reads besides worklogs (docs/plans/activity.md): the user's
 * own Jira events, from Inbox's table and the kept one, and the commits the
 * last scans found.
 */
export interface ActivityRepository {
  /** The user's own events between `from` and `to` (epoch ms), oldest first. */
  ownEvents(from: number, to: number): StoredEvent[];
  /** Keeps events read for Activity (the user's own). */
  keepEvents(events: StoredEvent[]): void;
  commits(from: number, to: number): CommitRow[];
  /** Makes `rows` the repository's commits from `since` on. */
  replaceCommits(repoId: string, since: number, rows: CommitRow[]): void;
  /** Clear data › Kept activity. */
  clear(): void;
}

export function createActivityRepository(db: Database): ActivityRepository {
  // Inbox's copy wins: it's the one rules keep current.
  const selectOwn = db.prepare(
    `SELECT ${EVENT_COLUMNS} FROM inbox_events WHERE at >= ? AND at < ?
     UNION ALL
     SELECT ${EVENT_COLUMNS} FROM activity_events WHERE at >= ? AND at < ?
       AND id NOT IN (SELECT id FROM inbox_events)
     ORDER BY at`,
  );
  const upsertEvent = db.prepare(
    `INSERT OR REPLACE INTO activity_events (${EVENT_COLUMNS})
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectCommits = db.prepare(
    'SELECT * FROM git_commits WHERE at >= ? AND at < ? ORDER BY at',
  );
  const deleteSince = db.prepare(
    'DELETE FROM git_commits WHERE repo_id = ? AND at >= ?',
  );
  const insertCommit = db.prepare(
    `INSERT OR REPLACE INTO git_commits (repo_id, sha, at, subject, issue_keys, branch)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  return {
    ownEvents(from, to) {
      return (selectOwn.all(from, to, from, to) as unknown as EventRow[])
        .map(toEvent)
        .filter((event) => event.self);
    },
    keepEvents(events) {
      transaction(db, () => {
        for (const event of events) upsertEvent.run(...eventValues(event));
      });
    },
    commits(from, to) {
      return (selectCommits.all(from, to) as unknown as StoredCommit[]).map(
        (row) => ({
          repoId: row.repo_id,
          sha: row.sha,
          at: row.at,
          subject: row.subject,
          issueKeys: JSON.parse(row.issue_keys) as string[],
          branch: row.branch,
        }),
      );
    },
    replaceCommits(repoId, since, rows) {
      transaction(db, () => {
        deleteSince.run(repoId, since);
        for (const row of rows)
          insertCommit.run(
            repoId,
            row.sha,
            row.at,
            row.subject,
            JSON.stringify(row.issueKeys),
            row.branch,
          );
      });
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM activity_events');
        db.exec('DELETE FROM git_commits');
      });
    },
  };
}
