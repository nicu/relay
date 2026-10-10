-- The user's own worklogs, grouped by the week (Monday, YYYY-MM-DD) they were
-- synced for. Issue summary and epic are copied in: worklogs can be on issues
-- that are in none of the app's lists.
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

CREATE INDEX worklogs_week ON worklogs (week, started_at);
