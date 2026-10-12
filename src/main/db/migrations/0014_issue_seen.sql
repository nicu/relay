-- When the user last opened each issue in the app (the "New" markers): the
-- user's own data, so it lives apart from the issues Jira sync rewrites, and
-- Clear data can drop the issues while keeping it.
CREATE TABLE issue_seen (
  key     TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
) STRICT;

-- `issues.seen_at` stays, unused: SQLite can't drop it, because DROP COLUMN
-- rewrites the table's CREATE text and trips on the comment beside it.
INSERT INTO issue_seen (key, seen_at)
SELECT key, seen_at FROM issues WHERE seen_at IS NOT NULL;
