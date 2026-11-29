import { chmodSync } from 'node:fs';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import init from './migrations/0001_init.sql?raw';
import issues from './migrations/0002_issues.sql?raw';
import worklogs from './migrations/0003_worklogs.sql?raw';
import inbox from './migrations/0004_inbox.sql?raw';
import rules from './migrations/0005_rules.sql?raw';
import issueDetails from './migrations/0006_issue_details.sql?raw';
import mcp from './migrations/0007_mcp.sql?raw';
import mcpRequests from './migrations/0008_mcp_requests.sql?raw';
import attachments from './migrations/0009_attachments.sql?raw';
import mcpClientAccess from './migrations/0010_mcp_client_access.sql?raw';
import search from './migrations/0011_search.sql?raw';
import searchDirtyTriggers from './migrations/0012_search_dirty_triggers.sql?raw';
import searched from './migrations/0013_searched.sql?raw';
import issueSeen from './migrations/0014_issue_seen.sql?raw';
import issueLinks from './migrations/0015_issue_links.sql?raw';
import outbox from './migrations/0016_outbox.sql?raw';
import issueTransitions from './migrations/0017_issue_transitions.sql?raw';
import issueWorklogs from './migrations/0018_issue_worklogs.sql?raw';
import fieldEdits from './migrations/0019_field_edits.sql?raw';
import richText from './migrations/0020_rich_text.sql?raw';
import recipes from './migrations/0021_recipes.sql?raw';
import skills from './migrations/0038_skills.sql?raw';
import issuePeople from './migrations/0039_issue_people.sql?raw';
import docSources from './migrations/0040_doc_sources.sql?raw';
import conversations from './migrations/0022_conversations.sql?raw';
import issueFields from './migrations/0023_issue_fields.sql?raw';
import repoQuestions from './migrations/0025_repo_questions.sql?raw';
import ruleCards from './migrations/0026_rule_cards.sql?raw';
import summaryMatches from './migrations/0027_summary_matches.sql?raw';
import activity from './migrations/0028_activity.sql?raw';
import worklogDrafts from './migrations/0029_worklog_drafts.sql?raw';
import draftEvidence from './migrations/0030_draft_evidence.sql?raw';
import dropUnassignedDrafts from './migrations/0031_drop_unassigned_drafts.sql?raw';
import agentHandoffs from './migrations/0033_agent_handoffs.sql?raw';
import draftRuns from './migrations/0032_draft_runs.sql?raw';
import chatTags from './migrations/0034_chat_tags.sql?raw';
import knowledge from './migrations/0034_knowledge.sql?raw';
import knowledgeIndexFile from './migrations/0035_knowledge_index_file.sql?raw';
import knowledgeDocsOnly from './migrations/0036_knowledge_docs_only.sql?raw';
import errorLog from './migrations/0037_error_log.sql?raw';
import issueMentions from './migrations/0037_issue_mentions.sql?raw';
import triageDismissed from './migrations/0048_triage_dismissed.sql?raw';
import changeSets from './migrations/0042_change_sets.sql?raw';
import dropCaptures from './migrations/0043_drop_captures.sql?raw';
import decisions from './migrations/0044_decisions.sql?raw';
import dropUnreadData from './migrations/0045_drop_unread_data.sql?raw';
import draftPinned from './migrations/0046_draft_pinned.sql?raw';
import evidenceDismissals from './migrations/0047_evidence_dismissals.sql?raw';
import releaseNotes from './migrations/0049_release_notes.sql?raw';
import actorIndexes from './migrations/0050_actor_indexes.sql?raw';
import dropBounceBack from './migrations/0051_drop_bounce_back.sql?raw';
import dropEvidenceRules from './migrations/0052_drop_evidence_rules.sql?raw';
import timers from './migrations/0053_timers.sql?raw';
import timerStretches from './migrations/0054_timer_stretches.sql?raw';
import timerStartedFrom from './migrations/0055_timer_started_from.sql?raw';
import timerEntries from './migrations/0056_timer_entries.sql?raw';
import dropProductKnowledge from './migrations/0057_drop_product_knowledge.sql?raw';
import statusHistory from './migrations/0058_status_history.sql?raw';
import readCache from './migrations/0059_read_cache.sql?raw';
import issueIndexes from './migrations/0060_issue_indexes.sql?raw';
import worklogsIssue from './migrations/0061_worklogs_issue.sql?raw';
import { errorMessage } from '../../shared/errors';
import { recordTables } from './tables';

/**
 * 0024: the columns 0023 adds, on a database that recorded 0023 before it
 * held them (an early build ran it empty). Adds only those missing, so it
 * does nothing where 0023 ran in full.
 */
function addMissingIssueFieldColumns(db: DatabaseSync) {
  const columns = new Set(
    (
      db.prepare('PRAGMA table_info(issue_details)').all() as { name: string }[]
    ).map((column) => column.name),
  );
  for (const column of ['rich_fields', 'field_screen']) {
    if (!columns.has(column))
      db.exec(`ALTER TABLE issue_details ADD COLUMN ${column} TEXT`);
  }
}

/** A migration's step: SQL, or a function for a step SQL can't say. */
type Step = string | ((db: DatabaseSync) => void);

/** Whether a column is on a table: for steps a past build may have skipped. */
const hasColumn = (db: DatabaseSync, table: string, column: string) =>
  (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(
    (row) => row.name === column,
  );

interface Migration {
  /** Its file's name, recorded once it has run: never changed or reused. */
  name: string;
  step: Step;
  /**
   * For one past the steps every build shared while user_version counted
   * them: whether a database counted past it really has it (a build from
   * another branch had a different one at its place).
   */
  present?: (db: DatabaseSync) => boolean;
  /**
   * It frees much of the file (drops a big table): once it has run, the
   * database is compacted (`compactIfFreed`), outside its transaction.
   */
  compacts?: boolean;
}

// Applied in order, each once: `schema_migrations` records the names that
// have run, so a database opened by a build with other migrations (another
// branch's) keeps theirs and gets the ones it lacks. Each is SQL, or a
// function for a step SQL can't say (adding a column only if it's missing).
// A shipped migration is never edited or renamed: append a new one.
export const MIGRATIONS: Migration[] = [
  { name: '0001_init', step: init },
  { name: '0002_issues', step: issues },
  { name: '0003_worklogs', step: worklogs },
  { name: '0004_inbox', step: inbox },
  { name: '0005_rules', step: rules },
  { name: '0006_issue_details', step: issueDetails },
  { name: '0007_mcp', step: mcp },
  { name: '0008_mcp_requests', step: mcpRequests },
  { name: '0009_attachments', step: attachments },
  { name: '0010_mcp_client_access', step: mcpClientAccess },
  { name: '0011_search', step: search },
  { name: '0012_search_dirty_triggers', step: searchDirtyTriggers },
  { name: '0013_searched', step: searched },
  { name: '0014_issue_seen', step: issueSeen },
  { name: '0015_issue_links', step: issueLinks },
  { name: '0016_outbox', step: outbox },
  { name: '0017_issue_transitions', step: issueTransitions },
  { name: '0018_issue_worklogs', step: issueWorklogs },
  { name: '0019_field_edits', step: fieldEdits },
  { name: '0020_rich_text', step: richText },
  { name: '0021_recipes', step: recipes },
  { name: '0022_conversations', step: conversations },
  { name: '0023_issue_fields', step: issueFields },
  {
    name: '0024_missing_issue_field_columns',
    step: addMissingIssueFieldColumns,
  },
  { name: '0025_repo_questions', step: repoQuestions },
  { name: '0026_rule_cards', step: ruleCards },
  { name: '0027_summary_matches', step: summaryMatches },
  { name: '0028_activity', step: activity },
  { name: '0029_worklog_drafts', step: worklogDrafts },
  { name: '0030_draft_evidence', step: draftEvidence },
  { name: '0031_drop_unassigned_drafts', step: dropUnassignedDrafts },
  { name: '0032_draft_runs', step: draftRuns },
  {
    name: '0033_agent_handoffs',
    step: agentHandoffs,
    present: (db) => hasColumn(db, 'conversation_messages', 'handoff'),
  },
  { name: '0034_chat_tags', step: chatTags },
  { name: '0034_knowledge', step: knowledge },
  { name: '0035_knowledge_index_file', step: knowledgeIndexFile },
  { name: '0036_knowledge_docs_only', step: knowledgeDocsOnly },
  { name: '0037_error_log', step: errorLog },
  { name: '0037_issue_mentions', step: issueMentions },
  { name: '0038_skills', step: skills },
  { name: '0039_issue_people', step: issuePeople },
  { name: '0040_doc_sources', step: docSources },
  { name: '0042_change_sets', step: changeSets },
  { name: '0043_drop_captures', step: dropCaptures },
  { name: '0044_decisions', step: decisions },
  { name: '0045_drop_unread_data', step: dropUnreadData },
  { name: '0046_draft_pinned', step: draftPinned },
  { name: '0047_evidence_dismissals', step: evidenceDismissals },
  { name: '0048_triage_dismissed', step: triageDismissed },
  { name: '0049_release_notes', step: releaseNotes },
  { name: '0050_actor_indexes', step: actorIndexes },
  { name: '0051_drop_bounce_back', step: dropBounceBack },
  { name: '0052_drop_evidence_rules', step: dropEvidenceRules },
  { name: '0053_timers', step: timers },
  { name: '0054_timer_stretches', step: timerStretches },
  { name: '0055_timer_started_from', step: timerStartedFrom },
  { name: '0056_timer_entries', step: timerEntries },
  {
    name: '0057_drop_product_knowledge',
    step: dropProductKnowledge,
    compacts: true,
  },
  { name: '0058_status_history', step: statusHistory },
  { name: '0059_read_cache', step: readCache },
  { name: '0060_issue_indexes', step: issueIndexes },
  { name: '0061_worklogs_issue', step: worklogsIssue },
];

export type Database = DatabaseSync;

/**
 * A statement's rows (`.all()`) as its SELECT names them. SQLite can't tell
 * TypeScript a query's columns, so this is the one place a row's shape is
 * claimed rather than checked.
 */
export const rowsOf = <Row>(rows: Record<string, SQLOutputValue>[]) =>
  rows as unknown as Row[];

/** Open transactions per connection, so nested calls join the outer one. */
const depth = new WeakMap<Database, number>();

/**
 * Runs `work` in one transaction; rolls back if it throws. Called inside
 * another transaction, it joins it (the outer one commits or rolls back).
 */
export function transaction<T>(db: Database, work: () => T): T {
  const open = depth.get(db) ?? 0;
  if (open > 0) {
    depth.set(db, open + 1);
    try {
      return work();
    } finally {
      depth.set(db, open);
    }
  }
  db.exec('BEGIN');
  depth.set(db, 1);
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    depth.set(db, 0);
  }
}

/**
 * The app's database as the read worker opens it (reads/worker.ts): read
 * only, so it can never write what main owns; main made and migrated it
 * first. WAL lets it read while main writes, each read seeing what main
 * committed before it.
 */
export function openReadConnection(file: string): Database {
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 10000');
  return db;
}

export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  makePrivate(file);
  const ran = migrate(db);
  if (ran.some((migration) => migration.compacts)) compactIfFreed(db);
  // Every statement prepared from here on knows its tables (tables.ts).
  recordTables(db);
  return db;
}

/** Free space worth giving back to the disk: below it, SQLite reuses it. */
export const COMPACT_AT_BYTES = 8 * 1024 * 1024;

/**
 * `VACUUM` once a migration freed much of the file: SQLite keeps a dropped
 * table's pages for reuse, so the file wouldn't shrink otherwise. Only
 * when at least `COMPACT_AT_BYTES` are free, so a new database (whose old
 * tables are made, then dropped) doesn't pay for it. Returns whether it ran.
 */
export function compactIfFreed(db: DatabaseSync, atBytes = COMPACT_AT_BYTES) {
  const { freelist_count: free } = db
    .prepare('PRAGMA freelist_count')
    .get() as { freelist_count: number };
  const { page_size: page } = db.prepare('PRAGMA page_size').get() as {
    page_size: number;
  };
  if (free * page < atBytes) return false;
  db.exec('VACUUM');
  return true;
}

/** The database and its WAL files readable and writable by this user only. */
export function makePrivate(file: string) {
  if (process.platform === 'win32' || file === ':memory:') return;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      chmodSync(file + suffix, 0o600);
    } catch {
      // Not there yet (no WAL written) or not ours to change.
    }
  }
}

/**
 * Brings the database up to `migrations`: every one not recorded runs, in
 * order, each in its own transaction with its record. Names recorded that
 * this build doesn't know (another branch's, a newer build's) stay as they
 * are. A database from before the record (user_version counted the steps
 * run) is recorded first: the first user_version steps ran, but for those
 * whose `present` says otherwise. A step that fails says which, and why.
 * Returns the migrations that ran now.
 */
export function migrate(
  db: DatabaseSync,
  migrations = MIGRATIONS,
): Migration[] {
  const recorded = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
    )
    .get();
  if (!recorded) adoptUserVersion(db, migrations);
  const applied = new Set(
    (
      db.prepare('SELECT name FROM schema_migrations').all() as {
        name: string;
      }[]
    ).map((row) => row.name),
  );
  const record = db.prepare(
    'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)',
  );
  const ran: Migration[] = [];
  for (const migration of migrations) {
    const { name, step } = migration;
    if (applied.has(name)) continue;
    db.exec('BEGIN');
    try {
      if (typeof step === 'string') db.exec(step);
      else step(db);
      record.run(name, Date.now());
      db.exec('COMMIT');
      ran.push(migration);
    } catch (error) {
      db.exec('ROLLBACK');
      const unknown = [...applied].filter(
        (one) => !migrations.some((known) => known.name === one),
      );
      throw new Error(
        `Relay’s database couldn’t be brought up to date: migration ${name} failed (${errorMessage(
          error,
        )}).${
          unknown.length > 0
            ? ` It was last opened by a build with other migrations (${unknown.join(', ')}).`
            : ''
        }`,
        { cause: error },
      );
    }
  }
  // For a build from before the record, which counts: what it would skip.
  const { user_version: counted } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  if (counted < migrations.length) {
    db.exec(`PRAGMA user_version = ${migrations.length}`);
  }
  return ran;
}

/** The record started from user_version: the steps it counted, as they are. */
function adoptUserVersion(db: DatabaseSync, migrations: Migration[]) {
  const { user_version: counted } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  transaction(db, () => {
    db.exec(`CREATE TABLE schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    ) STRICT`);
    const record = db.prepare(
      'INSERT INTO schema_migrations (name, applied_at) VALUES (?, 0)',
    );
    for (const migration of migrations.slice(0, counted)) {
      if (migration.present && !migration.present(db)) continue;
      record.run(migration.name);
    }
  });
}
