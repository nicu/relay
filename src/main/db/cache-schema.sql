-- cache.db: what came from Jira (docs/plans/foundations.md › Phase 5), and
-- what's rebuilt from it (the search and mention indexes, people) or from
-- the user's repositories (git_commits). One schema, edited in place, no
-- migrations: a change to it changes its version (`CACHE_VERSION`, a hash
-- of this file without its comments), and a cache at another version is
-- deleted and synced again. relay.db attaches it as `cache`, so queries
-- join across both. Its triggers and view name only its own tables, as
-- SQLite requires. Each statement starts a line with CREATE.

CREATE TABLE git_commits (
  repo_id    TEXT NOT NULL,
  sha        TEXT NOT NULL,
  at         INTEGER NOT NULL,
  subject    TEXT NOT NULL,
  issue_keys TEXT NOT NULL,
  branch     TEXT,
  PRIMARY KEY (repo_id, sha)
) STRICT;

CREATE TABLE issue_attachments (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  filename   TEXT NOT NULL,
  mime_type  TEXT NOT NULL,
  size       INTEGER NOT NULL,
  author     TEXT,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_comments (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  author_id     TEXT,
  author_name   TEXT,
  author_avatar TEXT,
  body_md       TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
, body_adf TEXT) STRICT;

CREATE TABLE issue_details (
  key            TEXT PRIMARY KEY,
  description_md TEXT NOT NULL,
  synced_at      INTEGER NOT NULL
, description_lossy TEXT, description_adf TEXT, rich_fields TEXT, field_screen TEXT) STRICT;

CREATE TABLE issue_development (
  key       TEXT PRIMARY KEY,
  json      TEXT NOT NULL,
  synced_at INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_lists (
  list      TEXT NOT NULL,
  issue_key TEXT NOT NULL REFERENCES issues (key) ON DELETE CASCADE,
  position  INTEGER NOT NULL, at INTEGER,
  PRIMARY KEY (list, issue_key)
) STRICT;

CREATE TABLE issue_mentions (
  key TEXT NOT NULL,
  source_key TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  offset INTEGER NOT NULL,
  PRIMARY KEY (key, source_key, source_kind, source_id)
) STRICT;

CREATE TABLE issue_mentions_dirty (
  key TEXT PRIMARY KEY
) STRICT;

CREATE TABLE issue_people (
  key             TEXT PRIMARY KEY,
  assignee_id     TEXT,
  assignee_name   TEXT,
  assignee_avatar TEXT,
  reporter_id     TEXT,
  reporter_name   TEXT,
  reporter_avatar TEXT
) STRICT;

CREATE TABLE issue_remote_links (
  id        TEXT PRIMARY KEY,
  issue_key TEXT NOT NULL,
  url       TEXT NOT NULL,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL
) STRICT;

CREATE VIRTUAL TABLE issue_search USING fts5 (
  key,
  summary,
  description,
  comments,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

CREATE TABLE issue_search_dirty (
  key TEXT PRIMARY KEY
) STRICT;

CREATE TABLE issue_status_history (
  key      TEXT PRIMARY KEY REFERENCES issues (key) ON DELETE CASCADE ON UPDATE CASCADE,
  read_for INTEGER NOT NULL,
  json     TEXT NOT NULL
) STRICT;

CREATE TABLE issue_transitions (
  key       TEXT PRIMARY KEY,
  json      TEXT NOT NULL,
  synced_at INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_worklogs (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  author_id     TEXT,
  author_name   TEXT,
  author_avatar TEXT,
  started_at    INTEGER NOT NULL,
  seconds       INTEGER NOT NULL,
  comment       TEXT
) STRICT;

CREATE TABLE issues (
  key             TEXT PRIMARY KEY,
  id              TEXT NOT NULL,
  project_key     TEXT NOT NULL,
  summary         TEXT NOT NULL,
  status_id       TEXT NOT NULL,
  status_name     TEXT NOT NULL,
  status_category TEXT NOT NULL,
  issue_type      TEXT NOT NULL,
  parent_key      TEXT,
  parent_summary  TEXT,
  epic_key        TEXT,
  epic_summary    TEXT,
  assignee_id     TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  raw             TEXT NOT NULL
) STRICT;

CREATE TABLE jira_reads (
  id     TEXT PRIMARY KEY,
  at     INTEGER NOT NULL,
  failed TEXT,
  json   TEXT
) STRICT;

CREATE TABLE project_statuses (
  project_key TEXT NOT NULL,
  status_id   TEXT NOT NULL,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,
  position    INTEGER NOT NULL,
  PRIMARY KEY (project_key, status_id)
) STRICT;

CREATE TABLE sync_state (
  topic          TEXT PRIMARY KEY,
  last_synced_at INTEGER,
  cursor         TEXT,
  error          TEXT
, failed_at INTEGER) STRICT;

CREATE TABLE worklogs (
  id            TEXT PRIMARY KEY,
  week          TEXT NOT NULL,
  issue_key     TEXT NOT NULL,
  issue_summary TEXT NOT NULL,
  epic_key      TEXT,
  epic_summary  TEXT,
  started_at    INTEGER NOT NULL,
  seconds       INTEGER NOT NULL,
  comment       TEXT,
  raw           TEXT NOT NULL
) STRICT;

CREATE INDEX git_commits_at ON git_commits (at);

CREATE INDEX issue_attachments_issue ON issue_attachments (issue_key, created_at);

CREATE INDEX issue_comments_issue ON issue_comments (issue_key, created_at);

CREATE INDEX issue_lists_issue_key ON issue_lists (issue_key);

CREATE INDEX issue_mentions_source ON issue_mentions (source_key);

CREATE INDEX issue_remote_links_issue ON issue_remote_links (issue_key, position);

CREATE INDEX issue_worklogs_issue ON issue_worklogs (issue_key, started_at);

CREATE INDEX issues_epic_key ON issues (epic_key);

CREATE INDEX issues_parent_key ON issues (parent_key);

CREATE INDEX issues_project_key ON issues (project_key);

CREATE INDEX worklogs_issue ON worklogs (issue_key);

CREATE INDEX worklogs_week ON worklogs (week, started_at);

CREATE VIEW issue_search_source AS
SELECT
  CAST(i.id AS INTEGER) AS rowid,
  i.key AS key,
  i.summary AS summary,
  coalesce(d.description_md, '') AS description,
  coalesce(
    (
      SELECT group_concat(line, char(10, 10))
        FROM (
          SELECT coalesce(c.author_name || ': ', '') || c.body_md AS line
            FROM issue_comments c
           WHERE c.issue_key = i.key
           ORDER BY c.created_at, c.id
        )
    ),
    ''
  ) AS comments
FROM issues i
LEFT JOIN issue_details d ON d.key = i.key;

CREATE TRIGGER issue_mentions_comment_delete AFTER DELETE ON issue_comments BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT OLD.issue_key
   WHERE OLD.issue_key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_comment_insert AFTER INSERT ON issue_comments BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.issue_key
   WHERE NEW.issue_key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_comment_update AFTER UPDATE ON issue_comments
WHEN OLD.body_md IS NOT NEW.body_md
  OR OLD.issue_key IS NOT NEW.issue_key
  OR OLD.id IS NOT NEW.id
BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT k FROM (SELECT OLD.issue_key AS k UNION SELECT NEW.issue_key)
   WHERE k NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_search_comment_delete AFTER DELETE ON issue_comments BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT OLD.issue_key
   WHERE OLD.issue_key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_comment_insert AFTER INSERT ON issue_comments BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.issue_key
   WHERE NEW.issue_key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_comment_update AFTER UPDATE ON issue_comments
WHEN OLD.body_md IS NOT NEW.body_md
  OR OLD.author_name IS NOT NEW.author_name
  OR OLD.issue_key IS NOT NEW.issue_key
BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT k FROM (SELECT OLD.issue_key AS k UNION SELECT NEW.issue_key)
   WHERE k NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_mentions_details_delete AFTER DELETE ON issue_details BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT OLD.key WHERE OLD.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_details_insert AFTER INSERT ON issue_details BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_details_update AFTER UPDATE ON issue_details
WHEN OLD.description_md IS NOT NEW.description_md
  OR OLD.rich_fields IS NOT NEW.rich_fields
  OR OLD.key IS NOT NEW.key
BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT k FROM (SELECT OLD.key AS k UNION SELECT NEW.key)
   WHERE k NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_search_details_delete AFTER DELETE ON issue_details BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT OLD.key WHERE OLD.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_details_insert AFTER INSERT ON issue_details BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_details_update AFTER UPDATE ON issue_details
WHEN OLD.description_md IS NOT NEW.description_md OR OLD.key IS NOT NEW.key
BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT k FROM (SELECT OLD.key AS k UNION SELECT NEW.key)
   WHERE k NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_mentions_issue_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_mentions WHERE source_key = OLD.key;
END;

CREATE TRIGGER issue_mentions_issue_insert AFTER INSERT ON issues BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_issue_rename AFTER UPDATE OF key ON issues
WHEN OLD.key IS NOT NEW.key
BEGIN
  DELETE FROM issue_mentions WHERE source_key = OLD.key;
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_people_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_people WHERE key = OLD.key;
END;

CREATE TRIGGER issue_people_insert AFTER INSERT ON issues BEGIN
  DELETE FROM issue_people WHERE key = NEW.key;
  INSERT INTO issue_people VALUES (
    NEW.key,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.avatarUrls."48x48"') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.avatarUrls."48x48"') END
  );
END;

CREATE TRIGGER issue_people_update AFTER UPDATE OF key, raw ON issues BEGIN
  DELETE FROM issue_people WHERE key = OLD.key OR key = NEW.key;
  INSERT INTO issue_people VALUES (
    NEW.key,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.avatarUrls."48x48"') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.avatarUrls."48x48"') END
  );
END;

CREATE TRIGGER issue_search_issue_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_search WHERE rowid = CAST(OLD.id AS INTEGER);
END;

CREATE TRIGGER issue_search_issue_insert AFTER INSERT ON issues BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_issue_update AFTER UPDATE OF id, key, summary ON issues
WHEN OLD.id IS NOT NEW.id OR OLD.key IS NOT NEW.key OR OLD.summary IS NOT NEW.summary
BEGIN
  DELETE FROM issue_search WHERE rowid = CAST(OLD.id AS INTEGER);
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;
