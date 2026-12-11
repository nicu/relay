import type { Issue, StatusCategory } from '../../shared/data/models';
import { isBlocksType } from '../../shared/issue-relations';
import type { IssueListView } from '../../shared/data/queries';
import { rowsOf, transaction, type Database } from './database';
import { parseJson } from './json';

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

/**
 * The payload's facts as SQLite selects them (`issueSelect`): each a JSON
 * string where the payload has one there, else null; `fact_links` the
 * issue links array as JSON. The payload itself isn't read.
 */
interface FactColumns {
  fact_priority: string | null;
  fact_reporter_id: string | null;
  fact_reporter_name: string | null;
  fact_reporter_avatar: string | null;
  fact_duedate: string | null;
  fact_links: string | null;
}

/** An `issues` row as `issueSelect` reads it, for `toIssue`. */
export type IssueFactRow = Omit<IssueRow, 'raw'> & FactColumns;

// The value at `path` in the payload if it's of `type`, else null
// (malformed JSON reads as none).
const valueAt = (raw: string, path: string, type: 'text' | 'array') =>
  `CASE WHEN json_valid(${raw}) THEN
     CASE json_type(${raw}, '${path}') WHEN '${type}'
       THEN json_extract(${raw}, '${path}') END END`;

/**
 * The columns `toIssue` reads, of `issues` (or the table `alias` names):
 * the modelled ones and the payload's facts, selected by SQLite so a row's
 * whole payload is never parsed to show it.
 */
export function issueSelect(alias?: string) {
  const at = (column: string) => (alias ? `${alias}.${column}` : column);
  const raw = at('raw');
  return [
    ...ISSUE_COLUMNS.filter((column) => column !== 'raw').map(at),
    `${valueAt(raw, '$.fields.priority.name', 'text')} AS fact_priority`,
    `${valueAt(raw, '$.fields.reporter.accountId', 'text')} AS fact_reporter_id`,
    `${valueAt(raw, '$.fields.reporter.displayName', 'text')} AS fact_reporter_name`,
    `${valueAt(raw, '$.fields.reporter.avatarUrls."48x48"', 'text')} AS fact_reporter_avatar`,
    `${valueAt(raw, '$.fields.duedate', 'text')} AS fact_duedate`,
    `${valueAt(raw, '$.fields.issuelinks', 'array')} AS fact_links`,
  ].join(', ');
}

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
 * isn't done, what it blocks that isn't, how many links), from the facts
 * selected out of the stored payload.
 */
function payloadFacts(row: FactColumns): PayloadFacts {
  const facts: PayloadFacts = {};
  if (row.fact_priority !== null) facts.priority = row.fact_priority;
  if (row.fact_reporter_id !== null) {
    facts.reporter = {
      id: row.fact_reporter_id,
      name: row.fact_reporter_name ?? row.fact_reporter_id,
      ...(row.fact_reporter_avatar !== null
        ? { avatarUrl: row.fact_reporter_avatar }
        : {}),
    };
  }
  if (row.fact_duedate) facts.dueDate = row.fact_duedate.slice(0, 10);
  const links = parseJson<LinkEntry[]>(row.fact_links, []);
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

export function toIssue(row: IssueFactRow): Issue {
  return {
    ...payloadFacts(row),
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
  /**
   * A list kept from what changed: upserts `rows`, then the list is `keys`,
   * in order. As a replace from Jira, but for the rows that didn't change.
   */
  patch(
    view: IssueListView,
    change: { rows: IssueRow[]; keys: string[] },
  ): void;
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
   * Takes the issues done and not updated since `before` out of a list,
   * all but `except`; their rows stay until the next prune.
   */
  dropDone(view: IssueListView, before: number, except?: string[]): void;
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
   * The issues in any of these lists with their raw payload, each once: in
   * list order, a list's before the next's.
   */
  listsWithRaw(views: IssueListView[]): { issue: Issue; raw: unknown }[];
  /** The keys in any of these lists, each once, in the order of `listsWithRaw`. */
  listKeys(views: IssueListView[]): string[];
  /** The projects of the issues in any of these lists. */
  listProjects(views: IssueListView[]): string[];
  /**
   * The epics `children`'s issues belong to, then the issues of `epics` (a
   * list of epics), each once, in list order.
   */
  epicKeys(children: IssueListView, epics: IssueListView): string[];
  /** How many issues a list holds. */
  count(view: IssueListView): number;
  /** Whether the issue is stored. */
  has(key: string): boolean;
  /**
   * The first of these fields the issue's payload has (even empty); null
   * when it has none, or isn't stored.
   */
  firstField(key: string, fields: string[]): string | null;
  /** Which of these keys are stored. */
  storedKeys(keys: string[]): Set<string>;
  /**
   * A text field of these issues' payloads (a site's start date), by key:
   * those with a value only, read by SQLite so no payload is parsed.
   */
  textField(keys: string[], field: string): Map<string, string>;
  /**
   * These issues' fix version names, by key: those with any only, read by
   * SQLite so no payload is parsed.
   */
  fixVersions(keys: string[]): Map<string, string[]>;
  /**
   * Of these issues, those someone else changed (an Inbox event not by
   * `me`) since the user last opened them in the app; never-opened ones
   * aren't.
   */
  changedSinceSeen(keys: string[], me: string): Set<string>;
  /** Every fix version name stored issues carry, once each. */
  fixVersionNames(): string[];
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

/**
 * Everything filed under an issue's key, moved by `rename` (to, from). A sync
 * may have stored the Jira key before the create settled: the tables keyed by
 * the issue keep what it stored (`OR IGNORE`), and `RENAME_LEFTOVERS` drops
 * the temporary key's copy, so the rename never trips on a unique key.
 */
const RENAMES = [
  'UPDATE OR IGNORE issue_lists SET issue_key = ? WHERE issue_key = ?',
  'UPDATE OR IGNORE issue_details SET key = ? WHERE key = ?',
  'UPDATE issue_comments SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_attachments SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_worklogs SET issue_key = ? WHERE issue_key = ?',
  'UPDATE worklogs SET issue_key = ? WHERE issue_key = ?',
  'UPDATE issue_local_links SET issue_key = ? WHERE issue_key = ?',
  'UPDATE OR IGNORE issue_seen SET key = ? WHERE key = ?',
  'UPDATE OR IGNORE issue_transitions SET key = ? WHERE key = ?',
  // The Assistant's chats that tag it, and its drafts, follow it (a
  // draft's, a new issue's): ?1 the new key, ?2 the old.
  `UPDATE conversations SET
     tags = (SELECT json_group_array(CASE WHEN value = ?2 THEN ?1 ELSE value END)
               FROM json_each(conversations.tags)),
     target = CASE WHEN target = ?2 THEN ?1 ELSE target END
   WHERE target = ?2
      OR EXISTS (SELECT 1 FROM json_each(conversations.tags) WHERE value = ?2)`,
  `UPDATE conversation_messages SET draft = json_set(draft, '$.issueKey', ?1)
   WHERE json_valid(draft) AND json_extract(draft, '$.issueKey') = ?2`,
];

/** What `RENAMES`' `OR IGNORE` left under the temporary key (from). */
const RENAME_LEFTOVERS = [
  'DELETE FROM issue_lists WHERE issue_key = ?',
  'DELETE FROM issue_details WHERE key = ?',
  'DELETE FROM issue_seen WHERE key = ?',
  'DELETE FROM issue_transitions WHERE key = ?',
];

/**
 * Every issue read stays stored, in a list or not (`SYNC_DAYS`): lists say
 * what a page shows, the store is what search and offline reads find. Only
 * `clear` (Download Jira data again) and Jira's own delete or move drop one.
 */
export function createIssueRepository(db: Database): IssueRepository {
  // Timed lists (`at` set) newest first; the others in position order.
  const selectList = db.prepare(
    `SELECT ${issueSelect('i')}, l.at
       FROM issue_lists l JOIN issues i ON i.key = l.issue_key
      WHERE l.list = ? ORDER BY l.at DESC, l.position`,
  );
  const selectListRaw = db.prepare(
    `SELECT ${issueSelect('i')}, i.raw
       FROM issue_lists l JOIN issues i ON i.key = l.issue_key
      WHERE l.list = ? ORDER BY l.at DESC, l.position`,
  );
  // The lists in the order given (json_each's key), each issue at its first.
  const selectLists = db.prepare(
    `SELECT ${issueSelect()}, raw FROM (
       SELECT i.*, v.key AS rank, l.at, l.position,
              ROW_NUMBER() OVER (PARTITION BY l.issue_key
                ORDER BY v.key, l.at DESC, l.position) AS nth
         FROM json_each(?) v
         JOIN issue_lists l ON l.list = v.value
         JOIN issues i ON i.key = l.issue_key)
      WHERE nth = 1 ORDER BY rank, at DESC, position`,
  );
  const selectListsKeys = db.prepare(
    `SELECT l.issue_key AS key
       FROM json_each(?) v
       JOIN issue_lists l ON l.list = v.value
       JOIN issues i ON i.key = l.issue_key
      ORDER BY v.key, l.at DESC, l.position`,
  );
  const selectListsProjects = db.prepare(
    `SELECT DISTINCT i.project_key FROM issue_lists l
       JOIN issues i ON i.key = l.issue_key
      WHERE l.list IN (SELECT value FROM json_each(?))`,
  );
  const selectEpicKeys = db.prepare(
    `SELECT key FROM (
       SELECT i.epic_key AS key, 0 AS part, l.at, l.position
         FROM issue_lists l JOIN issues i ON i.key = l.issue_key
        WHERE l.list = :children AND i.epic_key IS NOT NULL
       UNION ALL
       SELECT l.issue_key AS key, 1 AS part, l.at, l.position
         FROM issue_lists l JOIN issues i ON i.key = l.issue_key
        WHERE l.list = :epics)
      ORDER BY part, at DESC, position`,
  );
  const selectExists = db.prepare('SELECT 1 FROM issues WHERE key = ?');
  const selectFirstField = db.prepare(
    `SELECT f.value AS field FROM issues i, json_each(?) f
      WHERE i.key = ? AND json_type(i.raw, '$.fields."' || f.value || '"') IS NOT NULL
      ORDER BY f.key LIMIT 1`,
  );
  const selectTextField = db.prepare(
    `SELECT key, json_extract(raw, '$.fields."' || ? || '"') AS value FROM issues
      WHERE key IN (SELECT value FROM json_each(?)) AND json_valid(raw)
        AND json_type(raw, '$.fields."' || ? || '"') = 'text'`,
  );
  const selectChangedSinceSeen = db.prepare(
    `SELECT s.key AS key
       FROM issue_seen s
       JOIN (
         SELECT issue_key, MAX(at) AS at FROM inbox_events
          WHERE issue_key IN (SELECT value FROM json_each(?))
            AND (actor_id IS NULL OR actor_id <> ?)
          GROUP BY issue_key
       ) e ON e.issue_key = s.key
      WHERE e.at > s.seen_at`,
  );
  const selectFixVersions = db.prepare(
    `SELECT s.key AS key, json_extract(v.value, '$.name') AS name
      FROM (
        SELECT key, CASE WHEN NOT json_valid(raw) THEN '[]'
          WHEN json_type(raw, '$.fields.fixVersions') = 'array'
            THEN json_extract(raw, '$.fields.fixVersions')
          ELSE '[]' END AS versions
        FROM issues WHERE key IN (SELECT value FROM json_each(?))
      ) s, json_each(s.versions) v
      WHERE CASE WHEN v.type = 'object'
        THEN json_type(v.value, '$.name') = 'text' ELSE 0 END
      ORDER BY s.key, v.key`,
  );
  const selectFixVersionNames = db.prepare(
    `SELECT DISTINCT json_extract(v.value, '$.name') AS name
      FROM issues, json_each(CASE WHEN NOT json_valid(raw) THEN '[]'
          WHEN json_type(raw, '$.fields.fixVersions') = 'array'
            THEN json_extract(raw, '$.fields.fixVersions')
          ELSE '[]' END) v
      WHERE v.type = 'object' AND json_type(v.value, '$.name') = 'text'`,
  );
  const selectStoredKeys = db.prepare(
    'SELECT key FROM issues WHERE key IN (SELECT value FROM json_each(?))',
  );
  const upsert = db.prepare(
    `INSERT INTO issues (${ISSUE_COLUMNS.join(', ')})
     VALUES (${ISSUE_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (key) DO UPDATE SET ${ISSUE_COLUMNS.filter((c) => c !== 'key')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  // A row from Jira never replaces a later one stored: a list read that began
  // before a push lands after it, its op gone, with Jira's copy from before
  // (as list-changes' `keep`). The same update is written (a richer read).
  const upsertFromJira = db.prepare(
    `INSERT INTO issues (${ISSUE_COLUMNS.join(', ')})
     VALUES (${ISSUE_COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (key) DO UPDATE SET ${ISSUE_COLUMNS.filter((c) => c !== 'key')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}
     WHERE excluded.updated_at >= issues.updated_at`,
  );
  const clearList = db.prepare('DELETE FROM issue_lists WHERE list = ?');
  const joinList = db.prepare(
    'INSERT OR IGNORE INTO issue_lists (list, issue_key, position) VALUES (?, ?, 0)',
  );
  const selectByKey = db.prepare(
    `SELECT ${ISSUE_COLUMNS.join(', ')} FROM issues WHERE key = ?`,
  );
  // In the order asked (json_each's key); the keys come once each.
  const selectIssues = db.prepare(
    `SELECT ${issueSelect('i')} FROM json_each(?) v
       JOIN issues i ON i.key = v.value ORDER BY v.key`,
  );
  const selectWithSeen = db.prepare(
    `SELECT ${issueSelect('i')}, i.raw, s.seen_at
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
  const selectSomeEntries = db.prepare(
    `SELECT issue_key AS key, position, at FROM issue_lists
      WHERE list = ? AND issue_key IN (SELECT value FROM json_each(?))`,
  );
  const selectCount = db.prepare(
    `SELECT COUNT(*) AS count FROM issue_lists l
       JOIN issues i ON i.key = l.issue_key WHERE l.list = ?`,
  );
  const deleteDoneBefore = db.prepare(
    `DELETE FROM issue_lists WHERE list = ? AND issue_key IN (
       SELECT key FROM issues WHERE status_category = 'done' AND updated_at < ?
     ) AND issue_key NOT IN (SELECT value FROM json_each(?))`,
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
      return rowsOf<IssueFactRow & { at: number | null }>(
        selectList.all(view),
      ).map((row) =>
        row.at === null ? toIssue(row) : { ...toIssue(row), openedAt: row.at },
      );
    },
    replaceList(view, rows) {
      transaction(db, () => {
        for (const row of rows) upsertFromJira.run({ ...row });
        clearList.run(view);
        rows.forEach((row, position) => addToList.run(view, row.key, position));
        pruneOrphans.run();
        synced(rows);
      });
    },
    patch(view, { rows, keys }) {
      transaction(db, () => {
        for (const row of rows) upsertFromJira.run({ ...row });
        clearList.run(view);
        keys.forEach((key, position) =>
          restoreEntry.run(view, position, null, key),
        );
        pruneOrphans.run();
        synced(rows);
      });
    },
    addToList(view, rows) {
      transaction(db, () => {
        for (const row of rows) {
          upsertFromJira.run({ ...row });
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
        for (const row of rows) upsertFromJira.run({ ...row });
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
        upsertFromJira.run({ ...row });
        putAt.run(view, row.key, at);
        synced([row]);
      });
    },
    touch(view, key, at) {
      updateAt.run(at, view, key);
    },
    expire(view, before, cap) {
      transaction(db, () => {
        const expired =
          Number(expireOld.run(view, before).changes) +
          Number(expireOver.run({ list: view, cap }).changes);
        // Pruning reads every table for orphans: only when an entry went.
        if (expired > 0) pruneOrphans.run();
      });
    },
    entries(view, keys) {
      return rowsOf<ListEntry>(
        keys
          ? selectSomeEntries.all(view, JSON.stringify(keys))
          : selectEntries.all(view),
      );
    },
    removeFromList(view, keys) {
      transaction(db, () => {
        for (const key of keys) removeEntry.run(view, key);
      });
    },
    dropDone(view, before, except = []) {
      deleteDoneBefore.run(view, before, JSON.stringify(except));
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
        for (const row of rows) upsertFromJira.run({ ...row });
        synced(rows);
      });
    },
    epicsOf(projectKey) {
      return rowsOf<{
        key: string;
        summary: string;
      }>(selectEpics.all({ project: projectKey }));
    },
    rename(from, to, id) {
      transaction(db, () => {
        const row = selectByKey.get(from) as IssueRow | undefined;
        if (!row) return;
        upsert.run({ ...row, key: to, id });
        for (const sql of RENAMES) db.prepare(sql).run(to, from);
        for (const sql of RENAME_LEFTOVERS) db.prepare(sql).run(from);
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
      ).map((row) => parseJson<unknown>(row.value, null));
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
      if (keys.length === 0) return new Map();
      return new Map(
        rowsOf<IssueFactRow>(
          selectIssues.all(JSON.stringify([...new Set(keys)])),
        ).map((row) => [row.key, toIssue(row)]),
      );
    },
    listWithRaw(view) {
      return rowsOf<IssueFactRow & { raw: string }>(
        selectListRaw.all(view),
      ).map((row) => ({
        issue: toIssue(row),
        raw: parseJson<unknown>(row.raw, null),
      }));
    },
    listsWithRaw(views) {
      return rowsOf<IssueFactRow & { raw: string }>(
        selectLists.all(JSON.stringify(views)),
      ).map((row) => ({
        issue: toIssue(row),
        raw: parseJson<unknown>(row.raw, null),
      }));
    },
    listKeys(views) {
      return [
        ...new Set(
          rowsOf<{ key: string }>(
            selectListsKeys.all(JSON.stringify(views)),
          ).map((row) => row.key),
        ),
      ];
    },
    listProjects(views) {
      return rowsOf<{ project_key: string }>(
        selectListsProjects.all(JSON.stringify(views)),
      ).map((row) => row.project_key);
    },
    epicKeys(children, epics) {
      return [
        ...new Set(
          rowsOf<{ key: string }>(selectEpicKeys.all({ children, epics })).map(
            (row) => row.key,
          ),
        ),
      ];
    },
    count(view) {
      return (selectCount.get(view) as { count: number }).count;
    },
    has(key) {
      return selectExists.get(key) !== undefined;
    },
    firstField(key, fields) {
      if (fields.length === 0) return null;
      const row = selectFirstField.get(JSON.stringify(fields), key) as
        | { field: string }
        | undefined;
      return row?.field ?? null;
    },
    storedKeys(keys) {
      return new Set(
        rowsOf<{ key: string }>(selectStoredKeys.all(JSON.stringify(keys))).map(
          (row) => row.key,
        ),
      );
    },
    textField(keys, field) {
      if (keys.length === 0) return new Map();
      return new Map(
        rowsOf<{ key: string; value: string }>(
          selectTextField.all(field, JSON.stringify(keys), field),
        ).map((row) => [row.key, row.value]),
      );
    },
    fixVersions(keys) {
      const found = new Map<string, string[]>();
      if (keys.length === 0) return found;
      for (const row of rowsOf<{ key: string; name: string }>(
        selectFixVersions.all(JSON.stringify(keys)),
      )) {
        const names = found.get(row.key) ?? [];
        if (row.name !== '' && !names.includes(row.name)) names.push(row.name);
        found.set(row.key, names);
      }
      return found;
    },
    changedSinceSeen(keys, me) {
      if (keys.length === 0) return new Set();
      return new Set(
        rowsOf<{ key: string }>(
          selectChangedSinceSeen.all(JSON.stringify(keys), me),
        ).map((row) => row.key),
      );
    },
    fixVersionNames() {
      return rowsOf<{ name: string }>(selectFixVersionNames.all())
        .map((row) => row.name)
        .filter((name) => name !== '');
    },
    withRaw(key) {
      const row = selectWithSeen.get(key) as
        | (IssueFactRow & { raw: string; seen_at: number | null })
        | undefined;
      if (!row) return null;
      return {
        issue: toIssue(row),
        raw: parseJson<unknown>(row.raw, null),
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
