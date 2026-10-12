-- An issue's attachments as Jira lists them, fetched with its details (topic
-- `issue:KEY`). Metadata only: images are cached as files on disk
-- (features/attachments.ts), never in SQLite.
CREATE TABLE issue_attachments (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  filename   TEXT NOT NULL,
  mime_type  TEXT NOT NULL,
  size       INTEGER NOT NULL,
  author     TEXT,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX issue_attachments_issue ON issue_attachments (issue_key, created_at);
