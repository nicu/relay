import type { Issue, StatusCategory } from '../../shared/data/models';
import { isBlocksType } from '../../shared/issue-relations';
import type { IssueListView } from '../../shared/data/queries';
import { transaction, type Database } from './database';

/** One `issues` row as sync writes it. */
export interface IssueRow {
  key: string;
  id: string;
  project_key: string;
  summary: string;
  status_id: string;
  status_name: string;
  status_category: StatusCategory;
  issue_type: string;
  parent_key: string | null;
  parent_summary: string | null;
  epic_key: string | null;
  epic_summary: string | null;
  assignee_id: string | null;
  created_at: number;
  updated_at: number;
  raw: string;
}

export const ISSUE_COLUMNS = [
  'key',
  'id',
  'project_key',
  'summary',
  'status_id',
  'status_name',
  'status_category',
  'issue_type',
  'parent_key',
  'parent_summary',
  'epic_key',
  'epic_summary',
  'assignee_id',
  'created_at',
  'updated_at',
  'raw',
] as const satisfies readonly (keyof IssueRow)[];

/** What filters read from an issue's stored payload beyond its columns. */
type PayloadFacts = Pick<
  Issue,
  'priority' | 'reporter' | 'dueDate' | 'blockedBy' | 'blocks' | 'links'
>;

interface LinkEntry {
  type?: { name?: string; inward?: string; outward?: string };
  inwardIssue?: LinkedIssue;
  outwardIssue?: LinkedIssue;
}
interface LinkedIssue {
  key?: string;
  fields?: { status?: { statusCategory?: { key?: string } } };
}

/**
 * Its priority, reporter, due date and issue links (what blocks it and
 * isn't done, what it blocks that isn't, how many links), from the stored
 * payload, read once.
 */
function payloadFacts(raw: string): PayloadFacts {
  let fields: Record<string, unknown>;
  try {
    fields =
      (JSON.parse(raw) as { fields?: Record<string, unknown> }).fields ?? {};
  } catch {
    return {};
  }
  const facts: PayloadFacts = {};
  const priority = fields.priority as { name?: unknown } | null | undefined;
  if (typeof priority?.name === 'string') facts.priority = priority.name;
  const reporter = fields.reporter as
    | {
        accountId?: unknown;
        displayName?: unknown;
        avatarUrls?: Record<string, unknown>;
      }
    | null
    | undefined;
  if (typeof reporter?.accountId === 'string') {
    const avatar = reporter.avatarUrls?.['48x48'];
    facts.reporter = {
      id: reporter.accountId,
      name:
        typeof reporter.displayName === 'string'
          ? reporter.displayName
          : reporter.accountId,
      ...(typeof avatar === 'string' ? { avatarUrl: avatar } : {}),
    };
  }
  if (typeof fields.duedate === 'string' && fields.duedate)
    facts.dueDate = fields.duedate.slice(0, 10);
  const links = Array.isArray(fields.issuelinks)
    ? (fields.issuelinks as LinkEntry[])
    : [];
  if (links.length > 0) facts.links = links.length;
  // Open ones only: a done blocker no longer blocks.
  const open = (issue?: LinkedIssue) =>
    issue?.key && issue.fields?.status?.statusCategory?.key !== 'done'
      ? [issue.key]
      : [];
  const blocking = links.filter(
    (link) => link?.type && isBlocksType(link.type),
  );
  const blockedBy = blocking.flatMap((link) => open(link.inwardIssue));
  const blocks = blocking.flatMap((link) => open(link.outwardIssue));
  if (blockedBy.length > 0) facts.blockedBy = blockedBy;
  if (blocks.length > 0) facts.blocks = blocks;
  return facts;
}

export function toIssue(row: IssueRow): Issue {
  return {
    ...payloadFacts(row.raw),
    key: row.key,
    id: row.id,
    projectKey: row.project_key,
    summary: row.summary,
    status: {
      id: row.status_id,
      name: row.status_name,
      category: row.status_category,
    },
    type: row.issue_type,
    parent: row.parent_key
      ? { key: row.parent_key, summary: row.parent_summary ?? '' }
      : undefined,
    epic: row.epic_key
      ? { key: row.epic_key, summary: row.epic_summary ?? '' }
      : undefined,
    assigneeId: row.assignee_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** One issue's place in a list. */
export interface ListEntry {
  key: string;
  position: number;
  at: number | null;
}

export interface IssueRepository {
  /** Issues in a list, in list order. */
  list(view: IssueListView): Issue[];
  /** Upserts the issues and makes them the list's whole content, in order. */
  replaceList(view: IssueListView, rows: IssueRow[]): void;
  /** Upserts the issues and adds them to a list, keeping what it had. */
  addToList(view: IssueListView, rows: IssueRow[]): void;
  /**
   * Upserts the issues and puts them first in a list, ahead of what it had,
   * keeping at most `cap` (the oldest fall off the end).
   */
  prependToList(view: IssueListView, rows: IssueRow[], cap: number): void;
  /**
   * Upserts the issue and puts it in a timed list (`searched`) at `at`, or
   * moves it there if it's in already.
   */
  addAt(view: IssueListView, row: IssueRow, at: number): void;
  /** Moves an issue already in a timed list to `at`; others are left alone. */
  touch(view: IssueListView, key: string, at: number): void;
  /**
   * Drops a timed list's entries older than `before`, and all but its newest
   * `cap`; issues no list holds any more go with them.
   */
  expire(view: IssueListView, before: number, cap: number): void;
  /** A list's entries (only `keys` of them, if given), for undo. */
  entries(view: IssueListView, keys?: string[]): ListEntry[];
  /**
   * Takes issues out of a list. Their rows stay until the next prune, so
   * `restore` can put the entries back.
   */
  removeFromList(view: IssueListView, keys: string[]): void;
  /**
   * Makes a list exactly these stored issues, in order, without touching
   * their rows (the `tabs` list keeps open and recent issues stored).
   */
  keep(view: IssueListView, keys: string[]): void;
  /** Puts entries back (undo); entries whose issue is gone are skipped. */
  restore(view: IssueListView, entries: ListEntry[]): void;
  /** The lists whose name starts with `prefix` (`epic:`). */
  listNames(prefix: string): IssueListView[];
  /** The lists starting with `prefix` that hold the issue. */
  listsHolding(key: string, prefix: string): IssueListView[];
  /** Forgets a whole list; issues no list holds any more go with it. */
  dropList(view: IssueListView): void;
  /** Updates issues already stored; rows for unknown keys are ignored. */
  refreshRows(rows: IssueRow[]): void;
  /**
   * Stores issues without adding them to a list (Jira text search results);
   * the next list change prunes them unless a list has taken them in.
   */
  upsertRows(rows: IssueRow[]): void;
  /** Issues by key, from any list. */
  byKeys(keys: string[]): Map<string, Issue>;
  /** A list's issues with their raw Jira payload (for fields not modelled). */
  listWithRaw(view: IssueListView): { issue: Issue; raw: unknown }[];
  /**
   * One issue with its raw Jira payload and when the user last opened it in
   * the app (`issue_seen`, local only).
   */
  withRaw(
    key: string,
  ): { issue: Issue; raw: unknown; seenAt: number | null } | null;
  /** Records that the user opened the issue at `at` (local only). */
  markSeen(key: string, at: number): void;
  /** Forgets when each issue was last opened (the "New" markers). */
  clearSeen(): void;
  /**
   * Forgets the issues and their lists, with their details, except the
   * `keep` lists and their issues (looked-up issues, Inbox's).
   */
  clear(options?: { keep?: IssueListView[] }): void;
  /**
   * The epics known in a project: stored epics, and those stored issues
   * belong to; by name.
   */
  epicsOf(projectKey: string): { key: string; summary: string }[];
  /**
   * An issue created in the app got its Jira key (and id): its row and
   * everything filed under the temporary key move to the real one.
   */
  rename(from: string, to: string, id: string): void;
  /** Puts an issue in a list (its row stored), not as a sync does. */
  joinList(view: IssueListView, key: string): void;
  /** Takes an issue off a list (a draft published leaves Drafts). */
  leaveList(view: IssueListView, key: string): void;
  /** Forgets one issue and what's filed under its key (a create discarded). */
  forget(key: string): void;
  /** Projects of stored issues, the most issues first. */
  projectKeys(): string[];
  /** Issue types seen on a project's stored issues (id, name), by name. */
  typesOf(projectKey: string): { id: string; name: string }[];
  /**
   * The items of a list field on a project's stored issues, each once (the
   * sprints they're in, their fix versions).
   */
  itemsOf(projectKey: string, field: string): unknown[];
  /** One stored row as sync wrote it (or the outbox changed it). */
  row(key: string): IssueRow | null;
  /** Writes one row as given (the outbox's local writes). */
  putRow(row: IssueRow): void;
  /**
   * Called inside the transaction of every row write from Jira, with the
   * issues written, so the outbox can put its pending changes back over them.
   */
  onSynced(listener: (keys: string[]) => void): void;
}

/** Everything filed under an issue's key, moved by `rename` (to, from). */
const RENAMES = [
  'UPDATE issue_lists SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_details SET key = ? WHERE key = ?',
  'UPDATE issue_comments SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_attachments SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_worklogs SET issue_key = ? WHERE issue_key = ?',
  'UPDATE worklogs SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_local_links SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_seen SET key = ? WHERE key = ?',
  'UPDATE issue_transitions SET key = ? WHERE key = ?',
  // Its Assistant chats follow it (a draft's, a new issue's).
  'UPDATE conversations SET issue_key = ? WHERE issue_key = ?',
];

export function createIssueRepository(db: Database): IssueRepository {
  // Timed lists (`at` set) newest first; the others in position order.
  const selectList = db.prepare(
    `SELECT ${ISSUE_COLUMNS.map((column) => `i.${column}`).join(', ')}, l.at
       FROM issue_lists l JOIN issues i ON i.key = l.issue_key
      WHERE l.list = ? ORDER BY l.at DESC, l.position`,
  );
  const upsert = db.prepare(
    `INSERT INTO issues (${ISSUE_COLUMNS.join(', ')})
     VALUES (${ISSUE_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (key) DO UPDATE SET ${ISSUE_COLUMNS.filter((c) => c !== 'key')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  const clearList = db.prepare('DELETE FROM issue_lists WHERE list = ?');
  const joinList = db.prepare(
    'INSERT OR IGNORE INTO issue_lists (list, issue_key, position) VALUES (?, ?, 0)',
  );
  const selectByKey = db.prepare(
    `SELECT ${ISSUE_COLUMNS.join(', ')} FROM issues WHERE key = ?`,
  );
  const selectWithSeen = db.prepare(
    `SELECT ${ISSUE_COLUMNS.map((column) => `i.${column}`).join(', ')}, s.seen_at
       FROM issues i LEFT JOIN issue_seen s ON s.key = i.key WHERE i.key = ?`,
  );
  const updateSeen = db.prepare(
    `INSERT INTO issue_seen (key, seen_at) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET seen_at = excluded.seen_at`,
  );
  const addToList = db.prepare(
    'INSERT INTO issue_lists (list, issue_key, position) VALUES (?, ?, ?)',
  );
  const selectListKeys = db.prepare(
    'SELECT issue_key FROM issue_lists WHERE list = ? ORDER BY position',
  );
  const putAt = db.prepare(
    `INSERT INTO issue_lists (list, issue_key, position, at) VALUES (?, ?, 0, ?)
     ON CONFLICT (list, issue_key) DO UPDATE SET at = excluded.at`,
  );
  const updateAt = db.prepare(
    'UPDATE issue_lists SET at = ? WHERE list = ? AND issue_key = ?',
  );
  const expireOld = db.prepare(
    'DELETE FROM issue_lists WHERE list = ? AND at < ?',
  );
  const expireOver = db.prepare(
    `DELETE FROM issue_lists WHERE list = :list AND issue_key NOT IN (
       SELECT issue_key FROM issue_lists WHERE list = :list
        ORDER BY at DESC, position LIMIT :cap)`,
  );
  const selectEntries = db.prepare(
    'SELECT issue_key AS key, position, at FROM issue_lists WHERE list = ?',
  );
  const removeEntry = db.prepare(
    'DELETE FROM issue_lists WHERE list = ? AND issue_key = ?',
  );
  const restoreEntry = db.prepare(
    `INSERT OR IGNORE INTO issue_lists (list, issue_key, position, at)
     SELECT ?, key, ?, ? FROM issues WHERE key = ?`,
  );
  const selectListNames = db.prepare(
    'SELECT DISTINCT list FROM issue_lists WHERE substr(list, 1, length(?)) = ?',
  );
  const selectListsHolding = db.prepare(
    `SELECT list FROM issue_lists
      WHERE issue_key = ? AND substr(list, 1, length(?)) = ?`,
  );
  const updateRow = db.prepare(
    `UPDATE issues SET ${ISSUE_COLUMNS.filter((c) => c !== 'key')
      .map((column) => `${column} = :${column}`)
      .join(', ')}
      WHERE key = :key`,
  );
  // Issues no list references any more are dropped with their rows, and
  // their stored description and comments with them.
  const pruneIssues = db.prepare(
    'DELETE FROM issues WHERE key NOT IN (SELECT issue_key FROM issue_lists)',
  );
  const pruneDetails = db.prepare(
    'DELETE FROM issue_details WHERE key NOT IN (SELECT key FROM issues)',
  );
  const pruneComments = db.prepare(
    'DELETE FROM issue_comments WHERE issue_key NOT IN (SELECT key FROM issues)',
  );
  // Jira's copies only: links the user added stay with their issue key.
  const pruneRemoteLinks = db.prepare(
    'DELETE FROM issue_remote_links WHERE issue_key NOT IN (SELECT key FROM issues)',
  );
  const pruneDevelopment = db.prepare(
    'DELETE FROM issue_development WHERE key NOT IN (SELECT key FROM issues)',
  );
  const selectEpics = db.prepare(
    `SELECT key, MAX(summary) AS summary FROM (
       SELECT key, summary FROM issues
        WHERE project_key = :project AND issue_type = 'Epic'
       UNION ALL
       SELECT epic_key AS key, epic_summary AS summary FROM issues
        WHERE project_key = :project AND epic_key IS NOT NULL
     ) GROUP BY key ORDER BY summary COLLATE NOCASE`,
  );
  const listeners: ((keys: string[]) => void)[] = [];
  // Every list write, even of none (a list Jira emptied): what the app holds
  // and Jira doesn't yet must go back in.
  const synced = (rows: IssueRow[]) => {
    const keys = rows.map((row) => row.key);
    for (const listener of listeners) listener(keys);
  };
  const pruneWorklogs = db.prepare(
    'DELETE FROM issue_worklogs WHERE issue_key NOT IN (SELECT key FROM issues)',
  );
  const pruneTransitions = db.prepare(
    'DELETE FROM issue_transitions WHERE key NOT IN (SELECT key FROM issues)',
  );
  const pruneOrphans = {
    run() {
      pruneIssues.run();
      pruneDetails.run();
      pruneComments.run();
      pruneRemoteLinks.run();
      pruneDevelopment.run();
      pruneTransitions.run();
      pruneWorklogs.run();
    },
  };

  return {
    list(view) {
      return (
        selectList.all(view) as unknown as (IssueRow & { at: number | null })[]
      ).map((row) =>
        row.at === null ? toIssue(row) : { ...toIssue(row), openedAt: row.at },
      );
    },
    replaceList(view, rows) {
      transaction(db, () => {
        for (const row of rows) upsert.run({ ...row });
        clearList.run(view);
        rows.forEach((row, position) => addToList.run(view, row.key, position));
        pruneOrphans.run();
        synced(rows);
      });
    },
    addToList(view, rows) {
      transaction(db, () => {
        for (const row of rows) {
          upsert.run({ ...row });
          joinList.run(view, row.key);
        }
        synced(rows);
      });
    },
    prependToList(view, rows, cap) {
      transaction(db, () => {
        const keys = [...new Set(rows.map((row) => row.key))];
        const kept = (selectListKeys.all(view) as { issue_key: string }[])
          .map((row) => row.issue_key)
          .filter((key) => !keys.includes(key));
        for (const row of rows) upsert.run({ ...row });
        clearList.run(view);
        [...keys, ...kept]
          .slice(0, cap)
          .forEach((key, position) => addToList.run(view, key, position));
        pruneOrphans.run();
        synced(rows);
      });
    },
    addAt(view, row, at) {
      transaction(db, () => {
        upsert.run({ ...row });
        putAt.run(view, row.key, at);
        synced([row]);
      });
    },
    touch(view, key, at) {
      updateAt.run(at, view, key);
    },
    expire(view, before, cap) {
      transaction(db, () => {
        expireOld.run(view, before);
        expireOver.run({ list: view, cap });
        pruneOrphans.run();
      });
    },
    entries(view, keys) {
      const all = selectEntries.all(view) as unknown as ListEntry[];
      if (!keys) return all;
      const wanted = new Set(keys);
      return all.filter((entry) => wanted.has(entry.key));
    },
    removeFromList(view, keys) {
      transaction(db, () => {
        for (const key of keys) removeEntry.run(view, key);
      });
    },
    keep(view, keys) {
      transaction(db, () => {
        clearList.run(view);
        keys.forEach((key, position) =>
          restoreEntry.run(view, position, null, key),
        );
      });
    },
    restore(view, entries) {
      transaction(db, () => {
        for (const entry of entries)
          restoreEntry.run(view, entry.position, entry.at, entry.key);
      });
    },
    listNames(prefix) {
      return (
        selectListNames.all(prefix, prefix) as { list: IssueListView }[]
      ).map((row) => row.list);
    },
    listsHolding(key, prefix) {
      return (
        selectListsHolding.all(key, prefix, prefix) as { list: IssueListView }[]
      ).map((row) => row.list);
    },
    dropList(view) {
      transaction(db, () => {
        clearList.run(view);
        pruneOrphans.run();
      });
    },
    refreshRows(rows) {
      transaction(db, () => {
        for (const row of rows) updateRow.run({ ...row });
        synced(rows);
      });
    },
    upsertRows(rows) {
      transaction(db, () => {
        for (const row of rows) upsert.run({ ...row });
        synced(rows);
      });
    },
    epicsOf(projectKey) {
      return selectEpics.all({ project: projectKey }) as unknown as {
        key: string;
        summary: string;
      }[];
    },
    rename(from, to, id) {
      transaction(db, () => {
        const row = selectByKey.get(from) as IssueRow | undefined;
        if (!row) return;
        upsert.run({ ...row, key: to, id });
        for (const sql of RENAMES) db.prepare(sql).run(to, from);
        db.prepare('DELETE FROM issues WHERE key = ?').run(from);
      });
    },
    joinList(view, key) {
      joinList.run(view, key);
    },
    leaveList(view, key) {
      db.prepare(
        'DELETE FROM issue_lists WHERE list = ? AND issue_key = ?',
      ).run(view, key);
    },
    forget(key) {
      transaction(db, () => {
        db.prepare('DELETE FROM issues WHERE key = ?').run(key);
        db.prepare('DELETE FROM issue_details WHERE key = ?').run(key);
        db.prepare('DELETE FROM issue_seen WHERE key = ?').run(key);
      });
    },
    projectKeys() {
      return (
        db
          .prepare(
            `SELECT project_key FROM issues GROUP BY project_key
              ORDER BY COUNT(*) DESC, project_key`,
          )
          .all() as { project_key: string }[]
      ).map((row) => row.project_key);
    },
    typesOf(projectKey) {
      return db
        .prepare(
          `SELECT json_extract(raw, '$.fields.issuetype.id') AS id,
                  MAX(issue_type) AS name
             FROM issues
            WHERE project_key = ?
              AND json_extract(raw, '$.fields.issuetype.id') IS NOT NULL
              AND json_extract(raw, '$.fields.issuetype.subtask') IS NOT 1
            GROUP BY json_extract(raw, '$.fields.issuetype.id') ORDER BY name`,
        )
        .all(projectKey) as { id: string; name: string }[];
    },
    itemsOf(projectKey, field) {
      if (!/^[\w.]+$/.test(field)) return [];
      return (
        db
          .prepare(
            `SELECT DISTINCT item.value AS value
               FROM issues, json_each(issues.raw, '$.fields.${field}') AS item
              WHERE issues.project_key = ? AND item.type = 'object'`,
          )
          .all(projectKey) as { value: string }[]
      ).map((row) => JSON.parse(row.value) as unknown);
    },
    row(key) {
      return (selectByKey.get(key) as IssueRow | undefined) ?? null;
    },
    putRow(row) {
      upsert.run({ ...row });
    },
    onSynced(listener) {
      listeners.push(listener);
    },
    byKeys(keys) {
      const found = new Map<string, Issue>();
      for (const key of new Set(keys)) {
        const row = selectByKey.get(key) as IssueRow | undefined;
        if (row) found.set(key, toIssue(row));
      }
      return found;
    },
    listWithRaw(view) {
      return (selectList.all(view) as unknown as IssueRow[]).map((row) => ({
        issue: toIssue(row),
        raw: JSON.parse(row.raw) as unknown,
      }));
    },
    withRaw(key) {
      const row = selectWithSeen.get(key) as
        | (IssueRow & { seen_at: number | null })
        | undefined;
      if (!row) return null;
      return {
        issue: toIssue(row),
        raw: JSON.parse(row.raw) as unknown,
        seenAt: row.seen_at ?? null,
      };
    },
    markSeen(key, at) {
      updateSeen.run(key, at);
    },
    clearSeen() {
      db.exec('DELETE FROM issue_seen');
    },
    clear({ keep = [] } = {}) {
      transaction(db, () => {
        if (keep.length > 0) {
          db.prepare(
            `DELETE FROM issue_lists WHERE list NOT IN (${keep.map(() => '?').join(', ')})`,
          ).run(...keep);
          db.exec(
            'DELETE FROM issues WHERE key NOT IN (SELECT issue_key FROM issue_lists)',
          );
        } else {
          db.exec('DELETE FROM issue_lists');
          db.exec('DELETE FROM issues');
        }
        pruneDetails.run();
        pruneComments.run();
        pruneRemoteLinks.run();
        pruneDevelopment.run();
        db.exec(
          'DELETE FROM issue_attachments WHERE issue_key NOT IN (SELECT key FROM issues)',
        );
      });
    },
  };
}
