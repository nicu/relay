-- The cache rule (docs/data-layer.md): what was asked of Jira beside the
-- topics (menus, searches, files), its answer or failure, kept across
-- restarts; and when each topic last failed, which holds as a sync does.
CREATE TABLE jira_reads (
  id     TEXT PRIMARY KEY,
  at     INTEGER NOT NULL,
  failed TEXT,
  json   TEXT
) STRICT;
INSERT INTO jira_reads (id, at)
SELECT read.key, CAST(read.value AS INTEGER)
  FROM settings, json_each(settings.value) AS read
 WHERE settings.key = 'jira.readAt';
DELETE FROM settings WHERE key = 'jira.readAt';
ALTER TABLE sync_state ADD COLUMN failed_at INTEGER;
