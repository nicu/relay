import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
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
import conversations from './migrations/0022_conversations.sql?raw';
import issueFields from './migrations/0023_issue_fields.sql?raw';
import repoQuestions from './migrations/0025_repo_questions.sql?raw';
import ruleCards from './migrations/0026_rule_cards.sql?raw';
import summaryMatches from './migrations/0027_summary_matches.sql?raw';
import activity from './migrations/0028_activity.sql?raw';
import worklogDrafts from './migrations/0029_worklog_drafts.sql?raw';
import draftEvidence from './migrations/0030_draft_evidence.sql?raw';
import dropUnassignedDrafts from './migrations/0031_drop_unassigned_drafts.sql?raw';
import draftRuns from './migrations/0032_draft_runs.sql?raw';
import mail from './migrations/0033_mail.sql?raw';
import textAnalyses from './migrations/0034_text_analyses.sql?raw';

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

// Applied in order; PRAGMA user_version records how many have run. Each is
// SQL, or a function for a step SQL can't say (adding a column only if it's
// missing). A shipped migration is never edited: append a new one.
const MIGRATIONS: (string | ((db: DatabaseSync) => void))[] = [
  init,
  issues,
  worklogs,
  inbox,
  rules,
  issueDetails,
  mcp,
  mcpRequests,
  attachments,
  mcpClientAccess,
  search,
  searchDirtyTriggers,
  searched,
  issueSeen,
  issueLinks,
  outbox,
  issueTransitions,
  issueWorklogs,
  fieldEdits,
  richText,
  recipes,
  conversations,
  issueFields,
  addMissingIssueFieldColumns,
  repoQuestions,
  ruleCards,
  summaryMatches,
  activity,
  worklogDrafts,
  draftEvidence,
  dropUnassignedDrafts,
  draftRuns,
  // MERGE NOTE (2026-11-03): main numbers its 0033 differently
  // (0033_agent_handoffs), and records migrations by name now
  // (schema_migrations, docs/data-layer.md), not by this list's count. When
  // merging main: keep main's list as it is, and append these two after it
  // under names of their own (0034_mail, 0035_text_analyses), each with a
  // `present` check (does its table exist?). A database this branch opened
  // has user_version 33 or 34 and no record of its names, so without the
  // checks the counted adoption would mark the wrong migrations as run.
  mail,
  textAnalyses,
];

export type Database = DatabaseSync;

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

export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  makePrivate(file);
  migrate(db);
  return db;
}

/** The database and its WAL files readable and writable by this user only. */
function makePrivate(file: string) {
  if (process.platform === 'win32' || file === ':memory:') return;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      chmodSync(file + suffix, 0o600);
    } catch {
      // Not there yet (no WAL written) or not ours to change.
    }
  }
}

function migrate(db: DatabaseSync) {
  const { user_version: applied } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  for (let index = applied; index < MIGRATIONS.length; index++) {
    db.exec('BEGIN');
    try {
      const step = MIGRATIONS[index];
      if (typeof step === 'string') db.exec(step);
      else step(db);
      db.exec(`PRAGMA user_version = ${index + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
