-- Changes made in the app that Jira hasn't taken yet (docs/data-layer.md ›
-- Outbox). The user's own data: never pruned, never cleared by Clear data.
CREATE TABLE outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_key  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  target     TEXT NOT NULL,
  payload    TEXT NOT NULL,
  base       TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT 'queued',
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_at    INTEGER NOT NULL DEFAULT 0,
  error      TEXT,
  origin     TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX outbox_issue ON outbox (issue_key, id);

-- What Jira called rows the app made (`local:<uuid>` → Jira's id), so undo
-- and later ops still find a comment or worklog after it was pushed.
CREATE TABLE outbox_ids (
  local_id TEXT PRIMARY KEY,
  jira_id  TEXT NOT NULL
) STRICT;
