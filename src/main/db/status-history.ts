// Each issue's status changes from Jira's changelog (`issue_status_history`),
// for the epic burn-up's status line: read only while that line is drawn,
// and again only for an issue updated since (`read_for`).

import {
  epicList,
  projectDoneList,
  projectList,
  type IssueListView,
  type StatusMove,
} from '../../shared/data/queries';
import type { Issue } from '../../shared/data/models';
import { isLocalIssueKey } from '../../shared/new-issue';
import { issueTypeKind } from '../../shared/workflow';
import { rowsOf, transaction, type Database } from './database';
import type { IssueRepository } from './issues';
import { projectEpicRows } from './project-epics';

/**
 * The issues a burn-up's status line reads the changelogs of, for its list:
 * an epic's (`epic:KEY`) or a project's (`project:PAY`: its own, its done
 * ones and its epics' issues, as its page counts them), epics and drafts
 * aside. Each once.
 */
export function historyIssues(
  issues: Pick<IssueRepository, 'list' | 'listWithRaw'>,
  list: IssueListView,
): Issue[] {
  const lists: IssueListView[] = list.startsWith('project:')
    ? (() => {
        const key = list.slice('project:'.length);
        return [
          projectList(key),
          projectDoneList(key),
          ...projectEpicRows(issues, key).map(({ issue }) =>
            epicList(issue.key),
          ),
        ];
      })()
    : list.startsWith('epic:')
      ? [list]
      : [];
  const found = new Map<string, Issue>();
  for (const one of lists)
    for (const issue of issues.list(one))
      if (!isLocalIssueKey(issue.key) && issueTypeKind(issue.type) !== 'epic')
        found.set(issue.key, issue);
  return [...found.values()];
}

/** `historyIssues`' keys. */
export const historyKeys = (
  issues: Pick<IssueRepository, 'list' | 'listWithRaw'>,
  list: IssueListView,
) => historyIssues(issues, list).map((issue) => issue.key);

export interface StatusHistoryRepository {
  /** These issues' changes, oldest first, by key: only those read. */
  of(keys: readonly string[]): Record<string, StatusMove[]>;
  /**
   * Which of these issues need their changelog read: never read, or updated
   * since (`updatedAt`, the stored issue's).
   */
  unread(issues: readonly { key: string; updatedAt: number }[]): string[];
  /** Stores each issue's changes, read when it was at `readFor`. */
  replace(
    entries: readonly { key: string; readFor: number; moves: StatusMove[] }[],
  ): void;
}

export function createStatusHistoryRepository(
  db: Database,
): StatusHistoryRepository {
  const select = db.prepare(
    `SELECT key, read_for, json FROM issue_status_history
      WHERE key IN (SELECT value FROM json_each(?))`,
  );
  // Only issues still stored: the table follows its issue.
  const upsert = db.prepare(
    `INSERT INTO issue_status_history (key, read_for, json)
       SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM issues WHERE key = ?1)
     ON CONFLICT (key) DO UPDATE SET read_for = excluded.read_for, json = excluded.json`,
  );
  const read = (keys: readonly string[]) =>
    rowsOf<{ key: string; read_for: number; json: string }>(
      select.all(JSON.stringify(keys)),
    );

  return {
    of(keys) {
      const found: Record<string, StatusMove[]> = {};
      for (const row of read(keys)) {
        try {
          found[row.key] = JSON.parse(row.json) as StatusMove[];
        } catch {
          // A row that doesn't parse reads as never read.
        }
      }
      return found;
    },
    unread(issues) {
      const readFor = new Map(
        read(issues.map((issue) => issue.key)).map((row) => [
          row.key,
          row.read_for,
        ]),
      );
      return issues
        .filter((issue) => readFor.get(issue.key) !== issue.updatedAt)
        .map((issue) => issue.key);
    },
    replace(entries) {
      transaction(db, () => {
        for (const entry of entries)
          upsert.run(entry.key, entry.readFor, JSON.stringify(entry.moves));
      });
    },
  };
}
