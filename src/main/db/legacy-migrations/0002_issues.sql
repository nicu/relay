-- Issues as last seen from Jira: modelled columns the UI queries on, plus the
-- full Jira payload in `raw` so new fields can be surfaced without a resync.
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
  raw             TEXT NOT NULL,
  -- Local only, never overwritten by sync.
  seen_at         INTEGER
) STRICT;

-- Membership and order of the app's issue lists (`assigned`, ...), replaced
-- as a whole on each refresh of the list.
CREATE TABLE issue_lists (
  list      TEXT NOT NULL,
  issue_key TEXT NOT NULL REFERENCES issues (key) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  PRIMARY KEY (list, issue_key)
) STRICT;

-- Per-topic sync bookkeeping.
CREATE TABLE sync_state (
  topic          TEXT PRIMARY KEY,
  last_synced_at INTEGER,
  cursor         TEXT,
  error          TEXT
) STRICT;
